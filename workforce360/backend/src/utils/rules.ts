/** Pure permission rules. Kept free of database code so they can be unit tested. */
export type Role = 'admin' | 'team_head' | 'employee';
export type Actor = { id: string; role: Role; headTeam?: string | null };

/**
 * Leave decisions:
 *  - an employee's leave is decided by their own team head, and by no one else
 *  - a team head's leave is decided by an admin
 *  - nobody decides their own leave
 */
export function mayDecideLeave(actor: Actor, applicant: { id: string; role: Role; team?: string | null }) {
  if (actor.id === applicant.id) return false;
  if (applicant.role === 'team_head') return actor.role === 'admin';
  if (applicant.role === 'employee') {
    return actor.role === 'team_head' && Boolean(actor.headTeam) && actor.headTeam === String(applicant.team ?? '');
  }
  return false;
}

export const AUDIENCES = ['all', 'team_heads', 'employees', 'admins', 'team', 'person'] as const;
export type Audience = (typeof AUDIENCES)[number];

/** Turns "who should get this" into a user filter, or null when the sender may not choose it. */
export function audienceFilter(actor: Actor, audience: Audience, target: { team?: string; person?: string }) {
  if (actor.role === 'admin') {
    switch (audience) {
      case 'all': return {};
      case 'team_heads': return { role: 'team_head' };
      case 'employees': return { role: 'employee' };
      case 'admins': return { role: 'admin' };
      case 'team': return target.team ? { team: target.team } : null;
      case 'person': return target.person ? { _id: target.person } : null;
    }
  }
  if (actor.role === 'team_head' && actor.headTeam) {
    if (audience === 'team') return { team: actor.headTeam };
    if (audience === 'person' && target.person) return { _id: target.person, team: actor.headTeam };
  }
  return null;
}

/**
 * Attendance marking for a whole team:
 *  - the team head marks their own team (never themselves), up to 7 days back
 *  - an admin marks a team only when its head was not at work that day (or there is no head)
 */
export function markPermission(
  actor: Actor,
  team: { id: string; head?: string | null },
  ctx: { headWasPresent: boolean; daysBack: number },
): { ok: boolean; reason?: string } {
  if (ctx.daysBack < 0) return { ok: false, reason: 'You cannot mark attendance for a future date' };
  if (actor.role === 'team_head') {
    if (actor.headTeam !== team.id) return { ok: false, reason: 'You can only mark your own team' };
    if (ctx.daysBack > 7) return { ok: false, reason: 'Team heads can mark up to 7 days back. Ask an admin' };
    return { ok: true };
  }
  if (actor.role === 'admin') {
    if (ctx.daysBack > 60) return { ok: false, reason: 'Admins can mark up to 60 days back' };
    if (team.head && ctx.headWasPresent) return { ok: false, reason: 'The team head was at work that day, so they mark this team' };
    return { ok: true };
  }
  return { ok: false, reason: 'You do not have access to this' };
}

/** Who may reset a password: an admin for anyone but themselves, a team head for employees in their own team. */
export function mayResetPassword(actor: Actor, target: { id: string; role: Role; team?: string | null }) {
  if (actor.id === target.id) return false;
  if (actor.role === 'admin') return true;
  return actor.role === 'team_head' && Boolean(actor.headTeam) && target.role === 'employee' && actor.headTeam === String(target.team ?? '');
}

/**
 * Daily work entries (assignment, status, comments) for a person:
 *  - admins and the person's own team head can assign work, update its status and comment
 *  - the person can update their own status and comment, but cannot assign themselves work
 */
export function workAccess(actor: Actor, target: { id: string; role: Role; team?: string | null }) {
  const none = { assign: false, update: false, comment: false };
  if (target.role === 'admin') return none;
  if (actor.role === 'admin') return { assign: true, update: true, comment: true };
  if (actor.role === 'team_head' && actor.headTeam && actor.headTeam === String(target.team ?? '')) return { assign: true, update: true, comment: true };
  if (actor.id === target.id) return { assign: false, update: true, comment: true };
  return none;
}
