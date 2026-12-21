import { Router } from 'express';
import { z } from 'zod';
import {
  insertInstruction, instructionsForUser, listUsers, notificationCounts, notificationMarkOne,
  notificationsForUser, notificationsUpdate, teamById, userById,
} from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { HttpError, idParam, objectId, parse } from '../utils/http.js';
import { headedTeam } from '../utils/scope.js';
import { AUDIENCES, type Actor } from '../utils/rules.js';
import { notify } from '../utils/notify.js';
import { instructionApi, notificationApi } from '../dto.js';

export const notificationsRouter = Router();

notificationsRouter.get('/', async (req, res) => {
  // ?counts=1 is the 20-second poll: counts only, no 100-row list fetch.
  // The full list is loaded when the panel opens or the count changes.
  if (req.query.counts !== undefined) {
    return void res.json(await notificationCounts(req.user.id));
  }
  const [notifications, counts] = await Promise.all([
    notificationsForUser(req.user.id),
    notificationCounts(req.user.id),
  ]);
  res.json({ notifications: notifications.map(notificationApi), unread: counts.unread, unseen: counts.unseen });
});

// Opening the notification list counts as seeing them, which stops the dashboard reminder banner.
notificationsRouter.post('/seen', async (req, res) => {
  await notificationsUpdate(req.user.id, { seenFalse: true }, { seen: true });
  res.json({ ok: true });
});

notificationsRouter.post('/read-all', async (req, res) => {
  await notificationsUpdate(req.user.id, { readFalseOrSeenFalse: true }, { read: true, seen: true });
  res.json({ ok: true });
});

notificationsRouter.post('/:id/read', async (req, res) => {
  await notificationMarkOne(idParam(req.params.id), req.user.id);
  res.json({ ok: true });
});

export const instructionsRouter = Router();

instructionsRouter.get('/', async (req, res) => {
  const rows = await instructionsForUser(req.user.id);
  const senders = rows.length ? await listUsers({ ids: [...new Set(rows.map((r) => r.from_id))] }) : [];
  const nameById = new Map(senders.map((u) => [u.id, u.name]));
  // Recipients do not get to see who else received a message.
  res.json({
    instructions: rows.map((i) => instructionApi(i, { _id: i.from_id, name: nameById.get(i.from_id) ?? '' })),
  });
});

const LABELS: Record<string, string> = {
  all: 'Everyone',
  team_heads: 'All team heads',
  employees: 'All employees',
  admins: 'Admins only',
};

instructionsRouter.post('/', requireRole('admin', 'team_head'), async (req, res) => {
  const body = parse(
    z.object({
      title: z.string().trim().min(2).max(100),
      message: z.string().trim().min(2).max(1000),
      audience: z.enum(AUDIENCES).optional(),
      team: objectId.optional(),
      person: objectId.optional(),
    }),
    req.body,
  );
  const own = req.user.role === 'team_head' ? await headedTeam(req.user) : null;
  if (req.user.role === 'team_head' && !own) throw new HttpError(403, 'You are not assigned to lead a team');
  const actor: Actor = { id: req.user.id, role: req.user.role as Actor['role'], headTeam: own?.id ?? null };
  const audience = body.audience ?? (actor.role === 'admin' ? 'all' : 'team');

  // Resolve the audience to concrete people, under the same rules as utils/rules.audienceFilter.
  let recipients: string[] | null = null;
  const active = (u: { active: boolean; id: string }) => u.active && u.id !== req.user.id;
  if (actor.role === 'admin') {
    switch (audience) {
      case 'all': recipients = (await listUsers()).filter(active).map((u) => u.id); break;
      case 'team_heads': recipients = (await listUsers({ roles: ['team_head'] })).filter(active).map((u) => u.id); break;
      case 'employees': recipients = (await listUsers({ roles: ['employee'] })).filter(active).map((u) => u.id); break;
      case 'admins': recipients = (await listUsers({ roles: ['admin'] })).filter(active).map((u) => u.id); break;
      case 'team': recipients = body.team ? (await listUsers({ teamId: body.team })).filter(active).map((u) => u.id) : null; break;
      case 'person': recipients = body.person ? (await userById(body.person).then((u) => (u && active(u) ? [u.id] : []))) : null; break;
    }
  } else if (actor.headTeam) {
    if (audience === 'team') recipients = (await listUsers({ teamId: actor.headTeam })).filter(active).map((u) => u.id);
    else if (audience === 'person' && body.person) {
      const person = await userById(body.person);
      recipients = person && person.team === actor.headTeam && active(person) ? [person.id] : [];
    }
  }
  if (!recipients) throw new HttpError(400, 'Choose who should receive this');
  if (!recipients.length) throw new HttpError(400, 'No one matches that audience');

  let label = LABELS[audience] ?? 'Selected people';
  if (audience === 'team') label = `Team: ${(await teamById(actor.role === 'admin' ? body.team! : own!.id))?.name ?? 'team'}`;
  if (audience === 'person') label = `One person: ${(await userById(body.person!))?.name ?? ''}`;

  await insertInstruction({ fromId: req.user.id, recipients, title: body.title, message: body.message, audience: label });
  await notify(recipients, {
    type: 'instruction',
    title: body.title,
    message: `From ${req.user.name}: ${body.message}`,
    link: '/instructions',
  });
  res.status(201).json({ sent: recipients.length, audience: label });
});
