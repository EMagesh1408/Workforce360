import test from 'node:test';
import assert from 'node:assert/strict';
import { attendanceApi, leaveApi, notificationApi, publicShift, publicUser } from '../src/dto.js';
import { toAppUser, type LeaveRow, type UserRow } from '../src/db.js';

const userRow: UserRow = {
  id: '11111111-1111-4111-8111-111111111111', name: 'Priya Raman', email: 'priya@x.com', password_hash: 'secret-hash',
  role: 'employee', designation: 'Designer', team_id: '22222222-2222-4222-8222-222222222222', shift_id: null,
  join_date: '2026-01-05', active: true, must_change_password: false, token_version: 3,
  created_at: '2026-01-05T00:00:00Z', updated_at: '2026-01-05T00:00:00Z',
};

test('a database user maps to the app user without leaking internals', () => {
  const u = toAppUser(userRow);
  assert.equal(u._id, u.id);
  assert.equal(u.team, userRow.team_id);
  const pub = publicUser(u, { _id: userRow.team_id!, name: 'Design' }, null);
  assert.equal((pub as { _id: string })._id, userRow.id);
  assert.ok(!('passwordHash' in pub) && !('password_hash' in pub) && !('tokenVersion' in pub));
});

test('shifts, attendance, leave and notifications use _id and camelCase', () => {
  const shift = publicShift({
    id: '33333333-3333-4333-8333-333333333333', name: 'General', start_time: '09:00', end_time: '18:00',
    break_minutes: 60, grace_minutes: 10, working_days: [1, 2, 3, 4, 5], created_at: '', updated_at: '',
  });
  assert.equal(shift._id, '33333333-3333-4333-8333-333333333333');
  assert.deepEqual(shift.workingDays, [1, 2, 3, 4, 5]);

  const att = attendanceApi({
    id: 'a', user_id: 'u1', date: '2026-12-15', check_in: '2026-12-15T03:32:00Z', check_out: null,
    worked_minutes: 60, late_minutes: 2, overtime_minutes: 0, status: 'late', source: 'self',
    marked_by: null, corrections: [], created_at: '', updated_at: '',
  });
  assert.equal(att._id, 'a');
  assert.equal(att.checkIn, '2026-12-15T03:32:00Z');
  assert.equal(att.workedMinutes, 60);

  const leaveRow: LeaveRow = {
    id: 'l1', user_id: 'u1', type: 'casual', from_date: '2026-12-20', to_date: '2026-12-21', half_day: false,
    days: 2, reason: 'Family', status: 'pending', decided_by: null, decided_at: null, decision_note: null,
    created_at: '', updated_at: '',
  };
  const leave = leaveApi(leaveRow);
  assert.equal(leave._id, 'l1');
  assert.equal(leave.from, '2026-12-20');

  const note = notificationApi({
    id: 'n1', user_id: 'u1', type: 'leave', title: 'Hi', message: 'There', link: '/leaves',
    read: false, seen: true, created_at: '2026-12-15T00:00:00Z', updated_at: '2026-12-15T00:00:00Z',
  });
  assert.equal(note._id, 'n1');
  assert.equal(note.link, '/leaves');
});
