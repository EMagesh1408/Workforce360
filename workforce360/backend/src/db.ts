import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseConfigured, supabaseServiceKey, supabaseUrl } from './config.js';
import { HttpError } from './utils/http.js';
import type { AppUser, Role } from './types.js';

/**
 * Supabase (Postgres) data layer.
 *
 * The browser never talks to Supabase: this server connects with the service_role key,
 * Row Level Security denies the anon key everything (see supabase/schema.sql), and every
 * route returns the same JSON shapes it always did. All queries are parameterised by
 * PostgREST — no string-built SQL anywhere.
 */

let client: SupabaseClient | null = null;
export function db(): SupabaseClient {
  if (!supabaseConfigured) {
    throw new HttpError(503, 'Database is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env (see README → Supabase setup).');
  }
  client ??= createClient(supabaseUrl, supabaseServiceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

/** Count-only query (HEAD): returns the match count without transferring rows. */
async function mustCount(p: PromiseLike<{ count: number | null; error: { code?: string; message: string } | null }>): Promise<number> {
  const { count, error } = await p;
  if (error) {
    console.error('Supabase count failed:', error.code, error.message);
    throw new HttpError(500, 'Database error. Please try again.');
  }
  return count ?? 0;
}

/** Unwrap a PostgREST result, turning failures into clean HTTP errors. */
async function must<T>(p: PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) {
    if (error.code === '23505') throw new HttpError(409, 'That already exists');
    console.error('Supabase query failed:', error.code, error.message);
    throw new HttpError(500, 'Database error. Please try again.');
  }
  return data as T;
}

/* ------------------------------------------------------------------ row shapes */

export type UserRow = {
  id: string; name: string; email: string; password_hash: string | null; role: Role;
  designation: string | null; team_id: string | null; shift_id: string | null;
  join_date: string; active: boolean; must_change_password: boolean; token_version: number;
  created_at: string; updated_at: string;
};
export type TeamRow = { id: string; name: string; description: string; color: string; head_id: string | null; created_at: string; updated_at: string };
export type ShiftRow = { id: string; name: string; start_time: string; end_time: string; break_minutes: number; grace_minutes: number; working_days: number[]; created_at: string; updated_at: string };
export type AttendanceRow = {
  id: string; user_id: string; date: string; check_in: string | null; check_out: string | null;
  worked_minutes: number; late_minutes: number; overtime_minutes: number; status: string; source: string;
  marked_by: string | null; corrections: Correction[]; created_at: string; updated_at: string;
};
export type Correction = { by?: string; at?: string; reason?: string; previousCheckIn?: string | null; previousCheckOut?: string | null };
export type LeaveRow = {
  id: string; user_id: string; type: string; from_date: string; to_date: string; half_day: boolean;
  days: number; reason: string; status: string; decided_by: string | null; decided_at: string | null;
  decision_note: string | null; created_at: string; updated_at: string;
};
export type WorkRow = {
  id: string; user_id: string; date: string; assignment: string; assigned_by: string | null;
  status: string; comments: WorkComment[]; created_at: string; updated_at: string;
};
export type WorkComment = { by?: string; byName?: string; text?: string; at?: string };
export type NotificationRow = {
  id: string; user_id: string; type: string; title: string; message: string; link: string | null;
  read: boolean; seen: boolean; created_at: string; updated_at: string;
};
export type InstructionRow = {
  id: string; from_id: string; recipients: string[]; audience: string; title: string; message: string;
  created_at: string; updated_at: string;
};
export type NoticeRow = {
  id: string; created_by: string; title: string; message: string; priority: string;
  recipients: string[]; acknowledged_by: string[]; expires_at: string | null; created_at: string; updated_at: string;
};

export const toAppUser = (r: UserRow): AppUser => ({
  id: r.id, _id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash ?? undefined,
  role: r.role, designation: r.designation, team: r.team_id, shift: r.shift_id,
  joinDate: r.join_date, active: r.active, mustChangePassword: r.must_change_password,
  tokenVersion: r.token_version, createdAt: r.created_at, updatedAt: r.updated_at,
});

const USER_COLS = 'id,name,email,role,designation,team_id,shift_id,join_date,active,must_change_password,token_version,created_at,updated_at';
const USER_COLS_HASH = `${USER_COLS},password_hash`;

/* ------------------------------------------------------------------ users */

export async function userById(id: string, withHash = false): Promise<AppUser | null> {
  const row = await must<UserRow | null>(db().from('users').select(withHash ? USER_COLS_HASH : USER_COLS).eq('id', id).maybeSingle());
  return row ? toAppUser(row) : null;
}

export async function userByEmail(email: string, withHash = false): Promise<AppUser | null> {
  const row = await must<UserRow | null>(db().from('users').select(withHash ? USER_COLS_HASH : USER_COLS).eq('email', email).maybeSingle());
  return row ? toAppUser(row) : null;
}

export async function listUsers(opts: { ids?: string[] | null; teamId?: string; activeOnly?: boolean; roleNe?: string; roles?: string[] } = {}): Promise<AppUser[]> {
  let q = db().from('users').select(USER_COLS).order('name', { ascending: true });
  if (opts.ids) q = q.in('id', opts.ids);
  if (opts.teamId) q = q.eq('team_id', opts.teamId);
  if (opts.activeOnly) q = q.eq('active', true);
  if (opts.roleNe) q = q.neq('role', opts.roleNe);
  if (opts.roles) q = q.in('role', opts.roles);
  const rows = await must<UserRow[]>(q);
  return rows.map(toAppUser);
}

export async function insertUser(u: {
  name: string; email: string; passwordHash: string; role: Role; designation?: string | null;
  team?: string | null; shift?: string | null; joinDate: string; mustChangePassword?: boolean; active?: boolean;
}): Promise<AppUser> {
  const row = await must<UserRow>(db().from('users').insert({
    name: u.name, email: u.email, password_hash: u.passwordHash, role: u.role,
    designation: u.designation ?? null, team_id: u.team ?? null, shift_id: u.shift ?? null,
    join_date: u.joinDate, must_change_password: u.mustChangePassword ?? true, active: u.active ?? true,
  }).select(USER_COLS_HASH).single());
  return toAppUser(row);
}

const USER_PATCH: Record<string, string> = {
  name: 'name', email: 'email', passwordHash: 'password_hash', role: 'role', designation: 'designation',
  team: 'team_id', teamId: 'team_id', shift: 'shift_id', shiftId: 'shift_id',
  joinDate: 'join_date', active: 'active', mustChangePassword: 'must_change_password', tokenVersion: 'token_version',
};
export const snakePatch = (patch: Record<string, unknown>, map: Record<string, string>) =>
  Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined).map(([k, v]) => [map[k] ?? k, v]));

