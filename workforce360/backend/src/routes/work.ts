import { Router } from 'express';
import { z } from 'zod';
import { appendWorkComment, insertWork, teamById, updateWork, userById, workByUserDate, type WorkRow } from '../db.js';
import { WORK_STATUSES } from '../types.js';
import { HttpError, dateKey, objectId, parse } from '../utils/http.js';
import { buildRegister } from '../utils/register.js';
import { headedTeam } from '../utils/scope.js';
import { workAccess, type Actor } from '../utils/rules.js';
import { notify } from '../utils/notify.js';
import { addDays, today } from '../utils/time.js';
import type { AppUser } from '../types.js';

export const workRouter = Router();

workRouter.get('/register', async (req, res) => {
  const q = parse(z.object({ from: dateKey.optional(), to: dateKey.optional(), team: objectId.optional(), user: objectId.optional() }), req.query);
  const rows = await buildRegister(req.user, { from: q.from ?? today(), to: q.to ?? q.from ?? today(), team: q.team, user: q.user });
  res.json({ rows });
});

async function loadTarget(req: Express.Request, userId: string, date: string) {
  const target = await userById(userId);
  if (!target || target.role === 'admin') throw new HttpError(404, 'Person not found');
  if (date < addDays(today(), -60) || date > addDays(today(), 60)) throw new HttpError(400, 'Choose a date within 60 days of today');
  const own = await headedTeam(req.user);
  const actor: Actor = { id: req.user.id, role: req.user.role as Actor['role'], headTeam: own?.id ?? null };
  const access = workAccess(actor, { id: target.id, role: target.role as Actor['role'], team: target.team ? String(target.team) : null });
  return { target, access };
}

async function entryFor(target: AppUser, date: string): Promise<WorkRow> {
  const existing = await workByUserDate(target.id, date);
  if (existing) return existing;
  try {
    return await insertWork({ userId: target.id, date });
  } catch (x) {
    // A concurrent request created it first (unique user+date): use theirs.
    if (x instanceof HttpError && x.status === 409) {
      const raced = await workByUserDate(target.id, date);
      if (raced) return raced;
    }
    throw x;
  }
}

/** Assign work and/or update its status for one person on one day. */
workRouter.put('/', async (req, res) => {
  const body = parse(
    z.object({ user: objectId, date: dateKey, assignment: z.string().trim().max(500).optional(), status: z.enum(WORK_STATUSES).optional() }),
    req.body,
  );
  const { target, access } = await loadTarget(req, body.user, body.date);
  if (body.assignment !== undefined && !access.assign) throw new HttpError(403, 'Only an admin or the team head can assign work');
  if (body.status !== undefined && !access.update) throw new HttpError(403, 'You cannot update this person’s work');
  if (body.assignment === undefined && body.status === undefined) throw new HttpError(400, 'Nothing to change');

  let entry = await workByUserDate(target.id, body.date);
  const assignmentChanged = body.assignment !== undefined && body.assignment !== entry?.assignment;
  const patch: Record<string, unknown> = {};
  let finalAssignment = entry?.assignment ?? '';
  let finalStatus = entry?.status ?? 'not_started';
  if (assignmentChanged) {
    patch.assignment = body.assignment!;
    patch.assignedBy = req.user.id;
    finalAssignment = body.assignment!;
    if (body.status === undefined) { patch.status = 'not_started'; finalStatus = 'not_started'; }
  }
  if (body.status !== undefined) {
    if (!finalAssignment) throw new HttpError(400, 'Add a work assignment first');
    patch.status = body.status;
    finalStatus = body.status;
  }
  if (entry) {
    entry = Object.keys(patch).length ? await updateWork(entry.id, patch) : entry;
  } else {
    try {
      entry = await insertWork({ userId: target.id, date: body.date, ...patch } as never);
    } catch (x) {
      // Lost the create race: apply the patch to the winner's entry instead.
      if (x instanceof HttpError && x.status === 409) {
        const raced = await workByUserDate(target.id, body.date);
        if (!raced) throw x;
        entry = Object.keys(patch).length ? await updateWork(raced.id, patch) : raced;
      } else throw x;
    }
  }

  if (assignmentChanged && finalAssignment && target.id !== req.user.id) {
    await notify([target.id], { type: 'attendance', title: 'New work assigned', message: `${req.user.name} assigned you work for ${body.date}: ${finalAssignment}`, link: '/' });
  }
  if (body.status && ['completed', 'blocked'].includes(body.status) && entry?.assigned_by && String(entry.assigned_by) !== req.user.id) {
    await notify([entry.assigned_by], { type: 'attendance', title: `Work ${body.status === 'blocked' ? 'blocked' : 'completed'}`, message: `${target.name}: ${finalAssignment}`, link: '/' });
  }
  void finalStatus;
  res.json({ ok: true });
});

workRouter.post('/comment', async (req, res) => {
  const body = parse(z.object({ user: objectId, date: dateKey, text: z.string().trim().min(1).max(500) }), req.body);
  const { target, access } = await loadTarget(req, body.user, body.date);
  if (!access.comment) throw new HttpError(403, 'You cannot comment on this');
  let entry = await entryFor(target, body.date);
  if (entry.comments.length >= 100) throw new HttpError(400, 'This day has too many comments');
  // $push append: concurrent comments (employee + head) can no longer overwrite each other.
  entry = (await appendWorkComment(entry.id, { by: req.user.id, byName: req.user.name, text: body.text, at: new Date().toISOString() }))!;

  // Tell the other side: the person when someone else comments, otherwise whoever assigned the work or leads the team.
  let who: string | null = target.id;
  if (target.id === req.user.id) {
    const team = target.team ? await teamById(target.team) : null;
    who = entry.assigned_by ?? team?.head_id ?? null;
  }
  if (who && String(who) !== req.user.id) {
    await notify([who], { type: 'attendance', title: 'New comment', message: `${req.user.name} on ${target.name}'s work (${body.date}): ${body.text}`, link: '/' });
  }
  res.status(201).json({ ok: true });
});
