import { allShifts, allTeams, attList, leaveList, listUsers, workList } from '../db.js';
import type { AppUser } from '../types.js';
import { HttpError } from './http.js';
import { visibleUserIds } from './scope.js';
import { DEFAULT_SHIFT, addDays, datesBetween, isWorkingDay, toShiftRules, today, type ShiftRules } from './time.js';

export type RegisterFilters = { from: string; to: string; team?: string; user?: string };

const LEAVE_RANK: Record<string, number> = { approved: 0, pending: 1, rejected: 2 };

/**
 * The daily register: one row per person per day with attendance, leave, hours, work and comments.
 * Everyone sees only what they are allowed to: admins all people, team heads their team, employees themselves.
 */
export async function buildRegister(actor: AppUser, f: RegisterFilters) {
  if (f.to < f.from || f.to > addDays(f.from, 30)) throw new HttpError(400, 'Choose up to 31 days at a time');

  const visible = await visibleUserIds(actor);
  const visibleSet = visible ? new Set(visible) : null;
  let users = await listUsers({ activeOnly: true });
  if (actor.role !== 'employee') users = users.filter((u) => u.role !== 'admin');
  if (visibleSet) users = users.filter((u) => visibleSet.has(u.id));
  if (f.team) users = users.filter((u) => u.team === f.team);
  if (f.user) users = users.filter((u) => u.id === f.user);
  const ids = users.map((u) => u.id);

  const dates = datesBetween(f.from, f.to);
  const [records, leaves, work, teamRows, shiftRows] = await Promise.all([
    // Sized to the request (one attendance row per person per day): the old
    // default cap silently dropped rows before the 3000-row guard below.
    attList({ userIds: ids, from: f.from, to: f.to, limit: Math.max(1000, ids.length * Math.max(dates.length, 1)) }),
    leaveList({ userIds: ids, statuses: ['approved', 'pending', 'rejected'], fromLte: f.to, toGte: f.from, limit: Math.max(500, ids.length * 50) }),
    workList({ userIds: ids, from: f.from, to: f.to }),
    allTeams(),
    allShifts(),
  ]);
  const shifts = new Map<string, ShiftRules>(shiftRows.map((s) => [s.id, toShiftRules(s)]));
  const teamByIdMap = new Map(teamRows.map((t) => [t.id, t]));
  const recBy = new Map(records.map((r) => [`${r.user_id}|${r.date}`, r]));
  const workBy = new Map(work.map((w) => [`${w.user_id}|${w.date}`, w]));
  const leavesBy = new Map<string, typeof leaves>();
  for (const l of leaves) {
    const key = String(l.user_id);
    const rows = leavesBy.get(key);
    if (rows) rows.push(l);
    else leavesBy.set(key, [l]);
  }

  // Names for "assigned by" and team display, resolved in JS (no ORM joins).
  const nameById = new Map(users.map((u) => [u.id, u.name]));
  const missingAssigners = [...new Set(work.map((w) => w.assigned_by).filter((x): x is string => Boolean(x) && !nameById.has(x!)))];
  if (missingAssigners.length) {
    const extra = await listUsers({ ids: missingAssigners });
    extra.forEach((u) => nameById.set(u.id, u.name));
  }
  const todayKey = today();
  const rows: Record<string, unknown>[] = [];
  for (const u of users) {
    const shift = (u.shift ? shifts.get(u.shift) : undefined) ?? DEFAULT_SHIFT;
    const team = u.team ? teamByIdMap.get(u.team) : undefined;
    // One winning leave per date for this person: best status wins, ties keep
    // list order (equivalent to filter-by-overlap + stable sort by rank).
    const leaveByDate = new Map<string, (typeof leaves)[number]>();
    for (const l of leavesBy.get(String(u.id)) ?? []) {
      const from = l.from_date > f.from ? l.from_date : f.from;
      const to = l.to_date < f.to ? l.to_date : f.to;
      if (from > to) continue;
      const rank = LEAVE_RANK[l.status] ?? 99;
      for (const d of datesBetween(from, to)) {
        const cur = leaveByDate.get(d);
        if (!cur || rank < (LEAVE_RANK[cur.status] ?? 99)) leaveByDate.set(d, l);
      }
    }
    for (const date of dates) {
      const key = `${u.id}|${date}`;
      const rec = recBy.get(key);
      const entry = workBy.get(key);
      const leave = leaveByDate.get(date);

      const working = isWorkingDay(date, shift);
      // Skip days with nothing to show: days off, days before joining, and future days without leave or work.
      if (!rec && !leave && !entry && (!working || date < u.joinDate || date > todayKey)) continue;

      const approvedFull = leave?.status === 'approved' && !leave.half_day;
      let status: string;
      if (rec) status = rec.status;
      else if (approvedFull) status = 'leave';
      else if (!working) status = 'off';
      else if (date > todayKey) status = 'scheduled';
      else if (date === todayKey) status = 'not_in';
      else status = 'absent';

      rows.push({
        key,
        user: { id: u.id, name: u.name, team: u.team ? { id: u.team, name: team?.name ?? '', color: team?.color ?? '#7C3AED' } : null },
        date,
        checkIn: rec?.check_in ?? null,
        checkOut: rec?.check_out ?? null,
        open: Boolean(rec && rec.status !== 'absent' && !rec.check_out),
        workedMinutes: rec && rec.status !== 'absent' ? rec.worked_minutes : 0,
        lateMinutes: rec?.late_minutes ?? 0,
        status,
        leave: leave ? { status: leave.status, type: leave.type, reason: leave.reason, halfDay: leave.half_day } : null,
        assignment: entry?.assignment ?? '',
        assignedBy: entry?.assigned_by ? (nameById.get(entry.assigned_by) ?? null) : null,
        workStatus: entry?.assignment || entry?.comments?.length ? (entry?.status ?? 'not_started') : null,
        comments: (entry?.comments ?? []).map((c) => ({ byName: c.byName, text: c.text, at: c.at })),
      });
    }
  }
  if (rows.length > 3000) throw new HttpError(400, 'That is too many rows. Choose fewer days or a single team');
  rows.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String((a.user as { name: string }).name).localeCompare((b.user as { name: string }).name));
  return rows;
}