export async function updateUser(id: string, patch: Record<string, unknown>): Promise<AppUser | null> {
  const row = await must<UserRow | null>(db().from('users').update(snakePatch(patch, USER_PATCH)).eq('id', id).select(USER_COLS).maybeSingle());
  return row ? toAppUser(row) : null;
}

export async function emailsInUse(emails: string[]): Promise<string[]> {
  if (!emails.length) return [];
  const rows = await must<{ email: string }[]>(db().from('users').select('email').in('email', emails));
  return rows.map((r) => r.email);
}

export async function adminIds(): Promise<string[]> {
  const rows = await must<{ id: string }[]>(db().from('users').select('id').eq('role', 'admin').eq('active', true));
  return rows.map((r) => r.id);
}

/* ------------------------------------------------------------------ teams */

export async function teamById(id: string): Promise<TeamRow | null> {
  return must<TeamRow | null>(db().from('teams').select('*').eq('id', id).maybeSingle());
}
export async function teamByHead(userId: string): Promise<TeamRow | null> {
  return must<TeamRow | null>(db().from('teams').select('*').eq('head_id', userId).maybeSingle());
}
export async function allTeams(filter?: { ids?: string[] }): Promise<TeamRow[]> {
  let q = db().from('teams').select('*').order('name', { ascending: true });
  if (filter?.ids) q = q.in('id', filter.ids);
  return must<TeamRow[]>(q);
}
export async function insertTeam(t: { name: string; description?: string | null; color?: string }): Promise<TeamRow> {
  return must<TeamRow>(db().from('teams').insert({ name: t.name, description: t.description ?? '', color: t.color ?? '#7C3AED' }).select('*').single());
}
const TEAM_PATCH: Record<string, string> = { name: 'name', description: 'description', color: 'color', head: 'head_id', headId: 'head_id' };
export async function updateTeam(id: string, patch: Record<string, unknown>): Promise<TeamRow | null> {
  return must<TeamRow | null>(db().from('teams').update(snakePatch(patch, TEAM_PATCH)).eq('id', id).select('*').maybeSingle());
}
export async function clearHeadForUser(userId: string): Promise<void> {
  await must(db().from('teams').update({ head_id: null }).eq('head_id', userId));
}
export async function deleteTeam(id: string): Promise<void> {
  await must(db().from('teams').delete().eq('id', id));
}
export async function teamHasActiveMembers(id: string): Promise<boolean> {
  const rows = await must<{ id: string }[]>(db().from('users').select('id').eq('team_id', id).eq('active', true).limit(1));
  return rows.length > 0;
}

