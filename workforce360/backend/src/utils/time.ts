import { DateTime } from 'luxon';
import { config } from '../config.js';
import { shiftById } from '../db.js';
import type { AppUser } from '../types.js';

export type ShiftRules = {
  name: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  workingDays: number[];
};

export const DEFAULT_SHIFT: ShiftRules = {
  name: 'General',
  startTime: '09:00',
  endTime: '18:00',
  breakMinutes: 60,
  graceMinutes: 10,
  workingDays: [1, 2, 3, 4, 5],
};

export const now = () => DateTime.now().setZone(config.timezone);
export const today = () => now().toISODate()!;
export const atTime = (date: string, time: string) => DateTime.fromISO(`${date}T${time}`, { zone: config.timezone });
export const addDays = (date: string, n: number) => DateTime.fromISO(date).plus({ days: n }).toISODate()!;

/** A person's shift rules, falling back to the company default (09:00–18:00, Mon–Fri). */
export async function shiftFor(user: { shift?: string | null }): Promise<ShiftRules> {
  if (!user.shift) return DEFAULT_SHIFT;
  const row = await shiftById(user.shift);
  if (!row) return DEFAULT_SHIFT;
  return {
    name: row.name, startTime: row.start_time, endTime: row.end_time,
    breakMinutes: row.break_minutes, graceMinutes: row.grace_minutes, workingDays: row.working_days ?? [1, 2, 3, 4, 5],
  };
}

export type { AppUser };

export function shiftWindow(date: string, shift: ShiftRules) {
  const start = atTime(date, shift.startTime);
  let end = atTime(date, shift.endTime);
  if (end <= start) end = end.plus({ days: 1 });
  return { start, end };
}

export const isWorkingDay = (date: string, shift: ShiftRules) =>
  shift.workingDays.includes(DateTime.fromISO(date).weekday);

export function datesBetween(from: string, to: string) {
  const dates: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);
  return dates;
}

/**
 * Working hours rules:
 *  - break is deducted once the time on site is longer than 5 hours
 *  - late = minutes after shift start, counted only beyond the grace period
 *  - overtime = worked minus scheduled hours (all hours on a day off)
 *  - half day = less than half the scheduled hours worked
 */
export function computeWork(date: string, shift: ShiftRules, checkIn: Date, checkOut: Date | null) {
  const { start, end } = shiftWindow(date, shift);
  const working = isWorkingDay(date, shift);
  const scheduled = Math.max(0, Math.round(end.diff(start, 'minutes').minutes) - shift.breakMinutes);

  const behind = Math.floor((checkIn.getTime() - start.toMillis()) / 60000);
  const lateMinutes = working && behind > shift.graceMinutes ? behind : 0;

  let workedMinutes = 0;
  let overtimeMinutes = 0;
  let status: 'present' | 'late' | 'half_day' = lateMinutes ? 'late' : 'present';

  if (checkOut) {
    const gross = Math.max(0, Math.floor((checkOut.getTime() - checkIn.getTime()) / 60000));
    workedMinutes = gross > 300 ? Math.max(0, gross - shift.breakMinutes) : gross;
    overtimeMinutes = working ? Math.max(0, workedMinutes - scheduled) : workedMinutes;
    if (working && workedMinutes < scheduled / 2) status = 'half_day';
  }
  return { workedMinutes, lateMinutes, overtimeMinutes, status };
}
