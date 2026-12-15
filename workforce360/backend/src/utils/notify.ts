import { adminIds as dbAdminIds, insertNotifications } from '../db.js';

type Note = { type: 'leave' | 'attendance' | 'instruction' | 'people'; title: string; message: string; link?: string };

export async function notify(userIds: string[], note: Note) {
  await insertNotifications(userIds, note);
}

export async function adminIds(): Promise<string[]> {
  return dbAdminIds();
}
