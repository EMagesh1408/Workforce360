import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  allTeams, clearHeadForUser, deleteTeam as dbDeleteTeam, emailsInUse, insertTeam, insertUser,
  listUsers, shiftById, teamById, teamHasActiveMembers, unassignTeamFromUsers, updateTeam, updateUser, userById,
} from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { HttpError, idParam, objectId, parse } from '../utils/http.js';
import { headedTeam } from '../utils/scope.js';
import { notify } from '../utils/notify.js';
import { tempPassword } from '../utils/credentials.js';
import { today } from '../utils/time.js';
import { teamApi } from '../dto.js';

export const teamsRouter = Router();

const schema = z.object({
  name: z.string().trim().min(2).max(60),
  head: objectId.nullable().optional(),
  description: z.string().trim().max(160).optional(),
  members: z.array(objectId).max(200).optional(),
  addMembers: z.array(objectId).max(200).optional(),
  removeMembers: z.array(objectId).max(200).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #14b8a6').optional(),
});

teamsRouter.get('/', requireRole('admin', 'team_head'), async (req, res) => {
  const own = req.user.role === 'admin' ? null : await headedTeam(req.user);
  const teams = await allTeams(req.user.role === 'admin' ? undefined : { ids: own ? [own.id] : [] });
  const people = teams.length ? await listUsers({ teamId: undefined, activeOnly: true }).then((all) => all.filter((u) => teams.some((t) => t.id === u.team))) : [];
  const headIds = [...new Set(teams.map((t) => t.head_id).filter((x): x is string => Boolean(x)))];
  const heads = headIds.length ? await listUsers({ ids: headIds }) : [];
  const headName = new Map(heads.map((h) => [h.id, h.name]));
  res.json({
    teams: teams.map((t) => {
      const list = people.filter((p) => p.team === t.id);
      return teamApi(t, t.head_id ? { _id: t.head_id, name: headName.get(t.head_id) ?? '' } : null, list.length,
        list.map((p) => ({ _id: p.id, name: p.name, email: p.email, designation: p.designation ?? '', role: p.role })));
    }),
  });
});

/** Keeps Team.head, User.role and User.team in step with each other. */
export async function assignHead(teamId: string, headId: string | null) {
  const team = (await teamById(teamId))!;
  if (!team || String(team.head_id ?? '') === String(headId ?? '')) return;
  const next = headId ? await userById(headId) : null;
  if (headId && (!next || !next.active || next.role === 'admin')) {
    throw new HttpError(400, 'The team head must be an active employee, not an admin');
  }
  if (team.head_id) {
    const old = await userById(team.head_id);
    if (old && old.role === 'team_head') await updateUser(old.id, { role: 'employee' });
  }
  if (next) {
    await clearHeadForUser(next.id);
    await updateUser(next.id, { role: 'team_head', team: teamId });
  }
  await updateTeam(teamId, { head: next?.id ?? null });
  // Notify last, after the headship is fully recorded.
  if (next) await notify([next.id], { type: 'people', title: 'You are now a team head', message: `You lead ${team.name}` });
}

/**
 * Validate membership/head eligibility BEFORE any write in the multi-write
 * endpoints below. Previously insertTeam()/updateTeam() ran first, so a
 * rejected member list left a half-created team (and retrying the same name
 * then failed on the unique index).
 */
async function assertMembersAssignable(add: string[] = []) {
  if (!add.length) return;
  const people = await listUsers({ ids: add });
  if (people.length !== new Set(add).size || people.some((p) => !p.active || p.role === 'admin')) {
    throw new HttpError(400, 'Teams can only include active employees and team heads');
  }
}

async function assertHeadAssignable(headId?: string | null) {
  if (!headId) return;
  const next = await userById(headId);
  if (!next || !next.active || next.role === 'admin') {
    throw new HttpError(400, 'The team head must be an active employee, not an admin');
  }
}

/**
 * Moves people into a team or out of it. A team head who is moved loses the headship of their old team,
 * so a team never points at someone who has left it.
 */
async function changeMembers(teamId: string, add: string[] = [], remove: string[] = []) {
  if (add.length) {
    await assertMembersAssignable(add);
    const people = await listUsers({ ids: add });
    for (const person of people) {
      if (person.team === teamId) continue;
      if (person.role === 'team_head') {
        await clearHeadForUser(person.id);
        await updateUser(person.id, { role: 'employee', team: teamId });
      } else {
        await updateUser(person.id, { team: teamId });
      }
    }
  }
  if (remove.length) {
    const people = await listUsers({ ids: remove });
    for (const person of people.filter((p) => p.team === teamId)) {
      if (person.role === 'team_head') {
        await clearHeadForUser(person.id);
        await updateUser(person.id, { role: 'employee', team: null });
      } else {
        await updateUser(person.id, { team: null });
      }
    }
  }
}

teamsRouter.post('/', requireRole('admin'), async (req, res) => {
  const { head, members, addMembers: _a, removeMembers: _r, ...body } = parse(schema, req.body);
  await assertMembersAssignable(members);
  await assertHeadAssignable(head);
  const team = await insertTeam(body);
  await changeMembers(team.id, members);
  if (head) await assignHead(team.id, head);
  res.status(201).json({ team: teamApi((await teamById(team.id))!) });
});

// ---- One-step team building: create the team, its head and its members (new or existing) together ----

const personSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.email().trim().toLowerCase(),
  designation: z.string().trim().max(60).optional(),
});
type NewPerson = z.infer<typeof personSchema>;
export type Credential = { name: string; email: string; role: 'employee' | 'team_head'; temporaryPassword: string };

const buildSchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    description: z.string().trim().max(160).optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #B98B34').optional(),
    head: objectId.nullable().optional(), // an existing person to lead the team
    newHead: personSchema.optional(), // or a new person created as the head
    members: z.array(objectId).max(200).optional(), // existing people to move in
    newMembers: z.array(personSchema).max(50).optional(), // new people created as employees
    shift: objectId.nullable().optional(), // shift given to the new people
  })
  .refine((b) => !(b.head && b.newHead), { message: 'Choose an existing person as head or add a new one, not both' });

/** Checks a list of new people before anything is created, so a mistake never leaves half a team behind. */
async function assertNewPeople(people: NewPerson[]) {
  const emails = people.map((p) => p.email);
  const repeated = emails.find((e, i) => emails.indexOf(e) !== i);
  if (repeated) throw new HttpError(400, `${repeated} appears more than once in your list`);
  if (!emails.length) return;
  const taken = await emailsInUse(emails);
  if (taken.length) throw new HttpError(409, `Already registered: ${taken.join(', ')}`);
}

async function assertShift(shift?: string | null) {
  if (shift && !(await shiftById(shift))) throw new HttpError(400, 'That shift does not exist');
}

async function createEmployee(p: NewPerson, team: string, shift?: string | null) {
  const plain = tempPassword();
  const user = await insertUser({
    name: p.name,
    email: p.email,
    designation: p.designation || null,
    role: 'employee',
    team,
    shift: shift ?? null,
    joinDate: today(),
    passwordHash: await bcrypt.hash(plain, 12),
    mustChangePassword: true,
  });
  return { id: user.id as string, credential: { name: user.name, email: user.email, role: 'employee', temporaryPassword: plain } as Credential };
}

teamsRouter.post('/build', requireRole('admin'), async (req, res) => {
  const b = parse(buildSchema, req.body);
  if ((await allTeams()).some((t) => t.name.toLowerCase() === b.name.trim().toLowerCase())) {
    throw new HttpError(409, 'A team with that name already exists');
  }
  await assertShift(b.shift);
  await assertNewPeople([...(b.newHead ? [b.newHead] : []), ...(b.newMembers ?? [])]);
  // Existing members/head are validated before the team or any user is created.
  await assertMembersAssignable(b.members);
  await assertHeadAssignable(b.head);

  const { head, newHead, members, newMembers, shift: _shift, ...fields } = b;
  const team = await insertTeam(fields);
  await changeMembers(team.id, members);

  const credentials: Credential[] = [];
  let headId: string | null = head ?? null;
  if (newHead) {
    const made = await createEmployee(newHead, team.id, b.shift);
    headId = made.id;
    credentials.push({ ...made.credential, role: 'team_head' });
  }
  for (const person of newMembers ?? []) credentials.push((await createEmployee(person, team.id, b.shift)).credential);
  if (headId) await assignHead(team.id, headId);
  res.status(201).json({ team: teamApi((await teamById(team.id))!), credentials });
});

// Add brand-new people to a team. Admins can use any team; a team head only their own (use "mine" as the id).
teamsRouter.post('/:id/people', requireRole('admin', 'team_head'), async (req, res) => {
  const isHead = req.user.role === 'team_head';
  const team = isHead ? await headedTeam(req.user) : (req.params.id ? await teamById(idParam(req.params.id)) : null);
  if (!team) throw new HttpError(isHead ? 403 : 404, isHead ? 'You are not assigned to lead a team' : 'Team not found');
  if (isHead && req.params.id !== 'mine' && req.params.id !== String(team.id)) throw new HttpError(403, 'You can only add people to your own team');

  const b = parse(
    z.object({
      people: z.array(personSchema.extend({ asHead: z.boolean().optional() })).min(1).max(50),
      shift: objectId.nullable().optional(),
    }),
    req.body,
  );
  if (isHead && b.people.some((p) => p.asHead)) throw new HttpError(403, 'Only an admin can change the team head');
  if (b.people.filter((p) => p.asHead).length > 1) throw new HttpError(400, 'A team has only one head');
  await assertShift(b.shift);
  await assertNewPeople(b.people);

  const { adminIds } = await import('../utils/notify.js');
  const credentials: Credential[] = [];
  let headId: string | null = null;
  for (const person of b.people) {
    const made = await createEmployee(person, team.id, b.shift);
    if (person.asHead) { headId = made.id; credentials.push({ ...made.credential, role: 'team_head' }); } else credentials.push(made.credential);
  }
  if (headId) await assignHead(team.id, headId);
  if (isHead) {
    await notify(await adminIds(), { type: 'people', title: 'New employees added', message: `${req.user.name} added ${b.people.length} to ${team.name}`, link: '/people' });
  }
  res.status(201).json({ credentials });
});

teamsRouter.patch('/:id', requireRole('admin'), async (req, res) => {
  const id = idParam(req.params.id);
  const { head, members: _m, addMembers, removeMembers, ...body } = parse(schema.partial(), req.body);
  // Validate first: a rejected membership/head change must not persist the rename.
  await assertMembersAssignable(addMembers);
  if (head !== undefined) await assertHeadAssignable(head);
  const updated = await updateTeam(id, body);
  if (!updated) throw new HttpError(404, 'Team not found');
  await changeMembers(id, addMembers, removeMembers);
  if (head !== undefined) await assignHead(id, head);
  res.json({ team: teamApi((await teamById(id))!) });
});

teamsRouter.delete('/:id', requireRole('admin'), async (req, res) => {
  const id = idParam(req.params.id);
  if (await teamHasActiveMembers(id)) {
    throw new HttpError(409, 'Move the team members to another team first');
  }
  await unassignTeamFromUsers(id);
  await dbDeleteTeam(id);
  res.json({ ok: true });
});
