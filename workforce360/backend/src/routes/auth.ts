import { Router, type Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { bumpTokenVersion, logSecurity, updateUser, userByEmail, userById } from '../db.js';
import { clearSession, requireAuth, setSession } from '../middleware/auth.js';
import { HttpError, parse, password } from '../utils/http.js';
import { headedTeam } from '../utils/scope.js';
import { shiftFor } from '../utils/time.js';
import { config } from '../config.js';
import type { AppUser } from '../types.js';

export const authRouter = Router();
// There is deliberately no register route: accounts are created by an admin or team head.

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  validate: { forwardedHeader: false },
  message: { message: 'Too many attempts. Try again in 15 minutes' },
});

// Compared against when the email is unknown, so both cases take the same time.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

async function profile(user: AppUser) {
  const [team, shift] = await Promise.all([headedTeam(user), shiftFor(user)]);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    designation: user.designation,
    mustChangePassword: user.mustChangePassword,
    canApproveLeave: user.role === 'team_head' || user.role === 'admin',
    headedTeam: team ? { id: team.id, name: team.name } : null,
    shift: { name: shift.name, startTime: shift.startTime, endTime: shift.endTime },
    timezone: config.timezone,
  };
}

const clientIp = (req: Request) => req.ip ?? null;

authRouter.post('/login', loginLimiter, async (req, res) => {
  const body = parse(z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().max(72) }), req.body);
  const found = await userByEmail(body.email, true);
  const ok = await bcrypt.compare(body.password, found?.passwordHash ?? DUMMY_HASH);
  if (!found || !ok || !found.active) {
    logSecurity('login_failed', { userId: found?.id ?? null, email: body.email, ip: clientIp(req) });
    throw new HttpError(401, 'Email or password is incorrect');
  }
  setSession(res, found);
  logSecurity('login_success', { userId: found.id, email: found.email, ip: clientIp(req) });
  res.json({ user: await profile(found) });
});

authRouter.post('/logout', requireAuth, async (req, res) => {
  // Audit the real user and bump token_version, so a copied cookie stops
  // working immediately instead of staying valid for its whole lifetime.
  // (requireAuth only — a must-change-password user can still sign out;
  // an already-expired session 401s here and the client proceeds anyway.)
  await bumpTokenVersion(req.user.id);
  logSecurity('logout', { userId: req.user.id, email: req.user.email, ip: clientIp(req) });
  clearSession(res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  res.json({ user: await profile(req.user) });
});

authRouter.post('/change-password', requireAuth, loginLimiter, async (req, res) => {
  const body = parse(z.object({ currentPassword: z.string().max(72), newPassword: password }), req.body);
  const user = (await userById(req.user.id, true))!;
  if (!(await bcrypt.compare(body.currentPassword, user.passwordHash ?? ''))) {
    throw new HttpError(400, 'Current password is incorrect');
  }
  if (body.currentPassword === body.newPassword) throw new HttpError(400, 'Choose a different password');
  await updateUser(user.id, {
    passwordHash: await bcrypt.hash(body.newPassword, 12),
    mustChangePassword: false,
  });
  // Atomic $inc (not read+1) so a racing reset cannot be lost; signs out other devices.
  const updated = (await bumpTokenVersion(user.id)) ?? (await userById(user.id))!;
  logSecurity('password_changed', { userId: user.id, email: user.email, ip: clientIp(req) });
  setSession(res, updated!);
  res.json({ user: await profile(updated!) });
});
