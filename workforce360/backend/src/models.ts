import { Schema, model } from 'mongoose';
import { randomUUID } from 'node:crypto';

/**
 * Mongoose models mirroring the former Postgres schema field-for-field
 * (same snake_case names, types, required flags, defaults and enums).
 *
 * `_id` is a String holding the original UUID. That keeps every existing id,
 * every reference (team_id, user_id, …) and every issued JWT subject valid
 * after the migration — the API contract (`_id` in responses) is unchanged,
 * and `utils/http.ts` can keep validating ids as UUIDs.
 */

const idField = { type: String, default: () => randomUUID() } as const;
const timestamps = { createdAt: 'created_at', updatedAt: 'updated_at' } as const;

/* ------------------------------------------------------------------ teams */

const teamSchema = new Schema(
  {
    _id: idField,
    name: { type: String, required: true, unique: true },
    // May be '': Postgres NOT NULL allowed empty text, but Mongoose's String
    // `required` rejects ''. Default-only keeps the old behaviour.
    description: { type: String, default: '' },
    color: { type: String, required: true, default: '#7C3AED' },
    head_id: { type: String, ref: 'User', default: null },
  },
  { timestamps, versionKey: false },
);
teamSchema.index({ head_id: 1 });

/* ----------------------------------------------------------------- shifts */

const shiftSchema = new Schema(
  {
    _id: idField,
    name: { type: String, required: true, unique: true },
    start_time: { type: String, required: true },
    end_time: { type: String, required: true },
    break_minutes: { type: Number, required: true, default: 60 },
    grace_minutes: { type: Number, required: true, default: 10 },
    working_days: { type: [Number], required: true, default: [1, 2, 3, 4, 5] },
  },
  { timestamps, versionKey: false },
);
shiftSchema.index({ start_time: 1 });

/* ------------------------------------------------------------------ users */

const userSchema = new Schema(
  {
    _id: idField,
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password_hash: { type: String, required: true },
    role: { type: String, required: true, enum: ['admin', 'team_head', 'employee'], default: 'employee' },
    designation: { type: String, default: null },
    team_id: { type: String, ref: 'Team', default: null },
    shift_id: { type: String, ref: 'Shift', default: null },
    join_date: { type: String, required: true },
    active: { type: Boolean, required: true, default: true },
    must_change_password: { type: Boolean, required: true, default: true },
    token_version: { type: Number, required: true, default: 0 },
  },
  { timestamps, versionKey: false },
);
userSchema.index({ team_id: 1 });
userSchema.index({ shift_id: 1 });
userSchema.index({ role: 1, active: 1 });
userSchema.index({ active: 1, name: 1 });

/* ------------------------------------------------------------- attendance */

const attendanceSchema = new Schema(
  {
    _id: idField,
    user_id: { type: String, required: true, ref: 'User' },
    date: { type: String, required: true },
    check_in: { type: Date, default: null },
    check_out: { type: Date, default: null },
    worked_minutes: { type: Number, required: true, default: 0 },
    late_minutes: { type: Number, required: true, default: 0 },
    overtime_minutes: { type: Number, required: true, default: 0 },
    status: { type: String, required: true, enum: ['present', 'late', 'half_day', 'absent'], default: 'present' },
    source: { type: String, required: true, enum: ['self', 'lead', 'admin'], default: 'self' },
    marked_by: { type: String, ref: 'User', default: null },
    corrections: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps, versionKey: false },
);
attendanceSchema.index({ user_id: 1, date: 1 }, { unique: true });
attendanceSchema.index({ date: -1, check_in: -1 });
attendanceSchema.index({ user_id: 1, check_out: 1, check_in: -1 });
attendanceSchema.index({ user_id: 1, date: -1, status: 1 });

/* ----------------------------------------------------------------- leaves */

