/**
 * API shapes. Database rows are snake_case Postgres records; the frontend contract
 * (kept unchanged through the Supabase migration) uses camelCase with `_id` ids.
 * Everything the client receives passes through one of these mappers, so internal
 * columns (password_hash, token_version, …) can never leak.
 */
import type { AppUser } from './types.js';
import type { AttendanceRow, InstructionRow, LeaveRow, NotificationRow, ShiftRow, TeamRow } from './db.js';

export type Ref = { _id: string; name: string } | null;

export function publicUser(u: AppUser, team: Ref = null, shift: Ref = null) {
  return {
    _id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    designation: u.designation ?? undefined,
    active: u.active,
    team: u.role === 'admin' ? null : team,
    shift: u.role === 'admin' ? null : shift,
    joinDate: u.joinDate,
  };
}

export function publicShift(s: ShiftRow) {
  return {
    _id: s.id,
    name: s.name,
    startTime: s.start_time,
    endTime: s.end_time,
    breakMinutes: s.break_minutes,
    graceMinutes: s.grace_minutes,
    workingDays: s.working_days ?? [1, 2, 3, 4, 5],
  };
}

export function teamApi(t: TeamRow, head: Ref = null, members = 0, people: unknown[] = []) {
  return {
    _id: t.id,
    name: t.name,
    description: t.description,
    color: t.color,
    head,
    members,
    people,
  };
}

export function attendanceApi(r: AttendanceRow, user: Ref | string = r.user_id) {
  return {
    _id: r.id,
    user,
    date: r.date,
    checkIn: r.check_in,
    checkOut: r.check_out,
    workedMinutes: r.worked_minutes,
    lateMinutes: r.late_minutes,
    overtimeMinutes: r.overtime_minutes,
    status: r.status,
    source: r.source,
    markedBy: r.marked_by,
    corrections: r.corrections ?? [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function leaveApi(l: LeaveRow, user: unknown = l.user_id, decidedBy: unknown = l.decided_by) {
  return {
    _id: l.id,
    user,
    type: l.type,
    from: l.from_date,
    to: l.to_date,
    halfDay: l.half_day,
    days: Number(l.days),
    reason: l.reason,
    status: l.status,
    decidedBy,
    decidedAt: l.decided_at,
    decisionNote: l.decision_note,
    createdAt: l.created_at,
    updatedAt: l.updated_at,
  };
}

export function notificationApi(n: NotificationRow) {
  return {
    _id: n.id,
    user: n.user_id,
    type: n.type,
    title: n.title,
    message: n.message,
    link: n.link,
    read: n.read,
    seen: n.seen,
    createdAt: n.created_at,
    updatedAt: n.updated_at,
  };
}

export function instructionApi(ins: InstructionRow, from: Ref) {
  return {
    _id: ins.id,
    from,
    audience: ins.audience,
    title: ins.title,
    message: ins.message,
    recipientCount: ins.recipients?.length ?? 0,
    createdAt: ins.created_at,
    updatedAt: ins.updated_at,
  };
}
