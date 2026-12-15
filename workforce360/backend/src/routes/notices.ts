import { Router } from 'express';
import { z } from 'zod';
import { ackNotice, allNotices, deleteNotice, insertNotice, listUsers, noticesForRecipient } from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { HttpError, dateKey, idParam, objectId, parse } from '../utils/http.js';
import { notify } from '../utils/notify.js';
import { today } from '../utils/time.js';

/** The attention board: an admin posts to team heads, who acknowledge. Employees never see it. */
export const noticesRouter = Router();
noticesRouter.use(requireRole('admin', 'team_head'));

noticesRouter.get('/', async (req, res) => {
  const admin = req.user.role === 'admin';
  const rows = admin ? await allNotices() : (await noticesForRecipient(req.user.id)).filter((n) => !n.expires_at || n.expires_at >= today());
  const involved = [...new Set([...rows.map((n) => n.created_by), ...rows.flatMap((n) => n.recipients)])];
  const people = involved.length ? await listUsers({ ids: involved }) : [];
  const nameById = new Map(people.map((u) => [u.id, u.name]));
  res.json({
    notices: rows.map((n) => {
      const acked = new Set(n.acknowledged_by.map(String));
      return {
        _id: n.id, title: n.title, message: n.message, priority: n.priority, createdAt: n.created_at,
        expiresAt: n.expires_at,
        createdBy: { _id: n.created_by, name: nameById.get(n.created_by) ?? '' },
        acknowledged: acked.has(req.user.id),
        // Only the admin sees who has and has not acknowledged.
        ...(admin ? { recipients: n.recipients.map((rid) => ({ name: nameById.get(rid) ?? '', acknowledged: acked.has(String(rid)) })) } : {}),
      };
    }),
  });
});

noticesRouter.post('/', requireRole('admin'), async (req, res) => {
  const body = parse(
    z.object({
      title: z.string().trim().min(2).max(100),
      message: z.string().trim().min(2).max(600),
      priority: z.enum(['info', 'important', 'urgent']).default('info'),
      team: objectId.optional(),
      expiresAt: dateKey.optional(),
    }),
    req.body,
  );
  const heads = await listUsers({ roles: ['team_head'], activeOnly: true, teamId: body.team });
  if (!heads.length) throw new HttpError(400, 'There are no team heads to send this to');
  const notice = await insertNotice({
    createdBy: req.user.id, title: body.title, message: body.message, priority: body.priority,
    expiresAt: body.expiresAt ?? null, recipients: heads.map((h) => h.id),
  });
  await notify(heads.map((h) => h.id), {
    type: 'instruction',
    title: `${body.priority === 'urgent' ? 'Urgent: ' : ''}${body.title}`,
    message: body.message,
    link: '/',
  });
  res.status(201).json({ notice: { ...notice, _id: notice.id }, sent: heads.length });
});

noticesRouter.post('/:id/ack', requireRole('team_head'), async (req, res) => {
  const done = await ackNotice(idParam(req.params.id), req.user.id);
  if (!done) throw new HttpError(404, 'Notice not found');
  res.json({ ok: true });
});

noticesRouter.delete('/:id', requireRole('admin'), async (req, res) => {
  await deleteNotice(idParam(req.params.id));
  res.json({ ok: true });
});
