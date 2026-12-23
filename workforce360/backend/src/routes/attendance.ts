import { Router } from 'express';
import { z } from 'zod';
import {
  allShifts, attByUserDate, attList, attOpenFor, closeOpenAttendance, insertAttendance, leaveList, leaveOverlap,
  listUsers, teamById, updateAttendance, updateAttendanceWithCorrection, type AttendanceRow, type TeamRow,
} from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { HttpError, dateKey, objectId, parse, timeOfDay } from '../utils/http.js';
import { headedTeam, visibleUserIds } from '../utils/scope.js';
import { markPermission, type Actor } from '../utils/rules.js';
import { notify } from '../utils/notify.js';
import { attendanceApi } from '../dto.js';
import { DEFAULT_SHIFT, addDays, atTime, computeWork, datesBetween, now, shiftFor, shiftWindow, toShiftRules, today, type ShiftRules } from '../utils/time.js';
import type { AppUser } from '../types.js';

export const attendanceRouter = Router();

const HOUR = 3600 * 1000;

// 48h lookback: shifts may legally run up to just under 24h, so a 20h window
// stranded long-shift check-ins (canCheckIn true, check-out impossible).
const findOpen = (user: AppUser) => attOpenFor(user.id, new Date(Date.now() - 48 * HOUR).toISOString());

export async function todayState(user: AppUser) {
  const open = await findOpen(user);
  const record = open ?? (await attByUserDate(user.id, today()));
  return { record: record ? attendanceApi(record) : null, canCheckIn: !record, canCheckOut: Boolean(open) };
}

attendanceRouter.get('/today', async (req, res) => {
  res.json(await todayState(req.user));
});

attendanceRouter.post('/check-in', requireRole('employee', 'team_head'), async (req, res) => {
  const shift = await shiftFor(req.user);
  const at = now();
  // After midnight on a night shift, the day still belongs to yesterday.
  let date = at.toISODate()!;
  const yesterday = addDays(date, -1);
  const prev = shiftWindow(yesterday, shift);
  if (prev.end.toISODate() !== yesterday && at < prev.end) date = yesterday;

  if (await findOpen(req.user)) throw new HttpError(409, 'You are already checked in');
  if (await attByUserDate(req.user.id, date)) {
    throw new HttpError(409, 'Attendance for today is already recorded');
  }
  if (await leaveOverlap(req.user.id, ['approved'], date, date, true)) {
    throw new HttpError(409, 'You have approved leave today. Ask your admin if this is wrong');
  }

  const checkIn = at.toJSDate();
  let record;
  try {
    record = await insertAttendance({ userId: req.user.id, date, checkIn, ...computeWork(date, shift, checkIn, null) });
  } catch (x) {
    // Lost a same-day double-tap race against the unique (user, date) index:
    // say so plainly instead of the generic duplicate message.
    if (x instanceof HttpError && x.status === 409) throw new HttpError(409, 'You are already checked in');
    throw x;
  }
  res.status(201).json({ record: attendanceApi(record) });
});

attendanceRouter.post('/check-out', requireRole('employee', 'team_head'), async (req, res) => {
  const record = await findOpen(req.user);
  if (!record) throw new HttpError(409, 'There is no open check-in. Ask your admin to correct a missed day');
  const checkOut = new Date();
  // Conditional on still-open: a double submit cannot overwrite the first check-out.
  const updated = await closeOpenAttendance(record.id, {
    checkOut,
    ...computeWork(record.date, await shiftFor(req.user), new Date(record.check_in!), checkOut),
  });
  if (!updated) throw new HttpError(409, 'You have already checked out');
  res.json({ record: attendanceApi(updated!) });
});