/* ------------------------------------------------------------------ shifts */

export async function allShifts(): Promise<ShiftRow[]> {
  return must<ShiftRow[]>(db().from('shifts').select('*').order('start_time', { ascending: true }));
}
export async function shiftById(id: string): Promise<ShiftRow | null> {
  return must<ShiftRow | null>(db().from('shifts').select('*').eq('id', id).maybeSingle());
}
export async function insertShift(s: { name: string; startTime: string; endTime: string; breakMinutes: number; graceMinutes: number; workingDays: number[] }): Promise<ShiftRow> {
  return must<ShiftRow>(db().from('shifts').insert({
    name: s.name, start_time: s.startTime, end_time: s.endTime, break_minutes: s.breakMinutes, grace_minutes: s.graceMinutes, working_days: s.workingDays,
  }).select('*').single());
}
const SHIFT_PATCH: Record<string, string> = { name: 'name', startTime: 'start_time', endTime: 'end_time', breakMinutes: 'break_minutes', graceMinutes: 'grace_minutes', workingDays: 'working_days' };
export async function updateShift(id: string, patch: Record<string, unknown>): Promise<ShiftRow | null> {
  return must<ShiftRow | null>(db().from('shifts').update(snakePatch(patch, SHIFT_PATCH)).eq('id', id).select('*').maybeSingle());
}
export async function deleteShift(id: string): Promise<void> {
  await must(db().from('shifts').delete().eq('id', id));
}
export async function unassignShiftFromUsers(shiftId: string): Promise<void> {
  await must(db().from('users').update({ shift_id: null }).eq('shift_id', shiftId));
}
export async function unassignTeamFromUsers(teamId: string): Promise<void> {
  await must(db().from('users').update({ team_id: null }).eq('team_id', teamId));
}

/* ------------------------------------------------------------------ attendance */

