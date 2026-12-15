import { Router } from 'express';
import { z } from 'zod';
import { allShifts, deleteShift as dbDeleteShift, insertShift, unassignShiftFromUsers, updateShift } from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { HttpError, idParam, parse, timeOfDay } from '../utils/http.js';
import { publicShift } from '../dto.js';

export const shiftsRouter = Router();

const schema = z.object({
  name: z.string().trim().min(2).max(60),
  startTime: timeOfDay,
  endTime: timeOfDay,
  breakMinutes: z.number().int().min(0).max(180),
  graceMinutes: z.number().int().min(0).max(120),
  workingDays: z.array(z.number().int().min(1).max(7)).min(1).max(7),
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
