import { listUsers, teamByHead, type TeamRow } from '../db.js';
import type { AppUser } from '../types.js';

/** The team a Team Head leads, or null for everyone else. */
export async function headedTeam(user: AppUser): Promise<TeamRow | null> {
  if (user.role !== 'team_head') return null;
  return teamByHead(user.id);
}

/**
 * The single source of truth for "whose data may this person see?".
 * null means everyone (admin). Otherwise a list of user ids.
 */
export async function visibleUserIds(user: AppUser): Promise<string[] | null> {
  if (user.role === 'admin') return null;
  const team = await headedTeam(user);
  if (!team) return [user.id];
  const members = await listUsers({ teamId: team.id });
  return [user.id, ...members.map((m) => m.id).filter((id) => id !== user.id)];
}
