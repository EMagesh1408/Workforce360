# Workforce360 — Hosting & Database Guide

Complete step-by-step guide to put Workforce360 online:

```
Browser ──► Vercel (frontend) ──/api proxy──► Render (backend API) ──► MongoDB Atlas (database)
```

The browser **never** talks to MongoDB directly. Only the backend does, using the secret
`MONGODB_URI` connection string. That lives only in Render's environment variables and your local
`backend/.env` — never in the frontend, never in GitHub.

**Repo layout rule:** push the *contents of this `workforce360` folder* to GitHub so the repo
root contains `backend/`, `frontend/`, and `render.yaml`. Everything below assumes that.

| Piece | Host | Config already in repo |
|---|---|---|
| Database | MongoDB Atlas (Mongoose) | `backend/src/models.ts` (collections/indexes are created by the app) |
| Backend API | Render (Node/Express) | `render.yaml` |
| Frontend | Vercel (Vite/React) | `frontend/vercel.json` |

---

## Step 1 — Database on MongoDB Atlas (10 minutes, once)

1. Go to [mongodb.com/atlas](https://www.mongodb.com/atlas) → sign up → **Create a free cluster**
   - Region: the one closest to your users (e.g. South Asia / Mumbai, `ap-south-1`)
   - Wait until the cluster is ready (~2–3 minutes)
2. **Database Access** → **Add New Database User**: invent a strong username/password and save
   them somewhere safe. (This user is only for the backend.)
3. **Network Access** → **Add IP Address** → **Allow Access from Anywhere** (`0.0.0.0/0`).
   Render's outbound IPs are not fixed; the strong password above is what protects the cluster.
4. **Connect → Drivers** → copy the connection string, e.g.
   `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/workforce360?retryWrites=true&w=majority`
   — that is `MONGODB_URI`. Replace `<user>`/`<password>` if the template shows placeholders,
   and URL-encode special characters in the password (`@` → `%40`, `:` → `%3A`, …).
5. There is **no schema to run**: Mongoose creates the collections (`users`, `teams`,
   `shifts`, `attendance`, `leaves`, `work_entries`, `notifications`, `instructions`,
   `notices`, `security_events`) and their indexes itself on first use.

**Migrating from the old Supabase project instead?** Also note its Project URL and
`service_role` key (Project Settings → API), put them in `backend/.env` as `SUPABASE_URL` /
`SUPABASE_SERVICE_ROLE_KEY`, and after Step 3 run `npm run migrate` in `backend/` — it copies
every row with the same ids, relations and password hashes. Run `npm run migrate:dry-run`
first to preview the counts.

Keep the connection string handy for Step 2.

---

## Step 2 — Backend on Render

### Option A — Blueprint (recommended, config is ready)

1. Push this folder to a GitHub repository.
2. On [render.com](https://render.com) (sign up / log in with GitHub) choose
   **New → Blueprint**, select your repository. Render reads `render.yaml` and creates the
   `workforce360-api` web service automatically (root directory `backend`,
   build `npm install --include=dev && npm run build`, start `npm start`).
3. When prompted for values, fill in:
   - `MONGODB_URI` — from Step 1.4
   - (Existing service? Dashboard → your service → **Environment**: delete the old
     `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`, add `MONGODB_URI`, then redeploy.)
   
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
- Start Command: `npm start`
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
| `MONGODB_URI` | Render + local `.env` | MongoDB Atlas connection string (server only) |
| `JWT_SECRET` | Render (auto-generated) / local `.env` | 48-byte random hex |
| `COOKIE_SECURE` | Render | `true` (preset) |
| `TRUST_PROXY` | Render | `2` (preset) |
| `APP_TIMEZONE` | Render | `Asia/Kolkata` (preset) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | Render + local `.env` | first admin login (auto-created on first start if no admin exists) |

Generate a local JWT secret with:
`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

---

## Step 3 — First admin (automatic on first start)

The database starts empty by design. No seed command is needed: on startup, if the database
has **no admin yet** and these env vars are set, the server creates the admin automatically
(log line: `First admin created from environment variables: you@company.com`). Once any admin
exists it does nothing, and passwords changed in the app are never overwritten. No sample
people/teams are created.

1. Set them in Render → your service → **Environment** (and in your local `backend/.env` when
   running locally):
   ```
   ADMIN_NAME=Your Name
   ADMIN_EMAIL=you@company.com
   ADMIN_PASSWORD=a-long-password1
   ```
   Password rule: 10+ characters, letters and numbers.
2. (Migrating existing data? The migrated admin counts as existing, so nothing is created —
   run `npm run migrate` instead, see Step 1.)
3. Redeploy/restart the service, then sign in with that email + password.
   Afterwards you may remove `ADMIN_PASSWORD` from Render's env vars.
   (`npm run seed` still exists as a manual alternative if you prefer explicit control.)

> The `.env` file is git-ignored — never commit real keys, and never hardcode credentials in code.

---

## Step 4 — Frontend on Vercel

**Prerequisite:** backend deployed and `https://<your-render-host>/api/health` returns
`{"ok":true}` (Step 2). If the backend is down, do that first.

### 4.1 Point the frontend at your backend (one line)

1. On your Render service page, copy the exact hostname from the service URL at the top —
   for example `workforce360-api.onrender.com` (it may have a suffix if the name was taken;
   use the exact host Render shows you).
2. Edit `frontend/vercel.json` line 7 — replace **only the hostname** in the destination:
   ```json
   { "source": "/api/:path*", "destination": "https://workforce360-api.onrender.com/api/:path*" }
   ```
3. Commit and push this change to GitHub. (Vercel builds from GitHub, so this must be pushed
   *before* deploying.)

### 4.2 Import the project into Vercel

1. On [vercel.com](https://vercel.com) sign in with GitHub → **Add New → Project**.
2. Select your `workforce360` repository → **Import** (grant Vercel access if asked).

### 4.3 Configure (this screen matters — especially Root Directory)

| Setting | Value |
|---|---|
| **Root Directory** | `frontend` ← click **Edit** and select the `frontend` folder. This is the #1 mistake: without it Vercel builds the repo root, finds no `package.json`, and fails |
| Framework Preset | Vite (auto-detected from `vercel.json`) |
| Build Command | `npm run build` (from `vercel.json`) |
| Output Directory | `dist` (from `vercel.json`) |
| Install Command | default (`npm install`) |
| **Environment Variables** | **leave empty** — none are needed on Vercel. Never add `MONGODB_URI` here |

Click **Deploy** and wait for “Deployment READY / Successfully deployed”.

### 4.4 Verify it works

1. Open your Production URL (`https://<project>.vercel.app`) — the login page should load.
2. Sign in with the admin from Step 3 → dashboard should load with your data.
3. Optional check: browser **DevTools → Network → `/api/auth/me`** should return `200` JSON
   (it is being proxied to Render — see below).
4. Refresh on a deep link (e.g. reload while on `/people`) — the page should still load
   (the SPA rewrite in `vercel.json` handles this).

### How the connection works

The browser only ever talks to your **Vercel domain**. `vercel.json` rewrites every
`/api/*` request to your Render service, so the login cookie stays first-party and there
are no CORS problems — this is why no API URL or env vars are configured in the frontend.

### Updating the frontend later

Push to GitHub → Vercel redeploys automatically. To redeploy manually:
**Deployments tab → latest deployment → ⋯ → Redeploy**.

### Frontend troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Build fails: “No framework detected” / `package.json` not found | Root Directory is the repo root instead of `frontend` | Project → Settings → General → Root Directory = `frontend` → Redeploy |
| Page loads but login/API returns HTML or 404 | `vercel.json` hostname still `YOUR-API-NAME…` or misspelled | Compare with the exact Render hostname, fix, push, redeploy |
| `502` on login | Render backend sleeping or mid-deploy | Wait ~1 minute, check `https://<render-host>/api/health`, retry (see Step 5 to keep it awake) |
| Refresh on `/people` gives 404 | SPA rewrite missing | Ensure `vercel.json` second rewrite rule is present (it is, by default) |
| Signed out immediately | Opening the raw Render URL instead of the Vercel HTTPS domain | Always use the Vercel domain for the app |

---

## Step 5 — Keep the free backend awake (recommended)

Render's free web service sleeps after ~15 minutes without traffic; the first request after
sleep takes 30–60 seconds (the login page tells users this automatically). This is why this
site feels slower than Vercel-only sites — Vercel doesn't sleep, Render free does.

**Already set up for you:** `.github/workflows/keep-warm.yml` pings
`https://workforce360-qv0j.onrender.com/api/health` every 5 minutes via GitHub Actions
(free, no signup). It starts working as soon as this repo is pushed — check the repo's
**Actions** tab to confirm the “Keep backend awake” workflow is enabled and passing.
While any browser tab is open, the app's own 20-second notification poll also keeps
Render awake.

Alternatives: [uptimerobot.com](https://uptimerobot.com) → **Add New Monitor** → HTTP(s)
check on `https://<your-service>.onrender.com/api/health` every 5 minutes; or upgrade
Render to the Starter plan for always-on with zero cold starts.

---

## Step 6 — Verify end-to-end (2 minutes)

- [ ] `https://<render-host>/api/health` returns `{"ok":true}`
- [ ] Vercel site loads and shows the login page
- [ ] Sign in with the seeded admin works
- [ ] **People** page: Create team → add a team head + employee (temporary passwords are shown once — share them privately; each person sets their own password at first sign-in)
- [ ] Employee flow: sign in as employee → check in on Dashboard → appears in admin register
- [ ] Leave flow: employee applies → team head/admin approves → notification bell updates

## Updating the app later

Just push to GitHub — Render and Vercel redeploy automatically. No database migration step is
needed for ordinary updates: Mongoose creates new collections/indexes itself when the models in
`backend/src/models.ts` change.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Login says “Database is not configured…” | `MONGODB_URI` missing in Render | Dashboard → your service → Environment → set `MONGODB_URI` → redeploy |
| Login returns 500 / server log says “MongoDB connection failed” | Wrong connection string, bad password, or Atlas Network Access blocking Render | Re-copy the string from Atlas **Connect → Drivers**; check the password is URL-encoded; confirm Network Access allows `0.0.0.0/0` |
| `Cannot find module '…/backend/dist/index.js'` at startup | Build command / Root Directory wrong on the Render service, so `tsc` never ran | Settings → Root Directory `backend`, Build `npm install --include=dev && npm run build`, Start `npm start` → **Clear build cache & deploy** |
| Frontend loads, but API calls return HTML / 404 | `frontend/vercel.json` still has `YOUR-API-NAME` placeholder | Fix hostname to your Render host, push, redeploy Vercel |
| First visit very slow (~1 min), then fine | Free Render sleep/cold start | Step 5 (UptimeRobot) or paid plan |
| Seed says an admin already exists | Correct behaviour — seed runs once | Sign in with that admin; create everyone else in the app |
| Seed creates nothing / errors on connection | Local `.env` `MONGODB_URI` differs from Render's | Use the exact same connection string in both places |
| constantly signed out | Opening the raw Render URL over http (secure cookie) | Always use the Vercel HTTPS URL |
| “That email is already in use” when adding people | Duplicate account in MongoDB | Find the person in the People tab; edit or deactivate |

**Render logs:** Dashboard → your service → **Logs** — if something 500s, the answer is there.
**Vercel logs:** Project → Deployments → click a deployment → Function/Build logs.

## Security checklist

- [ ] `MONGODB_URI` exists **only** in Render env vars + your local `backend/.env`
- [ ] Never commit `.env` (already git-ignored) and never paste keys into frontend code or issues
- [ ] Atlas database user has a long unique password; Network Access is `0.0.0.0/0` only because Render has no fixed IP
- [ ] Admin password is long + unique; rotate it via the app's Change Password after first sign-in if needed
- [ ] Sign-in/sign-out/password events are recorded in the `security_events` collection (Atlas → Browse Collections)
