import { Router } from 'express';
import { z } from 'zod';
import { allShifts, deleteShift as dbDeleteShift, insertShift, unassignShiftFromUsers, updateShift } from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { HttpError, idParam, parse, timeOfDay } from '../utils/http.js';
import { publicShift } from '../dto.js';

export const shiftsRouter = Router();

const toMinutes = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

const schema = z.object({
  name: z.string().trim().min(2).max(60),
  startTime: timeOfDay,
  endTime: timeOfDay,
  breakMinutes: z.number().int().min(0).max(180),
  graceMinutes: z.number().int().min(0).max(120),
  workingDays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
})
  // Fields may be absent under .partial() (PATCH): each rule only applies
  // when the values it needs are present.
  .refine((s) => s.startTime === undefined || s.endTime === undefined || s.startTime !== s.endTime, {
    message: 'Start and end times must differ (a 24-hour shift is not allowed)',
    path: ['endTime'],
  })
  .refine((s) => {
    if (s.startTime === undefined || s.endTime === undefined || s.breakMinutes === undefined) return true;
    const start = toMinutes(s.startTime); const end = toMinutes(s.endTime);
    const duration = end > start ? end - start : end + 1440 - start;
    return s.breakMinutes < duration;
  }, { message: 'Break must be shorter than the shift itself', path: ['breakMinutes'] })
  .refine((s) => s.workingDays === undefined || new Set(s.workingDays).size === s.workingDays.length, {
    message: 'Working days must not repeat a day',
    path: ['workingDays'],
  });

shiftsRouter.get('/', requireRole('admin', 'team_head'), async (_req, res) => {
  res.json({ shifts: (await allShifts()).map(publicShift) });
});

shiftsRouter.post('/', requireRole('admin'), async (req, res) => {
  res.status(201).json({ shift: publicShift(await insertShift(parse(schema, req.body))) });
});

shiftsRouter.patch('/:id', requireRole('admin'), async (req, res) => {
  const shift = await updateShift(idParam(req.params.id), parse(schema.partial(), req.body));
  if (!shift) throw new HttpError(404, 'Shift not found');
  res.json({ shift: publicShift(shift) });
});

shiftsRouter.delete('/:id', requireRole('admin'), async (req, res) => {
  const id = idParam(req.params.id);
  await unassignShiftFromUsers(id);
  await dbDeleteShift(id);
  res.json({ ok: true });
});
