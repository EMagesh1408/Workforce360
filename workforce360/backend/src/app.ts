import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import { rateLimit } from 'express-rate-limit';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { requireAuth, requirePasswordChanged } from './middleware/auth.js';
import { authRouter } from './routes/auth.js';
import { usersRouter } from './routes/users.js';
import { teamsRouter } from './routes/teams.js';
import { shiftsRouter } from './routes/shifts.js';
import { attendanceRouter } from './routes/attendance.js';
import { leavesRouter } from './routes/leaves.js';
import { instructionsRouter, notificationsRouter } from './routes/notifications.js';
import { workRouter } from './routes/work.js';
import { noticesRouter } from './routes/notices.js';
import { dashboardRouter } from './routes/dashboard.js';
import { reportsRouter } from './routes/reports.js';
import { HttpError } from './utils/http.js';
import { config } from './config.js';

export const app = express();
// Behind Vercel and Render the real visitor address arrives in X-Forwarded-For.
// Render always sits behind a proxy (RENDER env var is injected there), so trust it
// even if TRUST_PROXY was not set on the service — otherwise express-rate-limit
// misidentifies every visitor as the proxy and spams ValidationError logs.
const trustProxy = config.trustProxy || (process.env.RENDER ? 1 : 0);
if (trustProxy) app.set('trust proxy', trustProxy);

// Security headers: CSP, X-Content-Type-Options, frame protection, no-referrer.
// upgrade-insecure-requests would break a plain-http deployment on a local network.
app.use(helmet({
  contentSecurityPolicy: { directives: { upgradeInsecureRequests: config.cookieSecure ? [] : null } },
  referrerPolicy: { policy: 'no-referrer' },
  crossOriginResourcePolicy: { policy: 'same-site' },
}));
app.use(compression());
app.use(express.json({ limit: '50kb' }));
app.use(cookieParser());
// Global brute-force / scraping brake. Login has its own stricter limiter (10/15 min).
app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  // Render also sends the standard Forwarded header, which the default key
  // generator ignores — silence that one validation (X-Forwarded-For is handled
  // via trust proxy above).
  validate: { forwardedHeader: false },
  message: { message: 'Too many requests. Please wait a moment and try again.' },
}));
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

app.get('/api/health', (_req, res) => void res.json({ ok: true }));
app.use('/api/auth', authRouter);

// Everything below needs a signed-in user with a permanent password.
const guard = [requireAuth, requirePasswordChanged];
app.use('/api/users', guard, usersRouter);
app.use('/api/teams', guard, teamsRouter);
app.use('/api/shifts', guard, shiftsRouter);
app.use('/api/attendance', guard, attendanceRouter);
app.use('/api/leaves', guard, leavesRouter);
app.use('/api/notifications', guard, notificationsRouter);
app.use('/api/instructions', guard, instructionsRouter);
app.use('/api/work', guard, workRouter);
app.use('/api/notices', guard, noticesRouter);
app.use('/api/dashboard', guard, dashboardRouter);
app.use('/api/reports', guard, reportsRouter);
app.use('/api', () => {
  throw new HttpError(404, 'Not found');
});

// In production the API also serves the built frontend.
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/dist');
if (existsSync(dist)) {
  app.use(express.static(dist, {
    setHeaders: (res, p) => {
      if (p.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
      else if (p.split(path.sep).includes('assets')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  }));
  app.get('/{*splat}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  // An error mid-stream (e.g. while writing an xlsx/PDF download) cannot be
  // answered with a second JSON body — just end the response.
  if (res.headersSent) return void res.end();
  if (err instanceof HttpError) return void res.status(err.status).json({ message: err.message });
  if (err?.code === 11000) return void res.status(409).json({ message: 'That already exists' });
  if (err?.type === 'entity.parse.failed') return void res.status(400).json({ message: 'Invalid request body' });
  if (err?.type === 'entity.too.large') return void res.status(413).json({ message: 'That request is too large' });
  // Body-parser and friends carry their HTTP status on the error; honour
  // client errors instead of misreporting them as server failures.
  const status = (err as { status?: unknown; statusCode?: unknown })?.status ?? (err as { statusCode?: unknown })?.statusCode;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return void res.status(status).json({ message: (err as Error).message || 'Bad request' });
  }
  console.error(err);
  res.status(500).json({ message: 'Something went wrong on the server' });
};
app.use(onError);
