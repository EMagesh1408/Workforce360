import mongoose from 'mongoose';
import { mongoConfigured, mongodbUri } from './config.js';
import { HttpError } from './utils/http.js';
import type { AppUser, Role } from './types.js';
import {
  Attendance, Instruction, Leave, Notice, Notification, SecurityEvent, Shift, Team, User, WorkEntry,
} from './models.js';

/**
 * MongoDB (Mongoose) data layer.
 *
 * One pooled connection is reused for the life of the process. Every read is
 * a lean query with field projection where the caller does not need every
 * field, and list queries keep the same limits they had before. The exported
 * functions and the snake_case row shapes are unchanged, so no route, DTO or
 * frontend code had to move.
 */

/* ------------------------------------------------------------------ connection */

let connectPromise: Promise<typeof mongoose> | null = null;

/** Connect once (pooled); later calls reuse the live connection. */
export function connectDB(): Promise<typeof mongoose> {
  if (!mongoConfigured) {
    return Promise.reject(new HttpError(503, 'Database is not configured. Set MONGODB_URI in backend/.env (see README → MongoDB setup).'));
  }
  if (mongoose.connection.readyState === 1) return Promise.resolve(mongoose);
  connectPromise ??= mongoose
    // family: 4 — force IPv4. On some hosts IPv6 lookups for Atlas SRV hosts
    // time out first and add seconds to the first query after a cold start.
    .connect(mongodbUri, { maxPoolSize: 10, minPoolSize: 0, serverSelectionTimeoutMS: 5000, family: 4 })
    .then((m) => {
      console.log('Workforce360 connected to MongoDB.');
      return m;
    })
    .catch((err) => {
      connectPromise = null; // allow a later retry once the cluster is reachable
      throw err;
    });
  return connectPromise;
}

export async function disconnectDB(): Promise<void> {
  connectPromise = null;
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}

/** Await the shared connection; throws the same 503 the app used when unconfigured. */
async function ready(): Promise<void> {
  if (!mongoConfigured) {
    throw new HttpError(503, 'Database is not configured. Set MONGODB_URI in backend/.env (see README → MongoDB setup).');
  }
  if (mongoose.connection.readyState !== 1) await connectDB();
}

/** Run a Mongoose operation, turning failures into the same HTTP errors as before. */
async function run<T>(op: () => Promise<T>): Promise<T> {
  try {
    await ready();
    return await op();
  } catch (err) {
    if (err instanceof HttpError) throw err;
    const e = err as { code?: number; message?: string };
    if (e.code === 11000) throw new HttpError(409, 'That already exists');
    console.error('Database query failed:', e.message ?? err);
    throw new HttpError(500, 'Database error. Please try again.');
  }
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

const DATE_FIELDS = ['created_at', 'updated_at', 'check_in', 'check_out', 'decided_at'];

/** Lean document → the plain row shape the rest of the app has always consumed. */
function toRow<T>(doc: any): T {
  if (!doc) return doc as T;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const { _id, __v, ...rest } = obj;
  for (const f of DATE_FIELDS) {
    if (rest[f] instanceof Date) rest[f] = rest[f].toISOString();
  }
  return { ...rest, id: _id } as T;
}

const toRows = <T>(docs: any[]): T[] => docs.map((d) => toRow<T>(d));

export const toAppUser = (r: UserRow): AppUser => ({
  id: r.id, _id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash ?? undefined,
  role: r.role, designation: r.designation, team: r.team_id, shift: r.shift_id,
  joinDate: r.join_date, active: r.active, mustChangePassword: r.must_change_password,
  tokenVersion: r.token_version, createdAt: r.created_at, updatedAt: r.updated_at,
});

/** Fields returned without the password hash (hash included only when asked). */
const USER_PROJ = '-password_hash';

export const snakePatch = (patch: Record<string, unknown>, map: Record<string, string>) =>
  Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined).map(([k, v]) => [map[k] ?? k, v]));