const leaveSchema = new Schema(
  {
    _id: idField,
    user_id: { type: String, required: true, ref: 'User' },
    type: { type: String, required: true, enum: ['casual', 'sick', 'earned', 'unpaid'] },
    from_date: { type: String, required: true },
    to_date: { type: String, required: true },
    half_day: { type: Boolean, required: true, default: false },
    days: { type: Number, required: true },
    reason: { type: String, required: true },
    status: { type: String, required: true, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending' },
    decided_by: { type: String, ref: 'User', default: null },
    decided_at: { type: Date, default: null },
    decision_note: { type: String, default: null },
  },
  { timestamps, versionKey: false },
);
leaveSchema.index({ user_id: 1 });
leaveSchema.index({ user_id: 1, status: 1 });
leaveSchema.index({ status: 1, created_at: -1 });
leaveSchema.index({ user_id: 1, from_date: 1, to_date: 1 });

/* ------------------------------------------------------------- work entries */

const workSchema = new Schema(
  {
    _id: idField,
    user_id: { type: String, required: true, ref: 'User' },
    date: { type: String, required: true },
    assignment: { type: String, default: '' }, // may be '' — see Team.description
    assigned_by: { type: String, ref: 'User', default: null },
    status: {
      type: String, required: true,
      enum: ['not_started', 'in_progress', 'completed', 'blocked'], default: 'not_started',
    },
    comments: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps, versionKey: false },
);
workSchema.index({ user_id: 1, date: 1 }, { unique: true });
workSchema.index({ date: -1, user_id: 1 });

/* ------------------------------------------------------------- notifications */

const notificationSchema = new Schema(
  {
    _id: idField,
    user_id: { type: String, required: true, ref: 'User' },
    type: { type: String, required: true, enum: ['leave', 'attendance', 'instruction', 'people'] },
    title: { type: String, required: true },
    message: { type: String, required: true },
    link: { type: String, default: null },
    read: { type: Boolean, required: true, default: false },
    seen: { type: Boolean, required: true, default: false },
  },
  { timestamps, versionKey: false },
);
notificationSchema.index({ user_id: 1, created_at: -1 });
notificationSchema.index({ user_id: 1, read: 1 });
notificationSchema.index({ user_id: 1, seen: 1, read: 1 });

/* ------------------------------------------------------------- instructions */

const instructionSchema = new Schema(
  {
    _id: idField,
    from_id: { type: String, required: true, ref: 'User' },
    recipients: { type: [String], default: [] },
    audience: { type: String, required: true, default: 'Selected people' },
    title: { type: String, required: true },
    message: { type: String, required: true },
  },
  { timestamps, versionKey: false },
);
instructionSchema.index({ recipients: 1, created_at: -1 });
instructionSchema.index({ from_id: 1, created_at: -1 });

/* ------------------------------------------------------------------ notices */

const noticeSchema = new Schema(
  {
    _id: idField,
    created_by: { type: String, required: true, ref: 'User' },
    title: { type: String, required: true },
    message: { type: String, required: true },
    priority: { type: String, required: true, enum: ['info', 'important', 'urgent'], default: 'info' },
    recipients: { type: [String], default: [] },
    acknowledged_by: { type: [String], default: [] },
    expires_at: { type: String, default: null },
  },
  { timestamps, versionKey: false },
);
noticeSchema.index({ created_at: -1 });
noticeSchema.index({ recipients: 1, created_at: -1 });

/* ----------------------------------------------------------- security events */

const securityEventSchema = new Schema(
  {
    _id: idField,
    user_id: { type: String, ref: 'User', default: null },
    email: { type: String, default: null },
    event: { type: String, required: true },
    ip: { type: String, default: null },
  },
  { timestamps: { createdAt: 'created_at', updatedAt: false }, versionKey: false },
);
securityEventSchema.index({ user_id: 1, created_at: -1 });
securityEventSchema.index({ email: 1, created_at: -1 });
securityEventSchema.index({ created_at: -1 });

/* ------------------------------------------------------------------- models */

// Cast to `any`: the data layer (db.ts) works with plain row shapes, and
// Mongoose's generics assume ObjectId `_id`s, which ours deliberately are not.
export const Team = model('Team', teamSchema) as any;
export const Shift = model('Shift', shiftSchema) as any;
export const User = model('User', userSchema) as any;
export const Attendance = model('Attendance', attendanceSchema) as any;
export const Leave = model('Leave', leaveSchema) as any;
export const WorkEntry = model('WorkEntry', workSchema) as any;
export const Notification = model('Notification', notificationSchema) as any;
export const Instruction = model('Instruction', instructionSchema) as any;
export const Notice = model('Notice', noticeSchema) as any;
export const SecurityEvent = model('SecurityEvent', securityEventSchema) as any;
