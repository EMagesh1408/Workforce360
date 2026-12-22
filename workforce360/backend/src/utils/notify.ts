import { adminIds as dbAdminIds, insertNotifications } from '../db.js';

type Note = { type: 'leave' | 'attendance' | 'instruction' | 'people'; title: string; message: string; link?: string };

/**
 * Notifications are best-effort: every caller awaits this AFTER its primary
 * write has committed, so a notification failure must never turn a saved
 * action into a 500 (which formerly made clients retry an already-committed
 * mutation and hit confusing "already handled" errors). Log and move on.
 */
export async function notify(userIds: string[], note: Note) {
  if (!userIds.length) return;
  try {
    await insertNotifications(userIds, note);
  } catch (err) {
    console.error('Notification delivery failed (the main action was saved):', err);
  }
}

export async function adminIds(): Promise<string[]> {
  return dbAdminIds();
}
