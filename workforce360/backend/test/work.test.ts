import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SHIFT, atTime, computeWork, isWorkingDay, shiftWindow } from '../src/utils/time.js';

const at = (date: string, time: string) => atTime(date, time).toJSDate();
const monday = '2026-12-07';
const sunday = '2026-12-06';

test('full day deducts the break', () => {
  const r = computeWork(monday, DEFAULT_SHIFT, at(monday, '09:00'), at(monday, '18:00'));
  assert.deepEqual(r, { workedMinutes: 480, lateMinutes: 0, overtimeMinutes: 0, status: 'present' });
});
test('grace period is not late', () => {
  assert.equal(computeWork(monday, DEFAULT_SHIFT, at(monday, '09:10'), null).lateMinutes, 0);
});
test('past grace is late from shift start', () => {
  const r = computeWork(monday, DEFAULT_SHIFT, at(monday, '09:25'), at(monday, '18:00'));
  assert.equal(r.lateMinutes, 25);
  assert.equal(r.status, 'late');
});
test('short day is a half day', () => {
  assert.equal(computeWork(monday, DEFAULT_SHIFT, at(monday, '09:00'), at(monday, '12:00')).status, 'half_day');
});
test('overtime counts beyond scheduled hours', () => {
  assert.equal(computeWork(monday, DEFAULT_SHIFT, at(monday, '09:00'), at(monday, '20:00')).overtimeMinutes, 120);
});
test('work on a day off is all overtime and never late', () => {
  assert.equal(isWorkingDay(sunday, DEFAULT_SHIFT), false);
  const r = computeWork(sunday, DEFAULT_SHIFT, at(sunday, '11:00'), at(sunday, '14:00'));
  assert.equal(r.overtimeMinutes, 180);
  assert.equal(r.lateMinutes, 0);
});
test('night shift ends the next day', () => {
  const night = { ...DEFAULT_SHIFT, startTime: '22:00', endTime: '06:00' };
  assert.equal(shiftWindow(monday, night).end.toISODate(), '2026-12-08');
  const r = computeWork(monday, night, at(monday, '22:00'), at('2026-12-08', '06:00'));
  assert.equal(r.workedMinutes, 420);
});
