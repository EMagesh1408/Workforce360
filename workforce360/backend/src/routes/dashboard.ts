import { Router } from 'express';
import { DateTime } from 'luxon';
import {
  allNotices, allShifts, allTeams, attCountMissedCheckouts, attList, leaveCount, leaveList,
  listUsers, noticesForRecipient, workList,
} from '../db.js';
import { headedTeam } from '../utils/scope.js';
import { DEFAULT_SHIFT, addDays, datesBetween, isWorkingDay, now, today, type ShiftRules } from '../utils/time.js';
import type { AppUser } from '../types.js';

export const dashboardRouter = Router();

const sumBy = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((t, r) => t + f(r), 0);
const pct = (a: number, b: number) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : null);

dashboardRouter.get('/', async (req, res) => {
  const date = today();
  const weekStart = DateTime.fromISO(date).startOf('week').toISODate()!;
  const monthStart = `${date.slice(0, 7)}-01`;

  // ---- the person's own numbers (everyone gets these) ----
  const [mine, myLeaves, pendingLeaves] = await Promise.all([
    attList({ userId: req.user.id, from: addDays(date, -45), to: date, statusesNe: 'absent' }),
    leaveList({ userId: req.user.id, statuses: ['approved'], from: `${date.slice(0, 4)}-01-01` }),
    leaveCount(req.user.id, 'pending'),
  ]);
  const leaveTaken: Record<string, number> = {};
  myLeaves.forEach((l) => (leaveTaken[l.type] = (leaveTaken[l.type] ?? 0) + Number(l.days)));
  const personal = {
    weekMinutes: sumBy(mine.filter((r) => r.date >= weekStart), (r) => r.worked_minutes),
    monthMinutes: sumBy(mine.filter((r) => r.date >= monthStart), (r) => r.worked_minutes),
    monthDays: mine.filter((r) => r.date >= monthStart).length,
    monthLate: mine.filter((r) => r.date >= monthStart && r.late_minutes > 0).length,
    monthOvertime: sumBy(mine.filter((r) => r.date >= monthStart), (r) => r.overtime_minutes),
    pendingLeaves,
    last7: datesBetween(addDays(date, -6), date).map((d) => ({ date: d, minutes: mine.find((r) => r.date === d)?.worked_minutes ?? 0 })),
    leaveTaken,
  };
  if (req.user.role === 'employee') return void res.json({ personal, overview: null });

  // ---- company (admin) or team (team head) overview ----
  const admin = req.user.role === 'admin';
  const ownTeam = admin ? null : await headedTeam(req.user);
  const [teams, allActive, shiftRows] = await Promise.all([
    allTeams(admin ? undefined : { ids: ownTeam ? [ownTeam.id] : [] }),
    listUsers({ activeOnly: true, roleNe: 'admin' }),
    allShifts(),
  ]);
  const people: AppUser[] = admin ? allActive : allActive.filter((p) => p.team === (ownTeam?.id ?? null));
  const ids = people.map((p) => p._id);
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  const shifts = new Map(shiftRows.map((s) => [s.id, {
    name: s.name, startTime: s.start_time, endTime: s.end_time,
    breakMinutes: s.break_minutes, graceMinutes: s.grace_minutes, workingDays: s.working_days ?? [1, 2, 3, 4, 5],
  } satisfies ShiftRules]));
  const shiftOf = (u: { shift?: string | null }) => (u.shift ? shifts.get(u.shift) : undefined) ?? DEFAULT_SHIFT;

  const since = addDays(date, -29);
  const [records, leaves, workRows] = await Promise.all([
    attList({ userIds: ids, from: since, to: date }),
    leaveList({ userIds: ids, statuses: ['approved', 'pending'], toGte: since, fromLte: addDays(date, 7) }),
    workList({ userIds: ids, date, assignedOnly: true }),
  ]);
  const approved = leaves.filter((l) => l.status === 'approved');
  const onLeaveOn = (uid: string, d: string) => approved.some((l) => l.user_id === uid && l.from_date <= d && l.to_date >= d && !l.half_day);
  const worked = (r: { status: string }) => r.status !== 'absent';

  const todayStatus = (u: AppUser) => {
    const rec = records.find((r) => r.date === date && r.user_id === u.id);
    if (rec) return rec.status === 'absent' ? 'absent' : rec.status;
    return onLeaveOn(u.id, date) ? 'leave' : 'not_in';
  };

  const workToday = workRows.reduce(
    (t, w) => ({ assigned: t.assigned + 1, completed: t.completed + (w.status === 'completed' ? 1 : 0), blocked: t.blocked + (w.status === 'blocked' ? 1 : 0) }),
    { assigned: 0, completed: 0, blocked: 0 },
  );

  const statuses = people.map((u) => ({ u, status: todayStatus(u) }));
  const count = (list: typeof statuses, f: (s: string) => boolean) => list.filter((x) => f(x.status)).length;
  const isIn = (s: string) => ['present', 'late', 'half_day'].includes(s);

  // Attendance rate over the last 30 days: days worked / days expected (working days, minus leave).
  const rate30 = (list: AppUser[]) => {
    let expected = 0, attended = 0, minutes = 0;
    for (const u of list) {
      const shift = shiftOf(u);
      for (const d of datesBetween(since > u.joinDate ? since : u.joinDate, addDays(date, -1))) {
        if (!isWorkingDay(d, shift) || onLeaveOn(u.id, d)) continue;
        expected++;
        const rec = records.find((r) => r.date === d && r.user_id === u.id && worked(r));
        if (rec) { attended++; minutes += rec.worked_minutes; }
      }
    }
    return { rate: pct(attended, expected), avgMinutes: attended ? Math.round(minutes / attended) : 0 };
  };

  const headIds = [...new Set(teams.map((t) => t.head_id).filter((x): x is string => Boolean(x)))];
  const headUsers = headIds.length ? await listUsers({ ids: headIds }) : [];
  const headName = new Map(headUsers.map((h) => [h.id, h.name]));

  const teamCards = teams.map((t) => {
    const members = people.filter((p) => p.team === t.id);
    const st = statuses.filter((x) => members.some((m) => m.id === x.u.id));
    const head = t.head_id ? { id: t.head_id, name: headName.get(t.head_id) ?? people.find((p) => p.id === t.head_id)?.name ?? '' } : null;
    const headStatus = head ? (statuses.find((x) => x.u.id === head.id)?.status ?? 'not_in') : 'none';
    const r = rate30(members);
    const working = members.filter((m) => isWorkingDay(date, shiftOf(m))).length;
    return {
      id: t.id, name: t.name, color: t.color, description: t.description,
      head, headStatus,
      members: members.length, present: count(st, isIn), late: count(st, (s) => s === 'late'),
      onLeave: count(st, (s) => s === 'leave'), absent: count(st, (s) => s === 'absent'), notIn: count(st, (s) => s === 'not_in'),
      todayRate: pct(count(st, isIn), Math.max(0, working - count(st, (s) => s === 'leave'))),
      rate30: r.rate, avgMinutes: r.avgMinutes,
      pendingLeaves: leaves.filter((l) => l.status === 'pending' && members.some((m) => m.id === l.user_id)).length,
      // Cover is needed when the head is on leave, absent, missing, or still not in well after the day started.
      coverNeeded: members.length > 0 && (!head || ['leave', 'absent'].includes(headStatus) || (headStatus === 'not_in' && isWorkingDay(date, DEFAULT_SHIFT) && now().hour >= 11)),
    };
  });

  const working = people.filter((p) => isWorkingDay(date, shiftOf(p))).length;
  const onLeaveCount = count(statuses, (s) => s === 'leave');
  const trend = datesBetween(addDays(date, -13), date).map((d) => {
    const expectedUsers = people.filter((p) => p.joinDate <= d && isWorkingDay(d, shiftOf(p)) && !onLeaveOn(p.id, d));
    const present = records.filter((r) => r.date === d && worked(r)).length;
    return { date: d, present, expected: expectedUsers.length, rate: pct(present, expectedUsers.length) };
  });

  const monthRecords = records.filter((r) => r.date >= monthStart && worked(r));
  const lateBy = new Map<string, { count: number; minutes: number }>();
  monthRecords.filter((r) => r.late_minutes > 0).forEach((r) => {
    const cur = lateBy.get(String(r.user_id)) ?? { count: 0, minutes: 0 };
    lateBy.set(String(r.user_id), { count: cur.count + 1, minutes: cur.minutes + r.late_minutes });
  });
  const personById = new Map(people.map((p) => [p.id, p]));
  const topLate = [...lateBy.entries()]
    .map(([id, v]) => ({ name: personById.get(id)?.name ?? '', team: personById.get(id)?.team ? teamName.get(personById.get(id)!.team!) ?? '' : '', ...v }))
    .sort((a, b) => b.count - a.count || b.minutes - a.minutes).slice(0, 5);

  const mix: Record<string, number> = {};
  approved.filter((l) => l.to_date >= monthStart && l.from_date <= date).forEach((l) => (mix[l.type] = (mix[l.type] ?? 0) + Number(l.days)));

  const upcomingLeaves = approved
    .filter((l) => l.to_date >= date).sort((a, b) => a.from_date.localeCompare(b.from_date)).slice(0, 8)
    .map((l) => ({ name: personById.get(l.user_id)?.name ?? '', type: l.type, from: l.from_date, to: l.to_date }));

  // Who decides what: employees' leave goes to team heads, team heads' leave goes to admins.
  const pendingAll = leaves.filter((l) => l.status === 'pending');
  const headIdSet = new Set(people.filter((p) => p.role === 'team_head').map((p) => p.id));
  const mineToDecide = pendingAll.filter((l) => (admin ? headIdSet.has(l.user_id) : !headIdSet.has(l.user_id)));
  const awaitingHeads = admin ? pendingAll.filter((l) => !headIdSet.has(l.user_id)) : [];

  // ---- alerts (admin) ----
  const alerts: { level: 'urgent' | 'warn' | 'info'; title: string; detail: string; link: string }[] = [];
  if (admin) {
    teamCards.filter((t) => !t.head && t.members > 0).forEach((t) => alerts.push({ level: 'warn', title: `${t.name} has no team head`, detail: 'Leave requests from this team have no one to decide them.', link: '/people' }));
    teamCards.filter((t) => t.coverNeeded && t.head).forEach((t) => alerts.push({ level: 'urgent', title: `${t.name}: head ${t.headStatus === 'leave' ? 'is on leave' : 'is not at work'}`, detail: 'You can mark this team’s attendance today.', link: `/attendance?team=${t.id}` }));
    const stale = awaitingHeads.filter((l) => l.created_at && Date.now() - new Date(l.created_at).getTime() > 2 * 86400000);
    if (stale.length) alerts.push({ level: 'warn', title: `${stale.length} leave request${stale.length > 1 ? 's' : ''} waiting over 2 days`, detail: 'Remind the team heads to decide them.', link: '/leaves' });
    if (mineToDecide.length) alerts.push({ level: 'info', title: `${mineToDecide.length} team head leave request${mineToDecide.length > 1 ? 's' : ''} for you`, detail: 'Only admins can decide these.', link: '/leaves' });
    const [open, notices] = await Promise.all([attCountMissedCheckouts(ids, addDays(date, -14), date), allNotices()]);
    if (open) alerts.push({ level: 'warn', title: `${open} missed check-out${open > 1 ? 's' : ''}`, detail: 'These days have no check-out time.', link: '/attendance' });
    if (now().hour >= 11) teamCards.filter((t) => t.members > 1 && t.todayRate !== null && t.todayRate < 60).forEach((t) => alerts.push({ level: 'warn', title: `${t.name}: only ${t.todayRate}% in today`, detail: `${t.present} of ${t.members} are at work.`, link: `/attendance?team=${t.id}` }));
    const waiting = notices.filter((n) => (!n.expires_at || n.expires_at >= date) && n.acknowledged_by.length < n.recipients.length);
    if (waiting.length) alerts.push({ level: 'info', title: `${waiting.length} notice${waiting.length > 1 ? 's' : ''} not yet acknowledged`, detail: 'Some team heads have not confirmed they read them.', link: '/' });
  }

  const unacked = admin ? [] : (await noticesForRecipient(req.user.id))
    .filter((n) => !n.acknowledged_by.includes(req.user.id) && (!n.expires_at || n.expires_at >= date));
  const creators = unacked.length ? await listUsers({ ids: [...new Set(unacked.map((n) => n.created_by))] }) : [];
  const creatorName = new Map(creators.map((u) => [u.id, u.name]));

  res.json({
    personal,
    overview: {
      scope: admin ? 'company' : 'team',
      teamName: ownTeam?.name ?? null,
      employees: people.length, working,
      present: count(statuses, isIn), late: count(statuses, (s) => s === 'late'), onLeave: onLeaveCount,
      absent: count(statuses, (s) => s === 'absent'), notIn: count(statuses, (s) => s === 'not_in'),
      todayRate: pct(count(statuses, isIn), Math.max(0, working - onLeaveCount)),
      workToday,
      hoursToday: sumBy(records.filter((r) => r.date === date && worked(r)), (r) => r.worked_minutes),
      monthOvertime: sumBy(monthRecords, (r) => r.overtime_minutes),
      monthLateCount: monthRecords.filter((r) => r.late_minutes > 0).length,
      pendingDecisions: mineToDecide.length, awaitingHeads: awaitingHeads.length,
      trend, leaveMix: Object.entries(mix).map(([type, days]) => ({ type, days })),
      topLate, upcomingLeaves, teams: teamCards, alerts,
      roster: admin ? null : statuses.map(({ u, status }) => {
        const rec = records.find((r) => r.date === date && r.user_id === u.id);
        return { id: u.id, name: u.name, isHead: u.role === 'team_head', status, checkIn: rec?.check_in ?? null, checkOut: rec?.check_out ?? null };
      }).sort((a, b) => a.name.localeCompare(b.name)),
      notices: unacked.map((n) => ({ _id: n.id, title: n.title, message: n.message, priority: n.priority, from: creatorName.get(n.created_by) })),
    },
  });
});
