import { Router } from 'express';
import { DateTime } from 'luxon';
import { z } from 'zod';
import { allShifts, allTeams, attList, leaveList, listUsers } from '../db.js';
import { HttpError, dateKey, objectId, parse } from '../utils/http.js';
import { visibleUserIds } from '../utils/scope.js';
import { sendReport, type Report } from '../utils/export.js';
import { buildRegister } from '../utils/register.js';
import { config } from '../config.js';
import { DEFAULT_SHIFT, addDays, datesBetween, isWorkingDay, toShiftRules, today, type ShiftRules } from '../utils/time.js';

export const reportsRouter = Router();

const hours = (minutes: number) => Math.round((minutes / 60) * 100) / 100;
const clock = (d?: string | null) => (d ? DateTime.fromISO(d).setZone(config.timezone).toFormat('HH:mm') : '');
const label = (s: string) => s.replace('_', ' ');

reportsRouter.get('/:type', async (req, res) => {
  const type = parse(z.enum(['attendance', 'leave', 'summary', 'register']), req.params.type);
  const q = parse(
    z.object({
      from: dateKey,
      to: dateKey,
      team: objectId.optional(),
      user: objectId.optional(),
      format: z.enum(['json', 'csv', 'xlsx', 'pdf']).default('json'),
    }),
    req.query,
  );
  if (q.to < q.from || q.to > addDays(q.from, 366)) throw new HttpError(400, 'Choose a period of up to one year');

  const finish = async (r: Report) => {
    if (q.format === 'json') return void res.json(r);
    await sendReport(res, q.format, `workforce360-${type}-${q.from}-to-${q.to}`, r);
  };

  if (type === 'register') {
    const rows = (await buildRegister(req.user, { from: q.from, to: q.to, team: q.team, user: q.user })) as any[];
    const attendance = (r: any) => (r.status === 'absent' && !r.checkIn ? 'absent' : label(r.status));
    return finish({
      title: 'Daily register',
      subtitle: `${q.from} to ${q.to}. Time zone: ${config.timezone}`,
      columns: ['Name', 'Team', 'Date', 'Check in', 'Check out', 'Attendance', 'Leave status', 'Leave reason', 'Hours', 'Work assignment', 'Work status', 'Comments'],
      rows: rows.map((r) => [
        r.user.name, r.user.team?.name ?? '', r.date, clock(r.checkIn), r.open ? 'open' : clock(r.checkOut), attendance(r),
        r.leave ? `${r.leave.status} ${r.leave.type}` : '', r.leave?.reason ?? '', hours(r.workedMinutes),
        r.assignment, r.workStatus ? label(r.workStatus) : '', r.comments.map((c: any) => `${c.byName}: ${c.text}`).join(' | '),
      ]),
    });
  }

  // Start from what the caller may see; filters can only narrow it.
  const visible = await visibleUserIds(req.user);
  const visibleSet = visible ? new Set(visible) : null;
  let users = await listUsers();
  users = users.filter((u) => u.role !== 'admin');
  if (visibleSet) users = users.filter((u) => visibleSet.has(u.id));
  if (q.team) users = users.filter((u) => u.team === q.team);
  if (q.user) users = users.filter((u) => u.id === q.user);
  const ids = users.map((u) => u.id);
  const byId = new Map(users.map((u) => [u.id, u]));

  // Exports must never silently truncate: size limits to the period/population
  // (attendance ≤ 1 row per person per day; leaves generously above any total).
  const dayCount = datesBetween(q.from, q.to).length;
  const [teamRows, recordRows, leaveRows, shiftRows] = await Promise.all([
    allTeams(),
    attList({ userIds: ids, from: q.from, to: q.to, limit: Math.max(1000, ids.length * Math.max(dayCount, 1)) }),
    leaveList({ userIds: ids, fromLte: q.to, toGte: q.from, limit: 100000 }),
    allShifts(),
  ]);
  const records = recordRows.sort((a, b) => a.date.localeCompare(b.date));
  const leaves = leaveRows.sort((a, b) => a.from_date.localeCompare(b.from_date));
  const teamName = new Map(teamRows.map((t) => [t.id, t.name]));
  const teamOf = (uId: string) => {
    const u = byId.get(uId);
    return u?.team ? teamName.get(u.team) ?? '' : '';
  };
  const who = (id: unknown) => byId.get(String(id))!;

  const subtitle = `${q.from} to ${q.to}. Time zone: ${config.timezone}`;
  let report: Report;

  if (type === 'attendance') {
    report = {
      title: 'Attendance',
      subtitle,
      columns: ['Date', 'Employee', 'Team', 'Check in', 'Check out', 'Hours', 'Late (min)', 'Overtime (h)', 'Status'],
      rows: records.map((r) => [
        r.date,
        who(r.user_id).name,
        teamOf(r.user_id),
        clock(r.check_in),
        clock(r.check_out) || 'missing',
        hours(r.worked_minutes),
        r.late_minutes,
        hours(r.overtime_minutes),
        label(r.status),
      ]),
    };
  } else if (type === 'leave') {
    report = {
      title: 'Leave',
      subtitle,
      columns: ['Employee', 'Team', 'Type', 'From', 'To', 'Days', 'Status', 'Reason'],
      rows: leaves.map((l) => [
        who(l.user_id).name,
        teamOf(l.user_id),
        l.type,
        l.from_date,
        l.to_date,
        Number(l.days),
        l.status,
        l.reason,
      ]),
    };
  } else {
    const todayKey = today();
    const last = q.to < todayKey ? q.to : todayKey;
    const shifts = new Map<string, ShiftRules>(shiftRows.map((s) => [s.id, toShiftRules(s)]));
    // Group once instead of filtering all records/leaves for every person (O(n²)).
    const groupByUser = <T extends { user_id: string }>(items: T[]) => {
      const map = new Map<string, T[]>();
      for (const item of items) {
        const list = map.get(item.user_id);
        if (list) list.push(item);
        else map.set(item.user_id, [item]);
      }
      return map;
    };
    const recordsByUser = groupByUser(records);
    const leavesByUser = groupByUser(leaves);
    const rows = users.map((u) => {
      const shift = (u.shift ? shifts.get(u.shift) : undefined) ?? DEFAULT_SHIFT;
      const mine = (recordsByUser.get(u.id) ?? []).filter((r) => r.status !== 'absent');
      const approved = (leavesByUser.get(u.id) ?? []).filter((l) => l.status === 'approved');
      const attended = new Set(mine.map((r) => r.date));
      let leaveDays = 0;
      let absent = 0;
      for (const d of datesBetween(q.from > u.joinDate ? q.from : u.joinDate, last)) {
        if (!isWorkingDay(d, shift)) continue;
        const leave = approved.find((l) => l.from_date <= d && l.to_date >= d);
        const onLeave = leave ? (leave.half_day ? 0.5 : 1) : 0;
        leaveDays += onLeave;
        // Today is not counted as absent: the day is not over.
        if (!attended.has(d) && d < todayKey) absent += 1 - onLeave;
      }
      return [
        u.name,
        u.team ? teamName.get(u.team) ?? '' : '',
        mine.length,
        mine.filter((r) => r.late_minutes > 0).length,
        leaveDays,
        absent,
        hours(mine.reduce((t, r) => t + r.worked_minutes, 0)),
        hours(mine.reduce((t, r) => t + r.overtime_minutes, 0)),
      ];
    });
    report = {
      title: 'Summary',
      subtitle,
      columns: ['Employee', 'Team', 'Days present', 'Late days', 'Leave days', 'Absent days', 'Hours', 'Overtime (h)'],
      rows,
    };
  }

  await finish(report);
});
