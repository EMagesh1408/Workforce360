import { Router } from 'express';
import { z } from 'zod';
import {
  allTeams, cancelLeave, decideLeave, insertLeave, leaveById, leaveList, leaveOverlap,
  listUsers, teamById, userById,
} from '../db.js';
import { LEAVE_TYPES } from '../types.js';
import { requireRole } from '../middleware/auth.js';
import { HttpError, dateKey, idParam, objectId, parse } from '../utils/http.js';
import { headedTeam, visibleUserIds } from '../utils/scope.js';
import { mayDecideLeave, type Actor } from '../utils/rules.js';
import { adminIds, notify } from '../utils/notify.js';
import { leaveApi } from '../dto.js';
import { addDays, datesBetween, isWorkingDay, shiftFor, today } from '../utils/time.js';

export const leavesRouter = Router();

async function actorOf(user: Express.Request['user']): Promise<Actor> {
  const team = await headedTeam(user);
  return { id: user.id, role: user.role as Actor['role'], headTeam: team?.id ?? null };
}

leavesRouter.get('/', async (req, res) => {
  const q = parse(
    z.object({
      mine: z.enum(['true']).optional(),
      status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional(),
      type: z.enum(LEAVE_TYPES).optional(),
      team: objectId.optional(),
      user: objectId.optional(),
      from: dateKey.optional(),
      to: dateKey.optional(),
    }),
    req.query,
  );
  // Start from what the caller may see; filters can only narrow it.
  let ids: string[] | null = q.mine ? [req.user.id] : await visibleUserIds(req.user);
  const narrow = async (extra: { teamId?: string; userId?: string }) => {
    const found = await listUsers({ ids: ids ?? undefined, teamId: extra.teamId });
    ids = extra.userId ? found.filter((u) => u.id === extra.userId).map((u) => u.id) : found.map((u) => u.id);
  };
  if (q.team) await narrow({ teamId: q.team });
  if (q.user) await narrow({ userId: q.user });

  const leaves = await leaveList({
    userIds: ids,
    statuses: q.status ? [q.status] : undefined,
    types: q.type ? [q.type] : undefined,
    toGte: q.from,
    fromLte: q.to,
    // Explicit: the default cap would silently drop older requests from the list.
    limit: 10000,
  });

  const people = leaves.length ? await listUsers({ ids: [...new Set(leaves.map((l) => l.user_id))] }) : [];
  const byId = new Map(people.map((u) => [u.id, u]));
  const deciders = leaves.length
    ? await listUsers({ ids: [...new Set(leaves.map((l) => l.decided_by).filter((x): x is string => Boolean(x)))] })
    : [];
  const deciderName = new Map(deciders.map((u) => [u.id, u.name]));
  const teams = await allTeams();
  const teamName = new Map(teams.map((t) => [t.id, t.name]));

  const actor = await actorOf(req.user);
  res.json({
    leaves: leaves.map((l) => {
      const applicant = byId.get(l.user_id);
      return {
        ...leaveApi(l,
          applicant ? { _id: applicant.id, name: applicant.name, role: applicant.role, team: applicant.team ? { _id: applicant.team, name: teamName.get(applicant.team) ?? '' } : null } : l.user_id,
          l.decided_by ? { _id: l.decided_by, name: deciderName.get(l.decided_by) ?? '' } : null),
        canDecide:
          l.status === 'pending' &&
          applicant != null &&
          mayDecideLeave(actor, { id: applicant.id, role: applicant.role, team: applicant.team ?? null }),
      };
    }),
  });
});