// History. Employees get their own; heads their team; admins everyone.
attendanceRouter.get('/', async (req, res) => {
  const q = parse(
    z.object({ from: dateKey.optional(), to: dateKey.optional(), user: objectId.optional(), team: objectId.optional(), mine: z.enum(['true']).optional() }),
    req.query,
  );
  let ids: string[] | null = q.mine ? [req.user.id] : await visibleUserIds(req.user);
  if (q.team && !q.mine) {
    ids = (await listUsers({ teamId: q.team, ids: ids ?? undefined })).map((u) => u.id);
  }
  if (q.user && ids && !ids.includes(q.user)) throw new HttpError(403, 'That person is not in your team');

  const people = ids ? await listUsers({ ids }) : await listUsers();
  const nameById = new Map(people.map((p) => [p.id, p.name]));
  const from = q.from ?? addDays(today(), -30);
  const to = q.to ?? today();
  if (to < from) throw new HttpError(400, 'The end date is before the start date');
  const dayCount = datesBetween(from, to).length;
  const records = await attList({
    userIds: ids, userId: q.user,
    from, to,
    // One row per person per day at most: size the limit to the request so
    // busy periods are never silently truncated at the default cap.
    limit: Math.max(1000, people.length * Math.max(dayCount, 1)),
  });
  res.json({
    records: records.map((r) => attendanceApi(r, { _id: r.user_id, name: nameById.get(r.user_id) ?? '' })),
  });
});

// Admin corrects a day, or adds one that was missed.
attendanceRouter.put('/correct', requireRole('admin'), async (req, res) => {
  const body = parse(
    z.object({
      user: objectId,
      date: dateKey,
      checkIn: timeOfDay,
      checkOut: timeOfDay.nullable(),
      reason: z.string().trim().min(3).max(300),
    }),
    req.body,
  );
  const user = await listUsers({ ids: [body.user] }).then((r) => r[0] ?? null);
  if (!user || user.role === 'admin') throw new HttpError(404, 'Employee not found');

  const shift = await shiftFor(user);
  let inAt = atTime(body.date, body.checkIn);
  // For night shifts, a small-hours time belongs to the following calendar day.
  const window = shiftWindow(body.date, shift);
  if (window.end.toISODate() !== body.date && body.checkIn < shift.endTime) inAt = inAt.plus({ days: 1 });
  let outAt = body.checkOut ? atTime(inAt.toISODate()!, body.checkOut) : null;
  if (outAt && outAt <= inAt) outAt = outAt.plus({ days: 1 });
  if (inAt > now() || (outAt && outAt > now())) throw new HttpError(400, 'Times cannot be in the future');

  const checkIn = inAt.toJSDate();
  const checkOut = outAt?.toJSDate() ?? null;
  const existing = await attByUserDate(user.id, body.date);
  const correction = {
    by: req.user.id,
    at: new Date().toISOString(),
    reason: body.reason,
    previousCheckIn: existing?.check_in ?? null,
    previousCheckOut: existing?.check_out ?? null,
  };
  const calc = computeWork(body.date, shift, checkIn, checkOut);
  // Recorded as an admin correction (not a self check-in), with the audit
  // entry appended atomically so concurrent corrections are never lost.
  const record = existing
    ? await updateAttendanceWithCorrection(existing.id, { checkIn, checkOut, ...calc, source: 'admin', markedBy: req.user.id }, correction)
    : await insertAttendance({ userId: user.id, date: body.date, checkIn, checkOut, ...calc, source: 'admin', markedBy: req.user.id, corrections: [correction] });

  await notify([user.id], {
    type: 'attendance',
    title: 'Attendance corrected',
    message: `${req.user.name} updated your attendance for ${body.date}: ${body.reason}`,
    link: '/attendance',
  });
  res.json({ record: attendanceApi(record!) });
});

// ---- Team attendance marking -------------------------------------------------

async function resolveTeam(actor: AppUser, teamId?: string): Promise<TeamRow> {
  const team = actor.role === 'admin' ? (teamId ? await teamById(teamId) : null) : await headedTeam(actor);
  if (!team) throw new HttpError(actor.role === 'admin' ? 400 : 403, actor.role === 'admin' ? 'Choose a team' : 'You are not assigned to lead a team');
  return team;
}

/** Was the team head at work on that date? Approved leave and an absent mark both count as not at work. */
async function headWasPresent(headId: string | null, date: string) {
  if (!headId) return false;
  const rec = await attByUserDate(headId, date);
  return Boolean(rec && rec.status !== 'absent');
}

async function permissionFor(actor: AppUser, team: TeamRow, date: string) {
  const own = await headedTeam(actor);
  const a: Actor = { id: actor.id, role: actor.role as Actor['role'], headTeam: own?.id ?? null };
  const daysBack = Math.round((new Date(today()).getTime() - new Date(date).getTime()) / 86400000);
  return markPermission(a, { id: team.id, head: team.head_id ? String(team.head_id) : null }, { headWasPresent: await headWasPresent(team.head_id, date), daysBack });
}