/** findOneAndUpdate that returns the new lean row, or null when nothing matched. */
async function updateReturning<T>(model: any, filter: Record<string, unknown>, patch: Record<string, unknown>): Promise<T | null> {
  return run(async () => {
    if (!Object.keys(patch).length) {
      const doc = await model.findOne(filter).lean();
      return doc ? toRow<T>(doc) : null;
    }
    const doc = await model
      .findOneAndUpdate(filter, { $set: patch }, { returnDocument: 'after', runValidators: true })
      .lean();
    return doc ? toRow<T>(doc) : null;
  });
}

/* ------------------------------------------------------------------ users */

export async function userById(id: string, withHash = false): Promise<AppUser | null> {
  const row = await run(async () => {
    let q = User.findById(id);
    if (!withHash) q = q.select(USER_PROJ);
    return toRow<UserRow | null>(await q.lean());
  });
  return row ? toAppUser(row) : null;
}

export async function userByEmail(email: string, withHash = false): Promise<AppUser | null> {
  const row = await run(async () => {
    let q = User.findOne({ email });
    if (!withHash) q = q.select(USER_PROJ);
    return toRow<UserRow | null>(await q.lean());
  });
  return row ? toAppUser(row) : null;
}

export async function listUsers(opts: { ids?: string[] | null; teamId?: string; activeOnly?: boolean; roleNe?: string; roles?: string[] } = {}): Promise<AppUser[]> {
  const filter: Record<string, unknown> = {};
  if (opts.ids) filter._id = { $in: opts.ids };
  if (opts.teamId) filter.team_id = opts.teamId;
  if (opts.activeOnly) filter.active = true;
  if (opts.roleNe) filter.role = { $ne: opts.roleNe };
  if (opts.roles) filter.role = { $in: opts.roles };
  const rows = await run(async () => toRows<UserRow>(await User.find(filter).select(USER_PROJ).sort({ name: 1 }).lean()));
  return rows.map(toAppUser);
}

export type NewUserInput = {
  name: string; email: string; passwordHash: string; role: Role; designation?: string | null;
  team?: string | null; shift?: string | null; joinDate: string; mustChangePassword?: boolean; active?: boolean;
};

const newUserDoc = (u: NewUserInput) => ({
  name: u.name, email: u.email, password_hash: u.passwordHash, role: u.role,
  designation: u.designation ?? null, team_id: u.team ?? null, shift_id: u.shift ?? null,
  join_date: u.joinDate, must_change_password: u.mustChangePassword ?? true, active: u.active ?? true,
});

export async function insertUser(u: NewUserInput): Promise<AppUser> {
  const row = await run(async () => toRow<UserRow>(await User.create(newUserDoc(u))));
  return toAppUser(row);
}

/** Insert a batch of users in one round trip, preserving input order. */
export async function insertUsers(users: NewUserInput[]): Promise<AppUser[]> {
  if (!users.length) return [];
  const rows = await run(async () => toRows<UserRow>(await User.insertMany(users.map(newUserDoc), { ordered: true })));
  return rows.map(toAppUser);
}

const USER_PATCH: Record<string, string> = {
  name: 'name', email: 'email', passwordHash: 'password_hash', role: 'role', designation: 'designation',
  team: 'team_id', teamId: 'team_id', shift: 'shift_id', shiftId: 'shift_id',
  joinDate: 'join_date', active: 'active', mustChangePassword: 'must_change_password', tokenVersion: 'token_version',
};

export async function updateUser(id: string, patch: Record<string, unknown>): Promise<AppUser | null> {
  const row = await updateReturning<UserRow>(User, { _id: id }, snakePatch(patch, USER_PATCH));
  return row ? toAppUser(row) : null;
}

/**
 * Atomically increment token_version ($inc) and return the fresh user.
 * Read-modify-write increments can lose a race: a password reset and a
 * password change happening together would both write the same `v + 1`,
 * leaving the just-changed session valid when the reset meant to kill it.
 */
