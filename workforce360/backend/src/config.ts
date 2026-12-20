import 'dotenv/config';
import { IANAZone } from 'luxon';

const secret = process.env.JWT_SECRET ?? '';
if (secret.length < 32) {
  console.error('JWT_SECRET is missing or shorter than 32 characters. Set it in backend/.env');
  process.exit(1);
}
const timezone = process.env.APP_TIMEZONE || 'Asia/Kolkata';
if (!IANAZone.isValidZone(timezone)) {
  console.error(`APP_TIMEZONE "${timezone}" is not a valid time zone`);
  process.exit(1);
}

const int = (v: string | undefined, fallback: number, min = 0) => Math.max(min, Number.isFinite(Number(v)) && v !== undefined && v !== '' ? Number(v) : fallback);

/** MongoDB connection string (server only — never ship it to the browser). */
export const mongodbUri = (process.env.MONGODB_URI || '').trim();
export const mongoConfigured = Boolean(mongodbUri);

export const config = {
  port: Number(process.env.PORT) || 4000,
  jwtSecret: secret,
  timezone,
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  /** Number of proxies in front of the API (Vercel + Render = 2). 0 when running locally. */
  trustProxy: int(process.env.TRUST_PROXY, 0),
  /** Notifications are in-app only: they appear on the dashboard and in the bell menu. */
};
