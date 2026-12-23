import { Router } from 'express';
import { DateTime } from 'luxon';
import {
  allNotices, allShifts, allTeams, attCountMissedCheckouts, attList, leaveCount, leaveList,
  listUsers, noticesForRecipient, workList,
} from '../db.js';
import { headedTeam } from '../utils/scope.js';
import { DEFAULT_SHIFT, addDays, datesBetween, isWorkingDay, now, shiftFor, toShiftRules, today, type ShiftRules } from '../utils/time.js';
import type { AppUser } from '../types.js';

export const dashboardRouter = Router();

const sumBy = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((t, r) => t + f(r), 0);
const pct = (a: number, b: number) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : null);

dashboardRouter.get('/', async (req, res) => {
  const date = today();
  const weekStart = DateTime.fromISO(date).startOf('week').toISODate()!;
  const monthStart = `${date.slice(0, 7)}-01`;

  // ---- the person's own numbers (everyone gets these) ----
  const [mine, myLeaves, pendingLeaves, myShift] = await Promise.all([
    attList({ userId: req.user.id, from: addDays(date, -45), to: date, statusesNe: 'absent' }),
    // Overlap with this year (not "starts this year"): a leave spanning
    // Jan 1 counts its January working days instead of vanishing.
    leaveList({ userId: req.user.id, statuses: ['approved'], toGte: `${date.slice(0, 4)}-01-01`, fromLte: `${date.slice(0, 4)}-12-31` }),
    leaveCount(req.user.id, 'pending'),
    shiftFor(req.user),
  ]);
  const mineByDate = new Map(mine.map((r) => [r.date, r]));
  const leaveTaken: Record<string, number> = {};
  const yearStart = `${date.slice(0, 4)}-01-01`; const yearEnd = `${date.slice(0, 4)}-12-31`;
  myLeaves.forEach((l) => {
    if (l.half_day) {
      if (l.from_date >= yearStart && l.from_date <= yearEnd) leaveTaken[l.type] = (leaveTaken[l.type] ?? 0) + 0.5;
      return;
    }
    const clipFrom = l.from_date > yearStart ? l.from_date : yearStart;
    const clipTo = l.to_date < yearEnd ? l.to_date : yearEnd;
    const days = datesBetween(clipFrom, clipTo).filter((d) => isWorkingDay(d, myShift)).length;
    leaveTaken[l.type] = (leaveTaken[l.type] ?? 0) + days;
  });
  const personal = {
    weekMinutes: sumBy(mine.filter((r) => r.date >= weekStart), (r) => r.worked_minutes),
    monthMinutes: sumBy(mine.filter((r) => r.date >= monthStart), (r) => r.worked_minutes),
    monthDays: mine.filter((r) => r.date >= monthStart).length,
    monthLate: mine.filter((r) => r.date >= monthStart && r.late_minutes > 0).length,
    monthOvertime: sumBy(mine.filter((r) => r.date >= monthStart), (r) => r.overtime_minutes),
    pendingLeaves,
    last7: datesBetween(addDays(date, -6), date).map((d) => ({ date: d, minutes: mineByDate.get(d)?.worked_minutes ?? 0 })),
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
  const shifts = new Map<string, ShiftRules>(shiftRows.map((s) => [s.id, toShiftRules(s)]));
  const shiftOf = (u: { shift?: string | null }) => (u.shift ? shifts.get(u.shift) : undefined) ?? DEFAULT_SHIFT;

  const since = addDays(date, -29);
  const [records, leaves, workRows] = await Promise.all([
    // 30 days × people is the true maximum row count; the old 1000 cap
    // silently corrupted rates/trends once a company passed ~34 staff.
    attList({ userIds: ids, from: since, to: date, limit: Math.max(1000, ids.length * 31) }),
    leaveList({ userIds: ids, statuses: ['approved', 'pending'], toGte: since, fromLte: addDays(date, 7), limit: Math.max(500, ids.length * 40) }),
    workList({ userIds: ids, date, assignedOnly: true }),
  ]);
  const approved = leaves.filter((l) => l.status === 'approved');
  // Expand each full-day approved leave into the dates it covers (clipped to
  // the 30-day window this endpoint uses), so the per-person-per-day leave
  // lookups below are O(1) instead of scanning every leave for that person.
  const leaveDatesByUser = new Map<string, Set<string>>();
  for (const l of approved) {
    if (l.half_day) continue;
    const from = l.from_date > since ? l.from_date : since;
    const to = l.to_date < date ? l.to_date : date;
    if (from > to) continue;
    let set = leaveDatesByUser.get(l.user_id);
    if (!set) { set = new Set(); leaveDatesByUser.set(l.user_id, set); }
    for (const d of datesBetween(from, to)) set.add(d);
  }
  const onLeaveOn = (uid: string, d: string) => leaveDatesByUser.get(uid)?.has(d) ?? false;
  const worked = (r: { status: string }) => r.status !== 'absent';
  const recByUserDate = new Map(records.map((r) => [`${r.user_id}|${r.date}`, r]));
  const workedCountByDate = new Map<string, number>();
  records.forEach((r) => { if (worked(r)) workedCountByDate.set(r.date, (workedCountByDate.get(r.date) ?? 0) + 1); });
  const personById = new Map(people.map((p) => [p.id, p]));
  const membersByTeam = new Map<string, AppUser[]>();
  people.forEach((p) => {
    if (!p.team) return;
    const rows = membersByTeam.get(p.team) ?? [];
    rows.push(p);
    membersByTeam.set(p.team, rows);
  });
  const pendingByUser = new Map<string, number>();
  leaves.filter((l) => l.status === 'pending').forEach((l) => pendingByUser.set(l.user_id, (pendingByUser.get(l.user_id) ?? 0) + 1));

  const todayStatus = (u: AppUser) => {
    const rec = recByUserDate.get(`${u.id}|${date}`);
    if (rec) return rec.status === 'absent' ? 'absent' : rec.status;
    return onLeaveOn(u.id, date) ? 'leave' : 'not_in';
  };

  const workToday = workRows.reduce(
    (t, w) => ({ assigned: t.assigned + 1, completed: t.completed + (w.status === 'completed' ? 1 : 0), blocked: t.blocked + (w.status === 'blocked' ? 1 : 0) }),
    { assigned: 0, completed: 0, blocked: 0 },
  );

  const statuses = people.map((u) => ({ u, status: todayStatus(u) }));
  const statusByUser = new Map(statuses.map((s) => [s.u.id, s.status]));
  const count = (list: typeof statuses, f: (s: string) => boolean) => list.filter((x) => f(x.status)).length;
  const isIn = (s: string) => ['present', 'late', 'half_day'].includes(s);

  // Attendance rate over the last 30 days: days worked / days expected (working days, minus leave).
  // Working days for each shift and the date list are computed once, not per person.
  const rateDates = datesBetween(since, addDays(date, -1));
  const workingDatesByShift = new Map<ShiftRules, string[]>();
  const workingDates = (shift: ShiftRules) => {
    let dates = workingDatesByShift.get(shift);
    if (!dates) {
      dates = rateDates.filter((d) => isWorkingDay(d, shift));
      workingDatesByShift.set(shift, dates);
    }
    return dates;
  };
  const rate30 = (list: AppUser[]) => {
    let expected = 0, attended = 0, minutes = 0;
    for (const u of list) {
      for (const d of workingDates(shiftOf(u))) {
        if (d < u.joinDate || onLeaveOn(u.id, d)) continue;
        expected++;
        const rec = recByUserDate.get(`${u.id}|${d}`);
        if (rec && worked(rec)) { attended++; minutes += rec.worked_minutes; }
      }
    }
    return { rate: pct(attended, expected), avgMinutes: attended ? Math.round(minutes / attended) : 0 };
  };

  // Tail queries in one parallel batch instead of three sequential rounds:
  // heads not already among `people`, missed check-outs + notices (admin),
  // and this head's unacknowledged notices (team head). Each costs an Atlas
  // round trip, so batching them saves ~2 serial waits per dashboard load.
  const headIds = [...new Set(teams.map((t) => t.head_id).filter((x): x is string => Boolean(x)))];
  const missingHeads = headIds.filter((id) => !personById.has(id));
  const [headUsers, missedCheckouts, adminNotices, myNotices] = await Promise.all([
    missingHeads.length ? listUsers({ ids: missingHeads }) : [],
    admin ? attCountMissedCheckouts(ids, addDays(date, -14), date) : 0,
    admin ? allNotices() : [],
    admin ? [] : noticesForRecipient(req.user.id),
  ]);
  const headName = new Map<string, string>(headUsers.map((h) => [h.id, h.name]));
  people.forEach((p) => { if (!headName.has(p.id)) headName.set(p.id, p.name); });

  const teamCards = teams.map((t) => {
    const members = membersByTeam.get(t.id) ?? [];
    const st = members.map((u) => ({ u, status: statusByUser.get(u.id) ?? 'not_in' }));
    const head = t.head_id ? { id: t.head_id, name: headName.get(t.head_id) ?? '' } : null;
    const headStatus = head ? (statusByUser.get(head.id) ?? 'not_in') : 'none';
    const r = rate30(members);
    const working = members.filter((m) => isWorkingDay(date, shiftOf(m))).length;
    return {
      id: t.id, name: t.name, color: t.color, description: t.description,
      head, headStatus,
      members: members.length, present: count(st, isIn), late: count(st, (s) => s === 'late'),
      onLeave: count(st, (s) => s === 'leave'), absent: count(st, (s) => s === 'absent'), notIn: count(st, (s) => s === 'not_in'),
      todayRate: pct(count(st, isIn), Math.max(0, working - count(st, (s) => s === 'leave'))),
      rate30: r.rate, avgMinutes: r.avgMinutes,
      pendingLeaves: members.reduce((n, m) => n + (pendingByUser.get(m.id) ?? 0), 0),
      // Cover is needed when the head is on leave, absent, missing, or still not in well after the day started.
      coverNeeded: members.length > 0 && (!head || ['leave', 'absent'].includes(headStatus) || (headStatus === 'not_in' && isWorkingDay(date, DEFAULT_SHIFT) && now().hour >= 11)),
    };
  });

  const working = people.filter((p) => isWorkingDay(date, shiftOf(p))).length;
  const onLeaveCount = count(statuses, (s) => s === 'leave');
  const trend = datesBetween(addDays(date, -13), date).map((d) => {
    const expectedUsers = people.filter((p) => p.joinDate <= d && isWorkingDay(d, shiftOf(p)) && !onLeaveOn(p.id, d));
    const present = workedCountByDate.get(d) ?? 0;
    return { date: d, present, expected: expectedUsers.length, rate: pct(present, expectedUsers.length) };
  });

  const monthRecords = records.filter((r) => r.date >= monthStart && worked(r));
  const lateBy = new Map<string, { count: number; minutes: number }>();
  monthRecords.filter((r) => r.late_minutes > 0).forEach((r) => {
    const cur = lateBy.get(String(r.user_id)) ?? { count: 0, minutes: 0 };
    lateBy.set(String(r.user_id), { count: cur.count + 1, minutes: cur.minutes + r.late_minutes });
  });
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
    const open = missedCheckouts;
    const notices = adminNotices;
    if (open) alerts.push({ level: 'warn', title: `${open} missed check-out${open > 1 ? 's' : ''}`, detail: 'These days have no check-out time.', link: '/attendance' });
    if (now().hour >= 11) teamCards.filter((t) => t.members > 1 && t.todayRate !== null && t.todayRate < 60).forEach((t) => alerts.push({ level: 'warn', title: `${t.name}: only ${t.todayRate}% in today`, detail: `${t.present} of ${t.members} are at work.`, link: `/attendance?team=${t.id}` }));
    const waiting = notices.filter((n) => (!n.expires_at || n.expires_at >= date) && n.acknowledged_by.length < n.recipients.length);
    if (waiting.length) alerts.push({ level: 'info', title: `${waiting.length} notice${waiting.length > 1 ? 's' : ''} not yet acknowledged`, detail: 'Some team heads have not confirmed they read them.', link: '/' });
  }

  const unacked = admin ? [] : myNotices
    .filter((n) => !n.acknowledged_by.includes(req.user.id) && (!n.expires_at || n.expires_at >= date));
  // Notice creators are usually admins (not in `people`); fetch only the missing names.
  const missingCreators = [...new Set(unacked.map((n) => n.created_by))].filter((id) => !personById.has(id));
  const creators = missingCreators.length ? await listUsers({ ids: missingCreators }) : [];
  const creatorName = new Map<string, string>(creators.map((u) => [u.id, u.name]));
  people.forEach((p) => { if (!creatorName.has(p.id)) creatorName.set(p.id, p.name); });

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
        const rec = recByUserDate.get(`${u.id}|${date}`);
        return { id: u.id, name: u.name, isHead: u.role === 'team_head', status, checkIn: rec?.check_in ?? null, checkOut: rec?.check_out ?? null };
      }).sort((a, b) => a.name.localeCompare(b.name)),
      notices: unacked.map((n) => ({ _id: n.id, title: n.title, message: n.message, priority: n.priority, from: creatorName.get(n.created_by) })),
    },
  });
});
