/** Domain types shared across routes. Plain objects (no Mongoose documents) for database rows. */

export const ROLES = ['admin', 'team_head', 'employee'] as const;
export type Role = (typeof ROLES)[number];
export const LEAVE_TYPES = ['casual', 'sick', 'earned', 'unpaid'] as const;
export const WORK_STATUSES = ['not_started', 'in_progress', 'completed', 'blocked'] as const;

/**
 * A user as the app uses it internally. `id` and `_id` are the same UUID —
 * `_id` is kept so API responses and route logic stay familiar.
 * `team`/`shift` hold ids (or null); populated display objects are built where needed.
 */
export interface AppUser {
  id: string;
  _id: string;
  name: string;
  email: string;
  passwordHash?: string;
  role: Role;
  designation?: string | null;
  team: string | null;
  shift: string | null;
  joinDate: string;
  active: boolean;
  mustChangePassword: boolean;
  tokenVersion: number;
  createdAt?: string;
  updatedAt?: string;
}

export type Actor = { id: string; role: Role; headTeam: string | null };
