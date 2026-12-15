/** Colours shared by charts, pills and team badges. Matches the tokens in index.css (Aurora Iris). */
export const C = { navy: '#171233', teal: '#14b8a6', violet: '#7c3aed', amber: '#f59e0b', coral: '#f43f5e', sky: '#3b82f6', slate: '#8a90b4', green: '#10b981', brass: '#7c3aed' };
export const TEAM_COLORS = ['#7c3aed', '#06b6d4', '#10b981', '#f43f5e', '#f59e0b', '#3b82f6', '#ec4899', '#14b8a6', '#8b5cf6', '#0ea5e9', '#f97316', '#6366f1'];
export const LEAVE_COLORS: Record<string, string> = { casual: '#6366f1', sick: '#f43f5e', earned: '#10b981', unpaid: '#f59e0b' };
export const STATUS: Record<string, { label: string; color: string }> = {
  present: { label: 'Present', color: '#059669' }, late: { label: 'Late', color: '#d97706' }, half_day: { label: 'Half day', color: '#7c3aed' },
  absent: { label: 'Absent', color: '#e11d48' }, leave: { label: 'On leave', color: '#4f46e5' }, not_in: { label: 'Not in yet', color: '#70769e' },
  off: { label: 'Day off', color: '#9ba1c0' }, scheduled: { label: 'Scheduled', color: '#9ba1c0' },
};
export const WORK: Record<string, { label: string; color: string }> = {
  not_started: { label: 'Not started', color: '#70769e' }, in_progress: { label: 'In progress', color: '#4f46e5' },
  completed: { label: 'Completed', color: '#059669' }, blocked: { label: 'Blocked', color: '#e11d48' },
};
/** Team suggestions shown when an admin builds a team. */
export const TEAM_IDEAS = ['Development', 'Design', 'Quality assurance', 'Support', 'Sales', 'Human resources', 'Operations', 'Marketing'];