export async function bumpTokenVersion(id: string): Promise<AppUser | null> {
  const row = await run(async () => toRow<UserRow | null>(
    await User.findOneAndUpdate({ _id: id }, { $inc: { token_version: 1 } }, { returnDocument: 'after' }).lean(),
  ));
  return row ? toAppUser(row) : null;
}

/**
 * Update a user and increment token_version in one atomic write. Password
 * changes/resets use this so the new hash and the invalidation of old sessions
 * commit together: no window where the new password works with an old token
 * version, and no window where old sessions survive after the password changed.
 */
export async function updateUserAndBumpToken(id: string, patch: Record<string, unknown>): Promise<AppUser | null> {
  const set = snakePatch(patch, USER_PATCH);
  const row = await run(async () => toRow<UserRow | null>(
    await User.findOneAndUpdate(
      { _id: id },
      { ...(Object.keys(set).length ? { $set: set } : {}), $inc: { token_version: 1 } },
      { returnDocument: 'after', runValidators: true },
    ).lean(),
  ));
  return row ? toAppUser(row) : null;
}

/**
 * Replace a still-current password hash with a fresh one (used to upgrade a
 * legacy bcrypt hash to scrypt after a successful sign-in). The previous-hash
 * guard means a concurrent password change is never overwritten.
 */
export async function upgradePasswordHash(id: string, previousHash: string, passwordHash: string): Promise<void> {
  await run(() => User.updateOne({ _id: id, password_hash: previousHash }, { $set: { password_hash: passwordHash } }));
}

export async function emailsInUse(emails: string[]): Promise<string[]> {
  if (!emails.length) return [];
  return run(async () => User.distinct('email', { email: { $in: emails } }));
}

export async function adminIds(): Promise<string[]> {
  return run(async () => (await User.find({ role: 'admin', active: true }).select('_id').lean()).map((r: any) => r._id));
}

/* ------------------------------------------------------------------ teams */

export async function teamById(id: string): Promise<TeamRow | null> {
  return run(async () => toRow<TeamRow | null>(await Team.findById(id).lean()));
}
export async function teamByHead(userId: string): Promise<TeamRow | null> {
  return run(async () => toRow<TeamRow | null>(await Team.findOne({ head_id: userId }).lean()));
}
export async function allTeams(filter?: { ids?: string[] }): Promise<TeamRow[]> {
  const f: Record<string, unknown> = {};
  if (filter?.ids) f._id = { $in: filter.ids };
  return run(async () => toRows<TeamRow>(await Team.find(f).sort({ name: 1 }).lean()));
}
export async function insertTeam(t: { name: string; description?: string | null; color?: string }): Promise<TeamRow> {
  return run(async () => toRow<TeamRow>(await Team.create({ name: t.name, description: t.description ?? '', color: t.color ?? '#7C3AED' })));
}
const TEAM_PATCH: Record<string, string> = { name: 'name', description: 'description', color: 'color', head: 'head_id', headId: 'head_id' };
export async function updateTeam(id: string, patch: Record<string, unknown>): Promise<TeamRow | null> {
  return updateReturning<TeamRow>(Team, { _id: id }, snakePatch(patch, TEAM_PATCH));
}
export async function clearHeadForUser(userId: string): Promise<void> {
  await run(() => Team.updateMany({ head_id: userId }, { $set: { head_id: null } }));
}
/** Clear any team whose head is one of these users, in one query. */
export async function clearHeadForUsers(userIds: string[]): Promise<void> {
  if (!userIds.length) return;
  await run(() => Team.updateMany({ head_id: { $in: userIds } }, { $set: { head_id: null } }));
}
export async function deleteTeam(id: string): Promise<void> {
  await run(() => Team.deleteOne({ _id: id }));
}
export async function teamHasActiveMembers(id: string): Promise<boolean> {
  return run(async () => Boolean(await User.exists({ team_id: id, active: true })));
}

/* ------------------------------------------------------------------ shifts */