attendanceRouter.get('/roster', requireRole('admin', 'team_head'), async (req, res) => {
  const q = parse(z.object({ team: objectId.optional(), date: dateKey.optional() }), req.query);
  const team = await resolveTeam(req.user, q.team);
  const date = q.date ?? today();
  const perm = await permissionFor(req.user, team, date);
  const members = await listUsers({ teamId: team.id, activeOnly: true });
  const memberIds = members.map((m) => m.id);
  const [records, leaves, shiftRows] = await Promise.all([
    attList({ userIds: memberIds, date, limit: Math.max(1000, memberIds.length) }),
    leaveList({ userIds: memberIds, statuses: ['approved'], fromLte: date, toGte: date, limit: Math.max(500, memberIds.length * 5) }),
    allShifts(),
  ]);
  const shiftMap = new Map<string, ShiftRules>(shiftRows.map((s) => [s.id, toShiftRules(s)]));
  const rulesFor = (u: AppUser): ShiftRules => (u.shift ? shiftMap.get(u.shift) : undefined) ?? DEFAULT_SHIFT;
  const recByUser = new Map(records.map((r) => [r.user_id, r]));
  const onLeave = new Set(leaves.map((l) => l.user_id));
  const rows = members.map((m) => {
    const shift = rulesFor(m);
    const rec: AttendanceRow | undefined = recByUser.get(m.id);
    return {
      id: m.id, name: m.name, designation: m.designation, isHead: m.role === 'team_head',
      shift: { startTime: shift.startTime, endTime: shift.endTime },
      onLeave: onLeave.has(m.id),
      record: rec ? { status: rec.status, checkIn: rec.check_in, checkOut: rec.check_out, source: rec.source, workedMinutes: rec.worked_minutes, lateMinutes: rec.late_minutes } : null,
      // A head cannot mark themselves; an admin covering for an absent head can.
      locked: req.user.role === 'team_head' && m.id === req.user.id,
    };
  });
  const head = team.head_id ? members.find((m) => m.id === String(team.head_id)) : null;
  res.json({ team: { id: team.id, name: team.name, color: team.color, head: head ? { id: head.id, name: head.name } : null }, date, canMark: perm.ok, reason: perm.reason ?? null, members: rows });
});