const ATT_PATCH: Record<string, string> = {
  checkIn: 'check_in', checkOut: 'check_out', workedMinutes: 'worked_minutes', lateMinutes: 'late_minutes',
  overtimeMinutes: 'overtime_minutes', status: 'status', source: 'source', markedBy: 'marked_by', corrections: 'corrections',
};
export async function attByUserDate(userId: string, date: string): Promise<AttendanceRow | null> {
  return must<AttendanceRow | null>(db().from('attendance').select('*').eq('user_id', userId).eq('date', date).maybeSingle());
}
export async function attOpenFor(userId: string, sinceISO: string): Promise<AttendanceRow | null> {
  const rows = await must<AttendanceRow[]>(db().from('attendance').select('*').eq('user_id', userId).is('check_out', null).gte('check_in', sinceISO).order('check_in', { ascending: false }).limit(1));
  return rows[0] ?? null;
}
export async function insertAttendance(r: {
  userId: string; date: string; checkIn?: string | Date | null; checkOut?: string | Date | null;
  workedMinutes?: number; lateMinutes?: number; overtimeMinutes?: number; status?: string; source?: string; markedBy?: string | null; corrections?: Correction[];
}): Promise<AttendanceRow> {
  return must<AttendanceRow>(db().from('attendance').insert({
    user_id: r.userId, date: r.date,
    check_in: r.checkIn instanceof Date ? r.checkIn.toISOString() : (r.checkIn ?? null),
    check_out: r.checkOut instanceof Date ? r.checkOut.toISOString() : (r.checkOut ?? null),
    worked_minutes: r.workedMinutes ?? 0, late_minutes: r.lateMinutes ?? 0, overtime_minutes: r.overtimeMinutes ?? 0,
    status: r.status ?? 'present', source: r.source ?? 'self', marked_by: r.markedBy ?? null, corrections: r.corrections ?? [],
  }).select('*').single());
}
export async function updateAttendance(id: string, patch: Record<string, unknown>): Promise<AttendanceRow | null> {
  const fixed = { ...patch };
  for (const k of ['checkIn', 'checkOut']) {
    const v = fixed[k];
    if (v instanceof Date) fixed[k] = v.toISOString();
  }
  return must<AttendanceRow | null>(db().from('attendance').update(snakePatch(fixed, ATT_PATCH)).eq('id', id).select('*').maybeSingle());
}
export async function attList(opts: { userIds?: string[] | null; userId?: string; from?: string; to?: string; date?: string; statusesNe?: string; limit?: number }): Promise<AttendanceRow[]> {
  let q = db().from('attendance').select('*').order('date', { ascending: false }).order('check_in', { ascending: false });
  if (opts.userIds) q = q.in('user_id', opts.userIds);
  if (opts.userId) q = q.eq('user_id', opts.userId);
  if (opts.from) q = q.gte('date', opts.from);
  if (opts.to) q = q.lte('date', opts.to);
  if (opts.date) q = q.eq('date', opts.date);
  if (opts.statusesNe) q = q.neq('status', opts.statusesNe);
  q = q.limit(opts.limit ?? 1000);
  return must<AttendanceRow[]>(q);
}
export async function attCountMissedCheckouts(userIds: string[], from: string, beforeDate: string): Promise<number> {
  if (!userIds.length) return 0;
  return mustCount(db().from('attendance').select('id', { count: 'exact', head: true }).in('user_id', userIds).is('check_out', null).not('check_in', 'is', null).gte('date', from).lt('date', beforeDate));
}

/* ------------------------------------------------------------------ leaves */