export async function allShifts(): Promise<ShiftRow[]> {
  return run(async () => toRows<ShiftRow>(await Shift.find({}).sort({ start_time: 1 }).lean()));
}
export async function shiftById(id: string): Promise<ShiftRow | null> {
  return run(async () => toRow<ShiftRow | null>(await Shift.findById(id).lean()));
}
export async function insertShift(s: { name: string; startTime: string; endTime: string; breakMinutes: number; graceMinutes: number; workingDays: number[] }): Promise<ShiftRow> {
  return run(async () => toRow<ShiftRow>(await Shift.create({
    name: s.name, start_time: s.startTime, end_time: s.endTime, break_minutes: s.breakMinutes, grace_minutes: s.graceMinutes, working_days: s.workingDays,
  })));
}
const SHIFT_PATCH: Record<string, string> = { name: 'name', startTime: 'start_time', endTime: 'end_time', breakMinutes: 'break_minutes', graceMinutes: 'grace_minutes', workingDays: 'working_days' };
export async function updateShift(id: string, patch: Record<string, unknown>): Promise<ShiftRow | null> {
  return updateReturning<ShiftRow>(Shift, { _id: id }, snakePatch(patch, SHIFT_PATCH));
}
export async function deleteShift(id: string): Promise<void> {
  await run(() => Shift.deleteOne({ _id: id }));
}
export async function unassignShiftFromUsers(shiftId: string): Promise<void> {
  await run(() => User.updateMany({ shift_id: shiftId }, { $set: { shift_id: null } }));
}
export async function unassignTeamFromUsers(teamId: string): Promise<void> {
  await run(() => User.updateMany({ team_id: teamId }, { $set: { team_id: null } }));
}

/* ------------------------------------------------------------------ attendance */

const ATT_PATCH: Record<string, string> = {
  checkIn: 'check_in', checkOut: 'check_out', workedMinutes: 'worked_minutes', lateMinutes: 'late_minutes',
  overtimeMinutes: 'overtime_minutes', status: 'status', source: 'source', markedBy: 'marked_by', corrections: 'corrections',
};
export async function attByUserDate(userId: string, date: string): Promise<AttendanceRow | null> {
  return run(async () => toRow<AttendanceRow | null>(await Attendance.findOne({ user_id: userId, date }).lean()));
}
export async function attOpenFor(userId: string, sinceISO: string): Promise<AttendanceRow | null> {
  return run(async () => {
    const rows = await Attendance
      .find({ user_id: userId, check_out: null, check_in: { $gte: new Date(sinceISO) } })
      .sort({ check_in: -1 }).limit(1).lean();
    return rows[0] ? toRow<AttendanceRow>(rows[0]) : null;
  });
}
export async function insertAttendance(r: {
  userId: string; date: string; checkIn?: string | Date | null; checkOut?: string | Date | null;
  workedMinutes?: number; lateMinutes?: number; overtimeMinutes?: number; status?: string; source?: string; markedBy?: string | null; corrections?: Correction[];
}): Promise<AttendanceRow> {
  return run(async () => toRow<AttendanceRow>(await Attendance.create({
    user_id: r.userId, date: r.date,
    check_in: r.checkIn ?? null,
    check_out: r.checkOut ?? null,
    worked_minutes: r.workedMinutes ?? 0, late_minutes: r.lateMinutes ?? 0, overtime_minutes: r.overtimeMinutes ?? 0,
    status: r.status ?? 'present', source: r.source ?? 'self', marked_by: r.markedBy ?? null, corrections: r.corrections ?? [],
  })));
}
export async function updateAttendance(id: string, patch: Record<string, unknown>): Promise<AttendanceRow | null> {
  return updateReturning<AttendanceRow>(Attendance, { _id: id }, snakePatch(patch, ATT_PATCH));
}

/** Check-out only if the record is still open — a double tap cannot overwrite the first check-out. */
export async function closeOpenAttendance(id: string, patch: Record<string, unknown>): Promise<AttendanceRow | null> {
  return updateReturning<AttendanceRow>(Attendance, { _id: id, check_out: null }, snakePatch(patch, ATT_PATCH));
}

