/**
 * API shapes for people and shifts.
 *
 * Older databases (from an earlier schema) may hold documents with fields such as
 * `fullName`, `isActive`, `ADMIN` or `workDays`. Normalising here keeps every client
 * safe: the frontend can rely on `name`, a lowercase `role`, a boolean `active`,
 * always-present arrays, and no internal fields such as token versions.
 */

type Raw = Record<string, unknown>;

const asRecord = (v: unknown): Raw | null =>
  v && typeof v === 'object' ? (v as Raw) : null;

/** Strings pass through; Mongo ObjectIds (objects from `.lean()`) become their hex form. */
const str = (v: unknown): string => {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object' && 'toHexString' in v && typeof (v as { toHexString: unknown }).toHexString === 'function') {
    return (v as { toHexString: () => string }).toHexString();
  }
  return '';
};

export function normRole(v: unknown): string {
  const r = str(v).trim().toLowerCase().replace(/[-\s]/g, '_');
  if (r === 'admin' || r === 'administrator') return 'admin';
  if (r === 'team_head' || r === 'teamhead' || r === 'manager' || r === 'head') return 'team_head';
  return 'employee';
}

/** Display name for a person, whatever field the stored document used. */
export function displayName(u: Raw | null | undefined): string {
  if (!u) return '';
  const name = str(u.name).trim() || str(u.fullName).trim();
  if (name) return name;
  const email = str(u.email).trim();
  return email ? email.split('@')[0] : '';
}

type RefOut = { _id: string; name: string } | null;

/** A populated ref ({_id, name}), a bare id, or nothing — always in one safe shape. */
function refOut(v: unknown): RefOut {
  const rec = asRecord(v);
  if (rec) {
    const id = str(rec._id) || str(rec.id);
    return id ? { _id: id, name: str(rec.name).trim() } : null;
  }
  const id = str(v);
  return id ? { _id: id, name: '' } : null;
}

export function publicUser(doc: unknown) {
  const u = asRecord(doc) ?? {};
  const role = normRole(u.role);
  return {
    _id: str(u._id) || str(u.id),
    name: displayName(u),
    email: str(u.email),
    role,
    designation: str(u.designation) || undefined,
    active: typeof u.active === 'boolean' ? u.active : typeof u.isActive === 'boolean' ? u.isActive : true,
    team: role === 'admin' ? null : refOut(u.team),
    shift: role === 'admin' ? null : refOut(u.shift),
    joinDate: typeof u.joinDate === 'string' ? u.joinDate : undefined,
  };
}

const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const days = (v: unknown) =>
  Array.isArray(v) ? v.filter((d): d is number => typeof d === 'number' && d >= 1 && d <= 7) : [];

export function publicShift(doc: unknown) {
  const s = asRecord(doc) ?? {};
  const workingDays = days(s.workingDays).length ? days(s.workingDays) : days(s.workDays);
  return {
    _id: str(s._id) || str(s.id),
    name: str(s.name).trim() || 'Shift',
    startTime: str(s.startTime) || '09:00',
    endTime: str(s.endTime) || '18:00',
    breakMinutes: num(s.breakMinutes, num(s.breakDurationMinutes, 60)),
    graceMinutes: num(s.graceMinutes, num(s.lateThresholdMinutes, 10)),
    workingDays: workingDays.length ? workingDays : [1, 2, 3, 4, 5],
  };
}