const LEAVE_PATCH: Record<string, string> = {
  status: 'status', decisionNote: 'decision_note', decidedBy: 'decided_by', decidedAt: 'decided_at',
  type: 'type', reason: 'reason', halfDay: 'half_day', days: 'days', from: 'from_date', to: 'to_date',
};
export async function leaveById(id: string): Promise<LeaveRow | null> {
  return must<LeaveRow | null>(db().from('leaves').select('*').eq('id', id).maybeSingle());
}
export async function leaveOverlap(userId: string, statuses: string[], from: string, to: string, fullDaysOnly = false): Promise<boolean> {
  let q = db().from('leaves').select('id').eq('user_id', userId).in('status', statuses).lte('from_date', to).gte('to_date', from);
  if (fullDaysOnly) q = q.eq('half_day', false);
  const rows = await must<{ id: string }[]>(q.limit(1));
  return rows.length > 0;
}
export async function insertLeave(l: { userId: string; type: string; from: string; to: string; halfDay: boolean; days: number; reason: string }): Promise<LeaveRow> {
  return must<LeaveRow>(db().from('leaves').insert({
    user_id: l.userId, type: l.type, from_date: l.from, to_date: l.to, half_day: l.halfDay, days: l.days, reason: l.reason,
  }).select('*').single());
}
export async function updateLeave(id: string, patch: Record<string, unknown>): Promise<LeaveRow | null> {
  const fixed = { ...patch };
  if (fixed.decidedAt instanceof Date) fixed.decidedAt = fixed.decidedAt.toISOString();
  return must<LeaveRow | null>(db().from('leaves').update(snakePatch(fixed, LEAVE_PATCH)).eq('id', id).select('*').maybeSingle());
}
/** Decide only if still pending — the status guard stops two requests deciding the same leave. */
export async function decideLeave(id: string, patch: Record<string, unknown>): Promise<LeaveRow | null> {
  const fixed = { ...patch };
  if (fixed.decidedAt instanceof Date) fixed.decidedAt = fixed.decidedAt.toISOString();
  return must<LeaveRow | null>(db().from('leaves').update(snakePatch(fixed, LEAVE_PATCH)).eq('id', id).eq('status', 'pending').select('*').maybeSingle());
}
export async function leaveList(opts: { userIds?: string[] | null; userId?: string; statuses?: string[]; types?: string[]; from?: string; to?: string; fromLte?: string; toGte?: string; limit?: number }): Promise<LeaveRow[]> {
  let q = db().from('leaves').select('*').order('created_at', { ascending: false });
  if (opts.userIds) q = q.in('user_id', opts.userIds);
  if (opts.userId) q = q.eq('user_id', opts.userId);
  if (opts.statuses) q = q.in('status', opts.statuses);
  if (opts.types) q = q.in('type', opts.types);
  if (opts.toGte) q = q.gte('to_date', opts.toGte);
  if (opts.fromLte) q = q.lte('from_date', opts.fromLte);
  if (opts.from) q = q.gte('from_date', opts.from);
  if (opts.to) q = q.lte('to_date', opts.to);
  q = q.limit(opts.limit ?? 500);
  return must<LeaveRow[]>(q);
}
export async function leaveCount(userId: string, status: string): Promise<number> {
  return mustCount(db().from('leaves').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('status', status));
}

/* ------------------------------------------------------------------ work entries */

export async function workByUserDate(userId: string, date: string): Promise<WorkRow | null> {
  return must<WorkRow | null>(db().from('work_entries').select('*').eq('user_id', userId).eq('date', date).maybeSingle());
}
export async function insertWork(w: { userId: string; date: string; assignment?: string; assignedBy?: string | null; status?: string; comments?: WorkComment[] }): Promise<WorkRow> {
  return must<WorkRow>(db().from('work_entries').insert({
    user_id: w.userId, date: w.date, assignment: w.assignment ?? '', assigned_by: w.assignedBy ?? null, status: w.status ?? 'not_started', comments: w.comments ?? [],
  }).select('*').single());
}
export async function updateWork(id: string, patch: Record<string, unknown>): Promise<WorkRow | null> {
  const map = { assignment: 'assignment', assignedBy: 'assigned_by', status: 'status', comments: 'comments' };
  return must<WorkRow | null>(db().from('work_entries').update(snakePatch(patch, map)).eq('id', id).select('*').maybeSingle());
}
export async function workList(opts: { userIds?: string[] | null; from?: string; to?: string; date?: string; assignedOnly?: boolean }): Promise<WorkRow[]> {
  let q = db().from('work_entries').select('*');
  if (opts.userIds) q = q.in('user_id', opts.userIds);
  if (opts.from) q = q.gte('date', opts.from);
  if (opts.to) q = q.lte('date', opts.to);
  if (opts.date) q = q.eq('date', opts.date);
  if (opts.assignedOnly) q = q.neq('assignment', '');
  return must<WorkRow[]>(q);
}

/* ------------------------------------------------------------------ notifications & instructions */