/** Apply a patch and append one correction atomically ($push), so concurrent corrections never drop entries. */
export async function updateAttendanceWithCorrection(id: string, patch: Record<string, unknown>, correction: Correction): Promise<AttendanceRow | null> {
  const { corrections: _drop, ...rest } = patch;
  const set = snakePatch(rest, ATT_PATCH);
  return run(async () => {
    const doc = await Attendance
      .findOneAndUpdate({ _id: id }, { $set: set, $push: { corrections: correction } }, { returnDocument: 'after', runValidators: true })
      .lean();
    return doc ? toRow<AttendanceRow>(doc) : null;
  });
}
export async function attList(opts: { userIds?: string[] | null; userId?: string; from?: string; to?: string; date?: string; statusesNe?: string; limit?: number }): Promise<AttendanceRow[]> {
  const filter: Record<string, unknown> = {};
  if (opts.userIds) filter.user_id = { $in: opts.userIds };
  if (opts.userId) filter.user_id = opts.userId;
  if (opts.from) filter.date = { ...(filter.date as object), $gte: opts.from };
  if (opts.to) filter.date = { ...(filter.date as object), $lte: opts.to };
  if (opts.date) filter.date = opts.date;
  if (opts.statusesNe) filter.status = { $ne: opts.statusesNe };
  return run(async () => toRows<AttendanceRow>(
    await Attendance.find(filter).sort({ date: -1, check_in: -1 }).limit(opts.limit ?? 1000).lean(),
  ));
}
export async function attCountMissedCheckouts(userIds: string[], from: string, beforeDate: string): Promise<number> {
  if (!userIds.length) return 0;
  return run(() => Attendance.countDocuments({
    user_id: { $in: userIds }, check_out: null, check_in: { $ne: null }, date: { $gte: from, $lt: beforeDate },
  }));
}

/* ------------------------------------------------------------------ leaves */

const LEAVE_PATCH: Record<string, string> = {
  status: 'status', decisionNote: 'decision_note', decidedBy: 'decided_by', decidedAt: 'decided_at',
  type: 'type', reason: 'reason', halfDay: 'half_day', days: 'days', from: 'from_date', to: 'to_date',
};
export async function leaveById(id: string): Promise<LeaveRow | null> {
  return run(async () => toRow<LeaveRow | null>(await Leave.findById(id).lean()));
}
export async function leaveOverlap(userId: string, statuses: string[], from: string, to: string, fullDaysOnly = false): Promise<boolean> {
  return run(async () => Boolean(await Leave.exists({
    user_id: userId, status: { $in: statuses }, from_date: { $lte: to }, to_date: { $gte: from },
    ...(fullDaysOnly ? { half_day: false } : {}),
  })));
}
export async function insertLeave(l: { userId: string; type: string; from: string; to: string; halfDay: boolean; days: number; reason: string }): Promise<LeaveRow> {
  return run(async () => toRow<LeaveRow>(await Leave.create({
    user_id: l.userId, type: l.type, from_date: l.from, to_date: l.to, half_day: l.halfDay, days: l.days, reason: l.reason,
  })));
}
export async function updateLeave(id: string, patch: Record<string, unknown>): Promise<LeaveRow | null> {
  return updateReturning<LeaveRow>(Leave, { _id: id }, snakePatch(patch, LEAVE_PATCH));
}
/** Decide only if still pending — the status guard stops two requests deciding the same leave. */
export async function decideLeave(id: string, patch: Record<string, unknown>): Promise<LeaveRow | null> {
  return updateReturning<LeaveRow>(Leave, { _id: id, status: 'pending' }, snakePatch(patch, LEAVE_PATCH));
}

