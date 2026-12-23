import { Router } from 'express';
import { z } from 'zod';
import {
  allTeams, clearHeadForUser, clearHeadForUsers, deleteTeam as dbDeleteTeam, emailsInUse, insertTeam, insertUsers,
  listUsers, shiftById, teamById, teamHasActiveMembers, unassignTeamFromUsers, updateTeam, updateUser, userById,
} from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { HttpError, idParam, objectId, parse } from '../utils/http.js';
import { headedTeam } from '../utils/scope.js';
import { adminIds, notify } from '../utils/notify.js';
import { tempPassword } from '../utils/credentials.js';
import { hashPassword } from '../utils/password.js';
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

/** The team shape returned after a change, with its head resolved so the UI can render it immediately. */
async function teamResponse(id: string) {
  const team = (await teamById(id))!;
  const head = team.head_id ? await userById(team.head_id) : null;
  return teamApi(team, head ? { _id: head.id, name: head.name } : null);
}

teamsRouter.get('/', requireRole('admin', 'team_head'), async (req, res) => {
  const own = req.user.role === 'admin' ? null : await headedTeam(req.user);
  const teams = await allTeams(req.user.role === 'admin' ? undefined : { ids: own ? [own.id] : [] });
  const teamIds = new Set(teams.map((t) => t.id));
  const people = teams.length
    ? await listUsers({ teamId: undefined, activeOnly: true }).then((all) => all.filter((u) => u.team && teamIds.has(u.team)))
    : [];
  const peopleByTeam = new Map<string, typeof people>();
  for (const p of people) {
    const rows = peopleByTeam.get(p.team!);
    if (rows) rows.push(p);
    else peopleByTeam.set(p.team!, [p]);
  }
  const headIds = [...new Set(teams.map((t) => t.head_id).filter((x): x is string => Boolean(x)))];
  const heads = headIds.length ? await listUsers({ ids: headIds }) : [];
  const headName = new Map(heads.map((h) => [h.id, h.name]));
  res.json({
    teams: teams.map((t) => {
      const list = peopleByTeam.get(t.id) ?? [];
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
  type Move = { id: string; role: string; nextTeam: string | null };
  const apply = async (moves: Move[]) => {
    const clearIds: string[] = [];
    const writes: Promise<unknown>[] = [];
    for (const m of moves) {
      if (m.role === 'team_head') clearIds.push(m.id);
      writes.push(updateUser(m.id, m.role === 'team_head' ? { role: 'employee', team: m.nextTeam } : { team: m.nextTeam }));
    }
    if (clearIds.length) await clearHeadForUsers(clearIds);
    if (writes.length) await Promise.all(writes);
  };

  if (add.length) {
    await assertMembersAssignable(add);
    const moves: Move[] = (await listUsers({ ids: add }))
      .filter((p) => p.team !== teamId)
      .map((p) => ({ id: p.id, role: p.role, nextTeam: teamId }));
    await apply(moves);
  }
  // Fetch removals after additions so someone in both lists still ends up out
  // of the team (same last-write order as the old sequential loop).
  if (remove.length) {
    const moves: Move[] = (await listUsers({ ids: remove }))
      .filter((p) => p.team === teamId)
      .map((p) => ({ id: p.id, role: p.role, nextTeam: null }));
    await apply(moves);
  }
}

teamsRouter.post('/', requireRole('admin'), async (req, res) => {
  const { head, members, addMembers: _a, removeMembers: _r, ...body } = parse(schema, req.body);
  await assertMembersAssignable(members);
  await assertHeadAssignable(head);
  const team = await insertTeam(body);
  await changeMembers(team.id, members);
  if (head) await assignHead(team.id, head);
  res.status(201).json({ team: await teamResponse(team.id) });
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

type PreparedPerson = { person: NewPerson; plain: string; passwordHash: string };

/**
 * Hash all new passwords in parallel (scrypt runs on libuv's worker pool) and
 * BEFORE any database write, so slow hashing can never leave a half-built team
 * or half-added people behind if the request is aborted or hashing fails.
 */
async function prepareEmployees(people: NewPerson[]): Promise<PreparedPerson[]> {
  return Promise.all(
    people.map(async (person) => {
      const plain = tempPassword();
      return { person, plain, passwordHash: await hashPassword(plain) };
    }),
  );
}

/** Insert all prepared people in one batch, keeping credentials in input order. */
async function insertEmployees(prepared: PreparedPerson[], team: string, shift?: string | null) {
  if (!prepared.length) return [];
  const joinDate = today();
  const created = await insertUsers(prepared.map(({ person, passwordHash }) => ({
    name: person.name,
    email: person.email,
    designation: person.designation || null,
    role: 'employee' as const,
    team,
    shift: shift ?? null,
    joinDate,
    passwordHash,
    mustChangePassword: true,
  })));
  return created.map((user, i) => ({
    id: user.id,
    credential: { name: user.name, email: user.email, role: 'employee', temporaryPassword: prepared[i].plain } as Credential,
  }));
}

teamsRouter.post('/build', requireRole('admin'), async (req, res) => {
  const b = parse(buildSchema, req.body);
  const newPeople = [...(b.newHead ? [b.newHead] : []), ...(b.newMembers ?? [])];
  // Every validation is a read; run them together instead of serially.
  const [teams] = await Promise.all([
    allTeams(),
    assertShift(b.shift),
    assertNewPeople(newPeople),
    // Existing members/head are validated before the team or any user is created.
    assertMembersAssignable(b.members),
    assertHeadAssignable(b.head),
  ]);
  if (teams.some((t) => t.name.toLowerCase() === b.name.trim().toLowerCase())) {
    throw new HttpError(409, 'A team with that name already exists');
  }
  const prepared = await prepareEmployees(newPeople);

  const { head, newHead, members, newMembers: _newMembers, shift: _shift, ...fields } = b;
  const team = await insertTeam(fields);
  await changeMembers(team.id, members);

  const credentials: Credential[] = [];
  let headId: string | null = head ?? null;
  if (prepared.length) {
    const made = await insertEmployees(prepared, team.id, b.shift);
    if (newHead) {
      headId = made[0].id;
      credentials.push({ ...made[0].credential, role: 'team_head' });
    }
    for (let i = newHead ? 1 : 0; i < made.length; i++) credentials.push(made[i].credential);
  }
  if (headId) await assignHead(team.id, headId);
  res.status(201).json({ team: await teamResponse(team.id), credentials });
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
  await Promise.all([assertShift(b.shift), assertNewPeople(b.people)]);
  const prepared = await prepareEmployees(b.people);

  const made = await insertEmployees(prepared, team.id, b.shift);
  const credentials: Credential[] = made.map((m, i) => (b.people[i].asHead ? { ...m.credential, role: 'team_head' } : m.credential));
  const head = made.find((_, i) => b.people[i].asHead);
  if (head) await assignHead(team.id, head.id);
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
  res.json({ team: await teamResponse(id) });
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
