import { mongoConfigured } from '../config.js';
import { connectDB, disconnectDB, updateUserAndBumpToken, userByEmail } from '../db.js';
import { password as passwordRule } from '../utils/http.js';
import { hashPassword } from '../utils/password.js';

// Recovery for a locked-out admin. Run on the server: it sets the password for ADMIN_EMAIL to ADMIN_PASSWORD.
if (!mongoConfigured) {
  console.error('Set MONGODB_URI in backend/.env first (see README → MongoDB setup).');
  process.exit(1);
}
await connectDB();
const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const check = passwordRule.safeParse(process.env.ADMIN_PASSWORD || '');
if (!email || !check.success) {
  console.error('Set ADMIN_EMAIL (the admin to recover) and a new ADMIN_PASSWORD (10+ characters, letters and numbers) in backend/.env');
  await disconnectDB();
  process.exit(1);
}
const user = await userByEmail(email);
if (!user || user.role !== 'admin') {
  console.error(`No admin account found for ${email}`);
  await disconnectDB();
  process.exit(1);
}
// Atomic password write + token_version increment (signs the admin out everywhere).
await updateUserAndBumpToken(user.id, {
  passwordHash: await hashPassword(check.data),
  active: true,
  mustChangePassword: false,
});
console.log(`Password reset for ${email}. Sign in with the new ADMIN_PASSWORD.`);
await disconnectDB();