/** Cancel only from pending/approved — a racing decision in between can never be overwritten back to cancelled. */
export async function cancelLeave(id: string): Promise<LeaveRow | null> {
  return updateReturning<LeaveRow>(Leave, { _id: id, status: { $in: ['pending', 'approved'] } }, { status: 'cancelled' });
}
export async function leaveList(opts: { userIds?: string[] | null; userId?: string; statuses?: string[]; types?: string[]; from?: string; to?: string; fromLte?: string; toGte?: string; limit?: number }): Promise<LeaveRow[]> {
  const filter: Record<string, unknown> = {};
  if (opts.userIds) filter.user_id = { $in: opts.userIds };
  if (opts.userId) filter.user_id = opts.userId;
  if (opts.statuses) filter.status = { $in: opts.statuses };
  if (opts.types) filter.type = { $in: opts.types };
  if (opts.toGte) filter.to_date = { $gte: opts.toGte };
  if (opts.fromLte) filter.from_date = { $lte: opts.fromLte };
  if (opts.from) filter.from_date = { ...(filter.from_date as object), $gte: opts.from };
  if (opts.to) filter.to_date = { ...(filter.to_date as object), $lte: opts.to };
  return run(async () => toRows<LeaveRow>(await Leave.find(filter).sort({ created_at: -1 }).limit(opts.limit ?? 500).lean()));
}
export async function leaveCount(userId: string, status: string): Promise<number> {
  return run(() => Leave.countDocuments({ user_id: userId, status }));
}

/* ------------------------------------------------------------------ work entries */

export async function workByUserDate(userId: string, date: string): Promise<WorkRow | null> {
  return run(async () => toRow<WorkRow | null>(await WorkEntry.findOne({ user_id: userId, date }).lean()));
}
export async function insertWork(w: { userId: string; date: string; assignment?: string; assignedBy?: string | null; status?: string; comments?: WorkComment[] }): Promise<WorkRow> {
  return run(async () => toRow<WorkRow>(await WorkEntry.create({
    user_id: w.userId, date: w.date, assignment: w.assignment ?? '', assigned_by: w.assignedBy ?? null, status: w.status ?? 'not_started', comments: w.comments ?? [],
  })));
}
export async function updateWork(id: string, patch: Record<string, unknown>): Promise<WorkRow | null> {
  const map = { assignment: 'assignment', assignedBy: 'assigned_by', status: 'status', comments: 'comments' };
  return updateReturning<WorkRow>(WorkEntry, { _id: id }, snakePatch(patch, map));
}

/** Append a comment atomically ($push) — concurrent comments can no longer overwrite each other. */
export async function appendWorkComment(id: string, comment: WorkComment): Promise<WorkRow | null> {
  return run(async () => {
    const doc = await WorkEntry
      .findOneAndUpdate({ _id: id }, { $push: { comments: comment } }, { returnDocument: 'after', runValidators: true })
      .lean();
    return doc ? toRow<WorkRow>(doc) : null;
  });
}
export async function workList(opts: { userIds?: string[] | null; from?: string; to?: string; date?: string; assignedOnly?: boolean }): Promise<WorkRow[]> {
  const filter: Record<string, unknown> = {};
  if (opts.userIds) filter.user_id = { $in: opts.userIds };
  if (opts.from) filter.date = { ...(filter.date as object), $gte: opts.from };
  if (opts.to) filter.date = { ...(filter.date as object), $lte: opts.to };
  if (opts.date) filter.date = opts.date;
  if (opts.assignedOnly) filter.assignment = { $ne: '' };
  return run(async () => toRows<WorkRow>(await WorkEntry.find(filter).lean()));
}

/* ------------------------------------------------------------------ notifications & instructions */

