import { Router } from 'express';
import { z } from 'zod';
import {
  allShifts, allTeams, clearHeadForUser, emailsInUse, insertUser, listUsers,
  logSecurity, shiftById, teamById, updateUser, updateUserAndBumpToken, userById,
} from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { HttpError, dateKey, idParam, objectId, parse, password } from '../utils/http.js';
import { headedTeam } from '../utils/scope.js';
import { assignHead } from './teams.js';
import { adminIds, notify } from '../utils/notify.js';
import { today } from '../utils/time.js';
import { tempPassword } from '../utils/credentials.js';
import { hashPassword } from '../utils/password.js';
import { mayResetPassword, type Actor } from '../utils/rules.js';
import { publicUser, type Ref } from '../dto.js';
import type { AppUser } from '../types.js';

export const usersRouter = Router();
usersRouter.use(requireRole('admin', 'team_head'));

const fields = {
  name: z.string().trim().min(2).max(80),
  email: z.email().trim().toLowerCase(),
  designation: z.string().trim().max(60).optional(),
  team: objectId.nullable().optional(),
  shift: objectId.nullable().optional(),
  joinDate: dateKey.optional(),
};

async function checkRefs(team?: string | null, shift?: string | null) {
  if (team && !(await teamById(team))) throw new HttpError(400, 'That team does not exist');
  if (shift && !(await shiftById(shift))) throw new HttpError(400, 'That shift does not exist');
}

/** Display refs for a list of users, resolved with two lookups instead of per-row joins. */
async function refsFor(users: AppUser[]) {
  const [teams, shifts] = await Promise.all([allTeams(), allShifts()]);
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  const shiftName = new Map(shifts.map((s) => [s.id, s.name]));
  const ref = (id: string | null, m: Map<string, string>): Ref => (id ? { _id: id, name: m.get(id) ?? '' } : null);
  return users.map((u) => publicUser(u, ref(u.team, teamName), ref(u.shift, shiftName)));
}

usersRouter.get('/', async (req, res) => {
  let users: AppUser[];
  if (req.user.role === 'team_head') {
    const team = await headedTeam(req.user);
    users = team ? await listUsers({ teamId: team.id }) : [req.user];
  } else {
    users = await listUsers();
  }
  res.json({ users: await refsFor(users) });
});

usersRouter.post('/', async (req, res) => {
  const body = parse(
    z.object({ ...fields, role: z.enum(['employee', 'team_head', 'admin']).default('employee'), password: password.optional() }),
    req.body,
  );
  let { role, team } = body;

  // A team head can only add employees, and only to their own team.
  if (req.user.role === 'team_head') {
    const own = await headedTeam(req.user);
    if (!own) throw new HttpError(403, 'You are not assigned to lead a team');
    role = 'employee';
    team = own.id;
  }
  if (role === 'team_head' && !team) throw new HttpError(400, 'Choose the team this person will lead');
  await checkRefs(team, body.shift);
  if ((await emailsInUse([body.email])).length) throw new HttpError(409, 'That email is already in use');

  const plain = body.password ?? tempPassword();
  const user = await insertUser({
    name: body.name,
    email: body.email,
    designation: body.designation ?? null,
    role: role === 'team_head' ? 'employee' : role, // promoted below so the team and role stay in step
    team: role === 'admin' ? null : (team ?? null),
    shift: role === 'admin' ? null : (body.shift ?? null),
    joinDate: body.joinDate ?? today(),
    passwordHash: await hashPassword(plain),
    mustChangePassword: true,
  });

  if (role === 'team_head' && team) await assignHead(team, user.id);
  if (req.user.role === 'team_head') {
    await notify(await adminIds(), {
      type: 'people',
      title: 'New employee added',
      message: `${req.user.name} added ${user.name}`,
      link: '/people',
    });
  }
  const created = (await userById(user.id))!;
  res.status(201).json({ user: (await refsFor([created]))[0], temporaryPassword: plain });
});

usersRouter.patch('/:id', requireRole('admin'), async (req, res) => {
  const body = parse(
    z.object({ ...fields, role: z.enum(['employee', 'admin']), active: z.boolean() }).partial(),
    req.body,
  );
  const user = await userById(idParam(req.params.id));
  if (!user) throw new HttpError(404, 'Employee not found');

  if (user.id === req.user.id && (body.active === false || (body.role && body.role !== 'admin'))) {
    throw new HttpError(400, 'You cannot remove your own admin access');
  }
  await checkRefs(body.team, body.shift);
  if (body.email && body.email !== user.email && (await emailsInUse([body.email])).length) {
    throw new HttpError(409, 'That email is already in use');
  }

  const movesTeam = body.team !== undefined && String(body.team ?? '') !== String(user.team ?? '');
  const losesHeadship = movesTeam || body.active === false || body.role !== undefined;
  const patch: Record<string, unknown> = { ...body };
  if (body.designation === undefined) delete patch.designation; // leave the stored designation alone
  else patch.designation = body.designation || null;
  // Losing headship demotes a team head, but an explicit role change wins:
  // promoting a team head to admin must not be overwritten back to employee.
  if (user.role === 'team_head' && losesHeadship && body.role === undefined) patch.role = 'employee';
  if (patch.role === 'admin') patch.team = null;
  const wasActive = user.active;

  // Deactivation ends sessions in the same atomic write (a stale read+1 could lose a race).
  const updated = wasActive && body.active === false
    ? await updateUserAndBumpToken(user.id, patch)
    : await updateUser(user.id, patch);
  if (losesHeadship) await clearHeadForUser(user.id);
  res.json({ user: (await refsFor([updated!]))[0] });
});

// Admins reset anyone's password. A team head resets passwords for employees in their own team.
usersRouter.post('/:id/reset-password', async (req, res) => {
  const body = parse(z.object({ password: password.optional() }), req.body);
  const target = await userById(idParam(req.params.id));
  if (!target) throw new HttpError(404, 'Person not found');
  const own = await headedTeam(req.user);
  const actor: Actor = { id: req.user.id, role: req.user.role as Actor['role'], headTeam: own?.id ?? null };
  if (!mayResetPassword(actor, { id: target.id, role: target.role as Actor['role'], team: target.team ? String(target.team) : null })) {
    throw new HttpError(
      403,
      target.id === req.user.id ? 'Use "Change password" for your own account' : 'You can only reset passwords for employees in your own team',
    );
  }
  const plain = body.password ?? tempPassword();
  // New hash + ended sessions commit together (atomic), so no session can
  // survive in between or race against the reset.
  await updateUserAndBumpToken(target.id, {
    passwordHash: await hashPassword(plain),
    mustChangePassword: true, // they choose their own at the next sign in
  });
  logSecurity('password_reset', { userId: target.id, email: target.email, ip: req.ip ?? null });
  res.json({ temporaryPassword: plain, email: target.email });
});
