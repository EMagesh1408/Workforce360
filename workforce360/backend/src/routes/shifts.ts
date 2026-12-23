import { Router } from 'express';
import { z } from 'zod';
import { allShifts, deleteShift as dbDeleteShift, insertShift, unassignShiftFromUsers, updateShift } from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { HttpError, idParam, parse, timeOfDay } from '../utils/http.js';
import { publicShift } from '../dto.js';

export const shiftsRouter = Router();

const toMinutes = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

const baseSchema = z.object({
  name: z.string().trim().min(2).max(60),
  startTime: timeOfDay,
  endTime: timeOfDay,
  breakMinutes: z.number().int().min(0).max(180),
  graceMinutes: z.number().int().min(0).max(120),
  workingDays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
});

type ShiftInput = { startTime?: string; endTime?: string; breakMinutes?: number; workingDays?: number[] };

// Fields may be absent under .partial() (PATCH): each rule only applies
// when the values it needs are present. Zod v4 forbids calling .partial()
// on a schema that already has refinements, so apply the rules afterwards.
const withRules = <S extends z.ZodType<ShiftInput>>(s: S) =>
  s
    .refine((v) => v.startTime === undefined || v.endTime === undefined || v.startTime !== v.endTime, {
      message: 'Start and end times must differ (a 24-hour shift is not allowed)',
      path: ['endTime'],
    })
    .refine((v) => {
      if (v.startTime === undefined || v.endTime === undefined || v.breakMinutes === undefined) return true;
      const start = toMinutes(v.startTime); const end = toMinutes(v.endTime);
      const duration = end > start ? end - start : end + 1440 - start;
      return v.breakMinutes < duration;
    }, { message: 'Break must be shorter than the shift itself', path: ['breakMinutes'] })
    .refine((v) => v.workingDays === undefined || new Set(v.workingDays).size === v.workingDays.length, {
      message: 'Working days must not repeat a day',
      path: ['workingDays'],
    });

const schema = withRules(baseSchema);
const patchSchema = withRules(baseSchema.partial());

shiftsRouter.get('/', requireRole('admin', 'team_head'), async (_req, res) => {
  res.json({ shifts: (await allShifts()).map(publicShift) });
});

shiftsRouter.post('/', requireRole('admin'), async (req, res) => {
  res.status(201).json({ shift: publicShift(await insertShift(parse(schema, req.body))) });
});

shiftsRouter.patch('/:id', requireRole('admin'), async (req, res) => {
  const shift = await updateShift(idParam(req.params.id), parse(patchSchema, req.body));
  if (!shift) throw new HttpError(404, 'Shift not found');
  res.json({ shift: publicShift(shift) });
});

shiftsRouter.delete('/:id', requireRole('admin'), async (req, res) => {
  const id = idParam(req.params.id);
  await unassignShiftFromUsers(id);
  await dbDeleteShift(id);
  res.json({ ok: true });
});