export type NoteInput = { type: string; title: string; message: string; link?: string };
export async function insertNotifications(userIds: string[], note: NoteInput): Promise<void> {
  const unique = [...new Set(userIds.map(String))];
  if (!unique.length) return;
  await must(db().from('notifications').insert(unique.map((user_id) => ({ user_id, ...note, link: note.link ?? null }))));
}
export async function notificationsForUser(userId: string): Promise<NotificationRow[]> {
  return must<NotificationRow[]>(db().from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(100));
}
export async function notificationCounts(userId: string): Promise<{ unread: number; unseen: number }> {
  const [unread, unseen] = await Promise.all([
    mustCount(db().from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('read', false)),
    mustCount(db().from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('seen', false).eq('read', false)),
  ]);
  return { unread, unseen };
}
export async function notificationsUpdate(userId: string, filter: { seenFalse?: boolean; readFalseOrSeenFalse?: boolean }, patch: Record<string, unknown>): Promise<void> {
  let q = db().from('notifications').update(patch).eq('user_id', userId);
  if (filter.seenFalse) q = q.eq('seen', false);
  if (filter.readFalseOrSeenFalse) q = q.or('read.eq.false,seen.eq.false');
  await must(q);
}
export async function notificationMarkOne(id: string, userId: string): Promise<void> {
  await must(db().from('notifications').update({ read: true, seen: true }).eq('id', id).eq('user_id', userId));
}
export async function insertInstruction(ins: { fromId: string; recipients: string[]; audience: string; title: string; message: string }): Promise<InstructionRow> {
  return must<InstructionRow>(db().from('instructions').insert({
    from_id: ins.fromId, recipients: ins.recipients, audience: ins.audience, title: ins.title, message: ins.message,
  }).select('*').single());
}
export async function instructionsForUser(userId: string): Promise<InstructionRow[]> {
  return must<InstructionRow[]>(db().from('instructions').select('*')
    .or(`from_id.eq.${userId},recipients.cs.{${userId}}`)
    .order('created_at', { ascending: false }).limit(100));
}

/* ------------------------------------------------------------------ notices */

export async function allNotices(): Promise<NoticeRow[]> {
  return must<NoticeRow[]>(db().from('notices').select('*').order('created_at', { ascending: false }).limit(50));
}
export async function noticesForRecipient(userId: string): Promise<NoticeRow[]> {
  return must<NoticeRow[]>(db().from('notices').select('*').contains('recipients', [userId]).order('created_at', { ascending: false }).limit(50));
}
export async function insertNotice(n: { createdBy: string; title: string; message: string; priority: string; expiresAt?: string | null; recipients: string[] }): Promise<NoticeRow> {
  return must<NoticeRow>(db().from('notices').insert({
    created_by: n.createdBy, title: n.title, message: n.message, priority: n.priority, expires_at: n.expiresAt ?? null, recipients: n.recipients,
  }).select('*').single());
}
export async function ackNotice(id: string, userId: string): Promise<boolean> {
  const row = await must<NoticeRow | null>(db().from('notices').select('*').eq('id', id).contains('recipients', [userId]).maybeSingle());
  if (!row) return false;
  if (!row.acknowledged_by.includes(userId)) {
    await must(db().from('notices').update({ acknowledged_by: [...row.acknowledged_by, userId] }).eq('id', id));
  }
  return true;
}
export async function deleteNotice(id: string): Promise<void> {
  await must(db().from('notices').delete().eq('id', id));
}

/* ------------------------------------------------------------------ security audit */

export type SecurityEvent = 'login_success' | 'login_failed' | 'logout' | 'password_changed' | 'password_reset';
/** Fire-and-forget audit write: never blocks or fails the action being audited. */
export function logSecurity(event: SecurityEvent, info: { userId?: string | null; email?: string | null; ip?: string | null }): void {
  if (!supabaseConfigured) return;
  void (async () => {
    const { error } = await db().from('security_events').insert({ event, user_id: info.userId ?? null, email: info.email ?? null, ip: info.ip ?? null });
    if (error) console.error('security_events insert failed:', error.message);
  })().catch((e: Error) => console.error('security_events insert failed:', e.message));
}
