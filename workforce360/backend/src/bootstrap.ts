import { insertUser, listUsers } from './db.js';
import { password as passwordRule } from './utils/http.js';
import { hashPassword } from './utils/password.js';
import { today } from './utils/time.js';

/**
 * First-run admin bootstrap.
 *
 * When ADMIN_EMAIL / ADMIN_PASSWORD are set in the environment and the
 * database has no admin yet, create that admin on server startup — no seed
 * command to run and no credentials anywhere in code. If any admin already
 * exists (e.g. migrated data), this is a no-op and never touches passwords,
 * so passwords changed in the app stay changed across restarts.
 */
export async function ensureFirstAdmin(): Promise<void> {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  if (!email || !adminPassword) return;
  try {
    if ((await listUsers({ roles: ['admin'] })).length) return;
    if (!passwordRule.safeParse(adminPassword).success) {
      console.error('ADMIN_PASSWORD does not meet the password rule (10+ characters, letters and numbers); skipping first-admin creation.');
      return;
    }
    await insertUser({
      name: process.env.ADMIN_NAME || 'System Admin',
      email,
      role: 'admin',
      passwordHash: await hashPassword(adminPassword),
      joinDate: today(),
      mustChangePassword: false,
    });
    console.log(`First admin created from environment variables: ${email}`);
  } catch (err) {
    // A racing instance may have created it first (unique email index);
    // either way the server should still start and serve logins.
    console.error('First-admin bootstrap failed:', (err as Error).message);
  }
}
