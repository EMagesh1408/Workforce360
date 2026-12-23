import { connectDB, disconnectDB, insertUser, listUsers } from '../db.js';
import { mongoConfigured } from '../config.js';
import { password as passwordRule } from '../utils/http.js';
import { hashPassword } from '../utils/password.js';
import { today } from '../utils/time.js';

if (!mongoConfigured) {
  console.error('Set MONGODB_URI in backend/.env first (see README → MongoDB setup).');
  process.exit(1);
}

await connectDB();

const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || '';

const admins = await listUsers({ roles: ['admin'] });
if (admins.length) {
  console.log('An admin already exists, so none was created.');
} else {
  const check = passwordRule.safeParse(adminPassword);
  if (!email || !check.success) {
    console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (10+ characters, letters and numbers) in backend/.env');
    await disconnectDB();
    process.exit(1);
  }
  await insertUser({
    name: process.env.ADMIN_NAME || 'System Admin',
    email,
    role: 'admin',
    passwordHash: await hashPassword(adminPassword),
    joinDate: today(),
    mustChangePassword: false,
  });
  console.log(`Admin created: ${email}`);
}

console.log('Setup complete. The database holds only the admin account. Sign in, then create teams, shifts and people from the People page.');
await disconnectDB();