attendanceRouter.post('/mark', requireRole('admin', 'team_head'), async (req, res) => {
  const body = parse(
    z.object({
      team: objectId.optional(),
      date: dateKey,
      entries: z
        .array(
          z.object({
            user: objectId,
            // present: shift times. custom: the times given. half_day: first half of the shift. absent: no work.
            status: z.enum(['present', 'custom', 'half_day', 'absent']),
            checkIn: timeOfDay.optional(),
            checkOut: timeOfDay.nullable().optional(),
          }),
        )
        .min(1)
        .max(200),
    }),
    req.body,
  );
  const team = await resolveTeam(req.user, body.team);
  const perm = await permissionFor(req.user, team, body.date);
  if (!perm.ok) throw new HttpError(403, perm.reason!);

  const members = await listUsers({ teamId: team.id, activeOnly: true });
  const byId = new Map(members.map((m) => [m.id, m]));
  const saved: string[] = [];
  const skipped: { name: string; reason: string }[] = [];

  // One entry per person (last one wins): duplicates would double-count `saved`.
  const entries = [...new Map(body.entries.map((e) => [e.user, e])).values()];

  // Preload everything the loop needs in one parallel batch (the old loop ran
  // 4-5 serial queries per person: leaves, existing attendance, shift, write,
  // notification — O(people) round trips).
  const memberIds = members.map((m) => m.id);
  const [leaves, existingRecords, shiftRows] = await Promise.all([
    leaveList({ userIds: memberIds, statuses: ['approved'], fromLte: body.date, toGte: body.date, limit: Math.max(500, memberIds.length * 5) }),
    attList({ userIds: memberIds, date: body.date, limit: Math.max(1000, memberIds.length) }),
    allShifts(),
  ]);
  // Full-day approved leave only (matches the old fullDaysOnly check).
  const onLeave = new Set(leaves.filter((l) => l.half_day === false).map((l) => l.user_id));
  const existingByUser = new Map(existingRecords.map((r) => [r.user_id, r]));
  const shiftMap = new Map<string, ShiftRules>(shiftRows.map((s) => [s.id, toShiftRules(s)]));
  const at = now();
  const writes: Promise<unknown>[] = [];
  const notifyAbsent: string[] = [];
  const notifyHalfDay: string[] = [];

  for (const e of entries) {
    const person = byId.get(e.user);
    if (!person) { skipped.push({ name: 'Someone', reason: 'not in this team' }); continue; }
    if (req.user.role === 'team_head' && person.id === req.user.id) { skipped.push({ name: person.name, reason: 'you cannot mark yourself' }); continue; }

    if (onLeave.has(person.id) && e.status !== 'absent') { skipped.push({ name: person.name, reason: 'has approved leave' }); continue; }

    const existing = existingByUser.get(person.id);
    if (existing && existing.source === 'self' && existing.status !== 'absent' && req.user.role === 'team_head') {
      skipped.push({ name: person.name, reason: 'already checked in themselves. Ask an admin to correct it' });
      continue;
    }

    const shift = (person.shift ? shiftMap.get(person.shift) : undefined) ?? DEFAULT_SHIFT;
    const window = shiftWindow(body.date, shift);
    let checkIn: Date | undefined;
    let checkOut: Date | null = null;
    let calc = { workedMinutes: 0, lateMinutes: 0, overtimeMinutes: 0, status: 'absent' as 'present' | 'late' | 'half_day' | 'absent' };

    if (e.status !== 'absent') {
      let inAt = window.start;
      let outAt: typeof inAt | null = window.end <= at ? window.end : null; // a shift still running has no check out yet
      if (e.status === 'custom') {
        if (!e.checkIn) { skipped.push({ name: person.name, reason: 'needs a check-in time' }); continue; }
        inAt = atTime(body.date, e.checkIn);
        if (window.end.toISODate() !== body.date && e.checkIn < shift.endTime) inAt = inAt.plus({ days: 1 });
        outAt = null;
        if (e.checkOut) { outAt = atTime(inAt.toISODate()!, e.checkOut); if (outAt <= inAt) outAt = outAt.plus({ days: 1 }); }
      } else if (e.status === 'half_day') {
        const scheduled = Math.max(0, window.end.diff(window.start, 'minutes').minutes - shift.breakMinutes);
        outAt = window.start.plus({ minutes: scheduled / 2 });
      }
      if (inAt > at || (outAt && outAt > at)) { skipped.push({ name: person.name, reason: 'time is in the future' }); continue; }
      checkIn = inAt.toJSDate();
      checkOut = outAt?.toJSDate() ?? null;
      calc = computeWork(body.date, shift, checkIn, checkOut) as typeof calc;
      if (e.status === 'half_day') calc.status = 'half_day';
    }

    const source = req.user.role === 'admin' ? 'admin' : 'lead';
    if (existing) {
      const correction = {
        by: req.user.id, at: new Date().toISOString(), reason: `Marked by ${req.user.name}`,
        previousCheckIn: existing.check_in ?? null, previousCheckOut: existing.check_out ?? null,
      };
      writes.push(updateAttendanceWithCorrection(existing.id, { checkIn: checkIn ?? null, checkOut, ...calc, source, markedBy: req.user.id }, correction));
    } else {
      writes.push(insertAttendance({ userId: person.id, date: body.date, checkIn: checkIn ?? null, checkOut, ...calc, source, markedBy: req.user.id }));
    }
    saved.push(person.id);
    if (e.status === 'absent') notifyAbsent.push(person.id);
    else if (e.status === 'half_day') notifyHalfDay.push(person.id);
  }

  // All entries were validated above, so the writes are independent and can run
  // together; notifications are sent once per status after the writes commit.
  await Promise.all(writes);
  const notices: Promise<void>[] = [];
  if (notifyAbsent.length) notices.push(notify(notifyAbsent, { type: 'attendance', title: 'Marked absent', message: `${req.user.name} marked you absent on ${body.date}`, link: '/attendance' }));
  if (notifyHalfDay.length) notices.push(notify(notifyHalfDay, { type: 'attendance', title: 'Marked half day', message: `${req.user.name} marked you half day on ${body.date}`, link: '/attendance' }));
  if (notices.length) await Promise.all(notices);
  res.json({ saved: saved.length, skipped });
});