export type NoteInput = { type: string; title: string; message: string; link?: string };
export async function insertNotifications(userIds: string[], note: NoteInput): Promise<void> {
  const unique = [...new Set(userIds.map(String))];
  if (!unique.length) return;
  await run(() => Notification.insertMany(unique.map((user_id) => ({ user_id, ...note, link: note.link ?? null }))));
}
export async function notificationsForUser(userId: string): Promise<NotificationRow[]> {
  return run(async () => toRows<NotificationRow>(
    await Notification.find({ user_id: userId }).sort({ created_at: -1 }).limit(100).lean(),
  ));
}
export async function notificationCounts(userId: string): Promise<{ unread: number; unseen: number }> {
  // One aggregation pass instead of two count queries: this runs every 20s
  // per open tab, so it is the hottest read in the app.
  return run(async () => {
    const [row] = await Notification.aggregate([
      { $match: { user_id: userId, read: false } },
      { $group: { _id: null, unread: { $sum: 1 }, unseen: { $sum: { $cond: ['$seen', 0, 1] } } } },
    ]);
    return { unread: row?.unread ?? 0, unseen: row?.unseen ?? 0 };
  });
}
export async function notificationsUpdate(userId: string, filter: { seenFalse?: boolean; readFalseOrSeenFalse?: boolean }, patch: Record<string, unknown>): Promise<void> {
  const f: Record<string, unknown> = { user_id: userId };
  if (filter.seenFalse) f.seen = false;
  if (filter.readFalseOrSeenFalse) f.$or = [{ read: false }, { seen: false }];
  await run(() => Notification.updateMany(f, { $set: patch }));
}
export async function notificationMarkOne(id: string, userId: string): Promise<void> {
  await run(() => Notification.updateOne({ _id: id, user_id: userId }, { $set: { read: true, seen: true } }));
}
export async function insertInstruction(ins: { fromId: string; recipients: string[]; audience: string; title: string; message: string }): Promise<InstructionRow> {
  return run(async () => toRow<InstructionRow>(await Instruction.create({
    from_id: ins.fromId, recipients: ins.recipients, audience: ins.audience, title: ins.title, message: ins.message,
  })));
}
export async function instructionsForUser(userId: string): Promise<InstructionRow[]> {
  return run(async () => toRows<InstructionRow>(await Instruction
    .find({ $or: [{ from_id: userId }, { recipients: userId }] })
    .sort({ created_at: -1 }).limit(100).lean()));
}

/* ------------------------------------------------------------------ notices */

export async function allNotices(): Promise<NoticeRow[]> {
  return run(async () => toRows<NoticeRow>(await Notice.find({}).sort({ created_at: -1 }).limit(50).lean()));
}
export async function noticesForRecipient(userId: string): Promise<NoticeRow[]> {
  return run(async () => toRows<NoticeRow>(await Notice.find({ recipients: userId }).sort({ created_at: -1 }).limit(50).lean()));
}
export async function insertNotice(n: { createdBy: string; title: string; message: string; priority: string; expiresAt?: string | null; recipients: string[] }): Promise<NoticeRow> {
  return run(async () => toRow<NoticeRow>(await Notice.create({
    created_by: n.createdBy, title: n.title, message: n.message, priority: n.priority, expires_at: n.expiresAt ?? null, recipients: n.recipients,
  })));
}
export async function ackNotice(id: string, userId: string): Promise<boolean> {
  return run(async () => {
    const row = await Notice.findOne({ _id: id, recipients: userId }).select('acknowledged_by').lean();
    if (!row) return false;
    if (!row.acknowledged_by.includes(userId)) {
      await Notice.updateOne({ _id: id }, { $addToSet: { acknowledged_by: userId } });
    }
    return true;
  });
}
export async function deleteNotice(id: string): Promise<void> {
  await run(() => Notice.deleteOne({ _id: id }));
}

/* ------------------------------------------------------------------ security audit */

export type SecurityEvent = 'login_success' | 'login_failed' | 'logout' | 'password_changed' | 'password_reset';
/** Fire-and-forget audit write: never blocks or fails the action being audited. */
export function logSecurity(event: SecurityEvent, info: { userId?: string | null; email?: string | null; ip?: string | null }): void {
  if (!mongoConfigured) return;
  void ready()
    .then(() => SecurityEvent.create({ event, user_id: info.userId ?? null, email: info.email ?? null, ip: info.ip ?? null }))
    .catch((e: Error) => console.error('security_events insert failed:', e.message));
}
