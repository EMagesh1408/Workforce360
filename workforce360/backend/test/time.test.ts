import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SHIFT, addDays, datesBetween, isWorkingDay } from '../src/utils/time.js';

test('addDays handles month, year and leap-year boundaries', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(addDays('2024-03-01', -1), '2024-02-29');
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
});

test('datesBetween includes both ends and is empty for a reversed range', () => {
  assert.deepEqual(datesBetween('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepEqual(datesBetween('2026-12-10', '2026-12-10'), ['2026-12-10']);
  assert.deepEqual(datesBetween('2026-12-11', '2026-12-10'), []);
});

test('isWorkingDay matches the shifts working weekdays', () => {
  // 2026-12-07 is a Monday, 2026-12-13 is a Sunday.
  assert.equal(isWorkingDay('2026-12-07', DEFAULT_SHIFT), true);
  assert.equal(isWorkingDay('2026-12-11', DEFAULT_SHIFT), true);
  assert.equal(isWorkingDay('2026-12-12', DEFAULT_SHIFT), false);
  assert.equal(isWorkingDay('2026-12-13', DEFAULT_SHIFT), false);
  assert.equal(isWorkingDay('2026-12-13', { ...DEFAULT_SHIFT, workingDays: [7] }), true);
});