leavesRouter.post('/', requireRole('employee', 'team_head'), async (req, res) => {
  const body = parse(
    z.object({
      type: z.enum(LEAVE_TYPES),
      from: dateKey,
      to: dateKey,
      halfDay: z.boolean().default(false),
      reason: z.string().trim().min(3).max(500),
    }),
    req.body,
  );
  if (body.to < body.from) throw new HttpError(400, 'The end date is before the start date');
  if (body.from < addDays(today(), -30)) throw new HttpError(400, 'Leave can be backdated by 30 days at most');
  if (body.to > addDays(body.from, 59)) throw new HttpError(400, 'Apply for 60 days or fewer at a time');
  if (body.halfDay && body.from !== body.to) throw new HttpError(400, 'A half day must start and end on the same date');

  if (await leaveOverlap(req.user.id, ['pending', 'approved'], body.from, body.to)) {
    throw new HttpError(409, 'You already have leave on some of these dates');
  }

  const shift = await shiftFor(req.user);
  const workingDays = datesBetween(body.from, body.to).filter((d) => isWorkingDay(d, shift)).length;
  if (!workingDays) throw new HttpError(400, 'Those dates are all days off in your shift');

  const leave = await insertLeave({ ...body, userId: req.user.id, days: body.halfDay ? 0.5 : workingDays });

  // An employee's request goes to their team head. A team head's goes to the admins.
  let approvers: string[] = await adminIds();
  let message = `${req.user.name} asked for ${body.type} leave, ${body.from} to ${body.to}`;
  if (req.user.role === 'employee') {
    const team = req.user.team ? await teamById(req.user.team) : null;
    if (team?.head_id) approvers = [team.head_id];
    else message += '. This employee has no team head to decide it, so assign one';
  }
  await notify(approvers, { type: 'leave', title: 'Leave request', message, link: '/leaves' });
  res.status(201).json({ leave: leaveApi(leave) });
});

leavesRouter.patch('/:id/decision', async (req, res) => {
  const body = parse(z.object({ status: z.enum(['approved', 'rejected']), note: z.string().trim().max(300).optional() }), req.body);
  const leave = await leaveById(idParam(req.params.id));
  if (!leave) throw new HttpError(404, 'Leave request not found');
  const applicant = await userById(leave.user_id);
  if (!applicant) throw new HttpError(404, 'Employee not found');
  const allowed = mayDecideLeave(await actorOf(req.user), {
    id: applicant.id,
    role: applicant.role as Actor['role'],
    team: applicant.team ? String(applicant.team) : null,
  });
  if (!allowed) {
    throw new HttpError(
      403,
      applicant.role === 'employee' ? 'Only this employee’s team head can decide this leave' : 'Only an admin can decide a team head’s leave',
    );
  }

  // Recheck overlap at decision time: two overlapping pending requests can
  // both exist (check-then-insert at apply time races), but both must not
  // end up approved.
  if (body.status === 'approved' && await leaveOverlap(leave.user_id, ['approved'], leave.from_date, leave.to_date)) {
    throw new HttpError(409, 'This leave overlaps leave that is already approved for this person');
  }

  // Filtering on "pending" stops two requests deciding the same leave.
  const updated = await decideLeave(leave.id, { status: body.status, decisionNote: body.note, decidedBy: req.user.id, decidedAt: new Date() });
  if (!updated) throw new HttpError(409, 'This request has already been handled');
  await notify([leave.user_id], {
    type: 'leave',
    title: `Leave ${body.status}`,
    message: `Your leave from ${leave.from_date} to ${leave.to_date} was ${body.status} by ${req.user.name}`,
    link: '/leaves',
  });
  res.json({ leave: leaveApi(updated) });
});

leavesRouter.patch('/:id/cancel', async (req, res) => {
  // Fetch by id (not a capped list scan, which could 404 an older leave),
  // then cancel conditionally so a racing decision is never overwritten.
  const leave = await leaveById(idParam(req.params.id));
  if (!leave || leave.user_id !== req.user.id) throw new HttpError(404, 'Leave request not found');
  const allowed = leave.status === 'pending' || (leave.status === 'approved' && leave.from_date > today());
  if (!allowed) throw new HttpError(409, 'This leave can no longer be cancelled');
  const updated = await cancelLeave(leave.id);
  if (!updated) throw new HttpError(409, 'This leave can no longer be cancelled');
  let who: string[] = await adminIds();
  if (req.user.role === 'employee' && req.user.team) {
    const team = await teamById(req.user.team);
    if (team?.head_id) who = [team.head_id];
  }
  await notify(who, {
    type: 'leave',
    title: 'Leave cancelled',
    message: `${req.user.name} cancelled leave from ${leave.from_date} to ${leave.to_date}`,
    link: '/leaves',
  });
  res.json({ leave: leaveApi(updated!) });
});
