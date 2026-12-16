# Workforce360 — Hosting & Database Guide

Complete step-by-step guide to put Workforce360 online:

```
Browser ──► Vercel (frontend) ──/api proxy──► Render (backend API) ──► Supabase (Postgres database)
```

The browser **never** talks to Supabase directly. Only the backend does, using the secret
`service_role` key. That key lives only in Render's environment variables and your local
`backend/.env` — never in the frontend, never in GitHub.

**Repo layout rule:** push the *contents of this `workforce360` folder* to GitHub so the repo
root contains `backend/`, `frontend/`, and `render.yaml`. Everything below assumes that.

| Piece | Host | Config already in repo |
|---|---|---|
| Database | Supabase (Postgres) | `backend/supabase/schema.sql` |
| Backend API | Render (Node/Express) | `render.yaml` |
| Frontend | Vercel (Vite/React) | `frontend/vercel.json` |

---

## Step 1 — Database on Supabase (10 minutes, once)

1. Go to [supabase.com](https://supabase.com) → sign up → **New project**
   - Name: `workforce360`
   - Region: the one closest to your users (e.g. South Asia / Mumbai)
   - Database password: invent a strong one and save it somewhere safe
   - Wait until the project finishes provisioning (~1–2 minutes)
2. In the dashboard sidebar open **SQL Editor → New query**.
3. Open `backend/supabase/schema.sql` from this folder, copy **the entire file**, paste it into
   the SQL Editor, and click **Run**.
   - This creates all tables (`users`, `teams`, `shifts`, `attendance`, `leaves`,
     `work_entries`, `notifications`, `instructions`, `notices`, `security_events`) with
     indexes, plus Row Level Security lockdown: the public anon key can read **nothing**;
     only the backend's service-role key can access data.
   - Verify: open **Table Editor** — all tables should be listed (empty is correct).
4. Get your two secrets: **Project Settings** (gear icon, bottom-left) → **API**:
   - **Project URL** → this is `SUPABASE_URL`
   - **`service_role` secret key** → this is `SUPABASE_SERVICE_ROLE_KEY`
     (⚠️ *not* the `anon`/`publishable` key — that one is deliberately blocked by RLS)

Keep these two values handy for Step 2.

---

## Step 2 — Backend on Render

### Option A — Blueprint (recommended, config is ready)

1. Push this folder to a GitHub repository.
2. On [render.com](https://render.com) (sign up / log in with GitHub) choose
   **New → Blueprint**, select your repository. Render reads `render.yaml` and creates the
   `workforce360-api` web service automatically (root directory `backend`,
   build `npm install --include=dev && npm run build`, start `npm start`).
3. When prompted for values, fill in:
   - `SUPABASE_URL` — from Step 1.4
   - `SUPABASE_SERVICE_ROLE_KEY` — from Step 1.4
   
   Everything else is preset by `render.yaml`: `JWT_SECRET` is auto-generated for you,
   `COOKIE_SECURE=true`, `TRUST_PROXY=2`, `APP_TIMEZONE=Asia/Kolkata`, `NODE_VERSION=22`.
   Do **not** set `PORT` manually — Render injects it.
4. Click **Deploy**. First build takes a few minutes.
5. Copy your service URL, e.g. `https://workforce360-api.onrender.com`
   (Render may add a suffix if the name was taken — use the exact hostname shown).
6. Verify: open `https://<your-service>.onrender.com/api/health`
   → you should see `{"ok":true}`.

### Option B — Manual web service (alternative)

**New → Web Service** → connect the repo → configure **exactly**:
- Root Directory: `backend`
- Build Command: `npm install --include=dev && npm run build`
- Start Command: `npm install --include=dev && npm run build && npm start`
  (the start command rebuilds on purpose, so `dist/index.js` always exists)
- Environment variables: add the table from Step 2A.3 above.

> ⚠️ **“Cannot find module '…/backend/dist/index.js'”** means the service was created
> without the build command above (or with the wrong Root Directory), so TypeScript never ran.
> Fix: Dashboard → your service → **Settings** → set Root Directory / Build Command /
> Start Command exactly as above → then **Manual Deploy → Clear build cache & deploy**.
> The same applies if the service already exists: update those three fields, clear the
> build cache, and redeploy — or delete the manual service and recreate it via Blueprint.

### Environment variables reference (backend)

| Variable | Where | Value |
|---|---|---|
| `SUPABASE_URL` | Render + local `.env` | Supabase Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Render + local `.env` | service-role secret key |
| `JWT_SECRET` | Render (auto-generated) / local `.env` | 48-byte random hex |
| `COOKIE_SECURE` | Render | `true` (preset) |
| `TRUST_PROXY` | Render | `2` (preset) |
| `APP_TIMEZONE` | Render | `Asia/Kolkata` (preset) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | local `.env` only (for seeding) | your first admin login |

Generate a local JWT secret with:
`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

---

## Step 3 — Create the first admin (seed, once)

The database starts empty by design. Seed creates **only** your admin account — no sample
people/teams. Easiest way (free Render has no shell): run it from your own PC.

1. In `backend/.env` make sure these are set (values from Step 1.4 + your admin login):
   ```
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   ADMIN_NAME=Your Name
   ADMIN_EMAIL=you@company.com
   ADMIN_PASSWORD=a-long-password1
   ```
2. From your PC:
   ```bash
   cd backend
   npm install
   npm run seed
   ```
   Expected output: `Admin created: you@company.com`
   
   *(If the Render plan you are on offers a Shell, you can run the same command there
   with `ADMIN_EMAIL=… ADMIN_PASSWORD=… npm run seed` instead.)*

> Seeding is idempotent: if an admin already exists, the script does nothing and tells you.
> The `.env` file is git-ignored — never commit real keys.

---

## Step 4 — Frontend on Vercel

1. **First edit one line:** in `frontend/vercel.json`, replace the placeholder hostname with
   your real Render URL from Step 2.5:
   ```json
   { "source": "/api/:path*", "destination": "https://workforce360-api.onrender.com/api/:path*" }
   ```
   Commit and push this change to GitHub.
2. On [vercel.com](https://vercel.com) → **Add New → Project** → import the same GitHub repo.
3. Set **Root Directory = `frontend`**. Framework and build settings are already in
   `frontend/vercel.json` (Vite, `npm run build`, output `dist`) — no env vars needed on Vercel.
4. Click **Deploy**.
5. Open your Vercel URL and sign in with the admin from Step 3. ✔️ You're live.

How it works: `vercel.json` rewrites `/api/*` to your Render service, so the browser only
ever talks to your Vercel domain and the login cookie stays first-party (no CORS problems).

---

## Step 5 — Keep the free backend awake (optional but recommended)

Render's free web service sleeps after ~15 minutes without traffic; the first request after
sleep takes 30–60 seconds (the login page tells users this automatically).

Free fix: [uptimerobot.com](https://uptimerobot.com) → **Add New Monitor** →
HTTP(s), keyword/heartbeat check on `https://<your-service>.onrender.com/api/health`
every 5 minutes. (Or upgrade Render to the Starter plan for always-on.)

---

## Step 6 — Verify end-to-end (2 minutes)

- [ ] `https://<render-host>/api/health` returns `{"ok":true}`
- [ ] Vercel site loads and shows the login page
- [ ] Sign in with the seeded admin works
- [ ] **People** page: Create team → add a team head + employee (temporary passwords are shown once — share them privately; each person sets their own password at first sign-in)
- [ ] Employee flow: sign in as employee → check in on Dashboard → appears in admin register
- [ ] Leave flow: employee applies → team head/admin approves → notification bell updates

## Updating the app later

Just push to GitHub — Render and Vercel redeploy automatically. No database migration is
needed unless `backend/supabase/schema.sql` itself changes (then re-run it in the SQL Editor;
it is written to be safe to re-run for table creation).

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Login says “Database is not configured…” | `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` missing or wrong in Render | Dashboard → your service → Environment → re-check both values → redeploy |
| Login returns 500 | Schema not run, or anon key used instead of service-role key | Re-run `schema.sql` in SQL Editor; copy the **service_role** key |
| `Cannot find module '…/backend/dist/index.js'` at startup | Build command / Root Directory wrong on the Render service, so `tsc` never ran | Settings → Root Directory `backend`, Build `npm install --include=dev && npm run build`, Start `npm install --include=dev && npm run build && npm start` → **Clear build cache & deploy** |
| Frontend loads, but API calls return HTML / 404 | `frontend/vercel.json` still has `YOUR-API-NAME` placeholder | Fix hostname to your Render host, push, redeploy Vercel |
| First visit very slow (~1 min), then fine | Free Render sleep/cold start | Step 5 (UptimeRobot) or paid plan |
| Seed says an admin already exists | Correct behaviour — seed runs once | Sign in with that admin; create everyone else in the app |
| Seed creates nothing / errors on connection | Local `.env` Supabase values differ from Render's | Use the exact same Project URL + service key in both places |
| constantly signed out | Opening the raw Render URL over http (secure cookie) | Always use the Vercel HTTPS URL |
| “That email is already in use” when adding people | Duplicate account in Supabase | Find the person in People tab / Table Editor; edit or deactivate |

**Render logs:** Dashboard → your service → **Logs** — if something 500s, the answer is there.
**Vercel logs:** Project → Deployments → click a deployment → Function/Build logs.

## Security checklist

- [ ] `service_role` key exists **only** in Render env vars + your local `backend/.env`
- [ ] Never commit `.env` (already git-ignored) and never paste keys into frontend code or issues
- [ ] RLS stays enabled with no public policies (default from `schema.sql`) — do not add anon policies
- [ ] Admin password is long + unique; rotate it via the app's Change Password after first sign-in if needed
- [ ] Sign-in/sign-out/password events are recorded in the `security_events` table (Supabase Table Editor)
