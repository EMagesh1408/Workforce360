# Workforce360

Attendance and leave management for admins, team heads and employees.
React + TypeScript + Vite + Tailwind (frontend) and Node + Express + MongoDB/Mongoose (backend). The browser never talks to the database directly — only the backend does.

```
workforce360/
  backend/    Express API, MongoDB data layer (models in src/models.ts), security, reports
  frontend/   React app
```

You need Node.js 20.19 or newer and a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster (step 1 below).

## MongoDB setup (5 minutes, once)

1. Create a free Atlas cluster, then **Database → Network Access** add `0.0.0.0/0` (Render has no fixed IP), and **Database → Database Access** create a database user.
2. **Connect → Drivers** and copy the connection string — that is `MONGODB_URI`. Mongoose creates the collections and indexes itself on first use; there is no schema file to run.

Migrating existing data from the old database? Add the old `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` to `backend/.env` as well, then run `npm run migrate:dry-run` to preview counts and `npm run migrate` to import (same ids, relations and password hashes; safe to re-run). See *Deploy* below.

## Step 1: Backend, login and roles

```bash
cd backend
npm install
cp .env.example .env
```

Edit `.env`:
- `MONGODB_URI`: from the MongoDB setup above. It is a server secret — never put it in frontend code.
- `JWT_SECRET`: run `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` and paste the result.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD`: your first admin (password 10+ characters, letters and numbers).

Start the API:

```bash
npm run dev           # API on http://localhost:4000
```

On first start, if the database has no admin yet, the server creates one automatically from `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` (no seed command needed; `npm run seed` still works as a manual alternative). No sample people, teams, shifts or data are added; everyone uses 09:00 to 18:00, Monday to Friday, until you create shifts.

Check it works: open http://localhost:4000/api/health and you should see `{"ok":true}`.

## Step 2: Frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev           # http://localhost:5173
```

Sign in with the admin account. Everything under `/api` is proxied to the backend.

## Step 3: Use it

1. **Admin** opens People and teams:
   - **Create a team** builds everything in one dialog. Step 1: name, description and colour (with quick picks such as Development, Design, Support). Step 2: the team head, chosen from people already added, created on the spot, or left for later. Step 3: members, chosen from existing people and/or typed in as new people (or pasted from a spreadsheet, one person per line).
   - New accounts get a temporary password. A single sheet lists every password once, with Copy all and Download CSV.
   - Each team card lets the admin change the head, move people in or out, add more people (one head per team), edit the name, description and colour, or delete an empty team.
   - The People tab searches and filters by role and team, edits names, emails and designations, resets passwords and deactivates accounts. The Shifts tab creates working shifts.
   - A **team head** sees My team and can add one or several employees at once.
2. **Daily register and work** (on the Admin, Team head and Employee dashboards):
   - Admin sees every person: Name, Team, Date, In/Out time, Leave status, Reason, Total working hours, Work assignment and Comments.
   - A team head sees their team: Name, Date, In/Out time, Leave status, Reason, Work status and Comments.
   - Select a row to open it. Admins and the person's team head can assign work, update its status and comment; the employee can update their own status and comment.
   - Filter by dates, team, name and status. Export the register as CSV, Excel or PDF.
3. **Dashboards**
   - Admin: company totals, team-by-team cards (today, 30-day rate, average hours), 14-day trend, team ranking, leave mix, late arrivals, upcoming leave, and a "Needs your attention" list (teams without a head, heads away so cover is needed, leave waiting over 2 days, missed check-outs, low attendance).
   - Attention board (admin only): post a notice to all team heads, or one team's head. Heads see it on their dashboard and tap "Got it"; the admin sees who has not yet.
   - Team head: their team's roster for today, notices to acknowledge, leave to decide.
   - Employee: check in and out, weekly hours, leave taken.
4. **Marking team attendance** (Attendance > Mark team attendance): pick the team (admin), the date and a method. Quick uses each person's shift times; Detailed lets you set check-in and check-out per person. Choose Present, Half day or Absent for each person.
   - A team head marks their own team (never themselves), up to 7 days back.
   - An admin can mark a team only when its head was not at work that day, or the team has no head.
5. **Leave**
   - An employee's leave is approved or rejected only by their own team head. Admins can see it but not decide it.
   - A team head's leave is decided by an admin.
   - Filter by status, type, team, person and dates.
6. **Instructions**: admins choose Everyone, Team heads, Employees, Admins, One team or One person, and the page shows how many people will be notified. Team heads send to their team or one member.
7. **Reports** show on screen and download as CSV, Excel or PDF.

## Step 4: Deploy (frontend on Vercel, backend on Render)

The database starts empty. `npm run seed` creates only the first admin; there are no sample people, teams, shifts or team heads. The admin builds everything from the People page.

**1. Database.** Create a free MongoDB Atlas cluster (see *MongoDB setup* above) and copy its connection string. If you are migrating from the old Supabase project, run `npm run migrate` in `backend/` once with both databases configured in `.env` — ids and password hashes carry over, so existing users keep signing in with the same passwords.

**2. Backend on Render.** Push this folder to GitHub. In Render choose New, Blueprint, and select the repository (it reads `render.yaml`). Fill in:

| Variable | Value |
| --- | --- |
| `MONGODB_URI` | MongoDB Atlas connection string (server only) |

`JWT_SECRET` is generated for you. For a brand-new database, open the service's Shell and run `ADMIN_EMAIL=you@company.com ADMIN_PASSWORD='a-long-password1' npm run seed` once to create the admin (free plans without a Shell can run the seed from your own computer with the same `MONGODB_URI`).

**4. Frontend on Vercel.** Edit `frontend/vercel.json` and replace `YOUR-API-NAME.onrender.com` with your Render address. Import the repository in Vercel, set the Root Directory to `frontend`, and deploy. Optionally set `VITE_ORG_NAME` to show your organisation's name in the menu.

Vercel forwards `/api` to Render, so the browser only ever talks to one address and the sign-in cookie stays first-party. That is why no CORS setup is needed, and why it keeps working in Safari and Chrome.

**5. Keep it awake.** A free Render service sleeps after about 15 minutes without traffic. While it sleeps, the first visit is slow. Add a free uptime monitor (for example UptimeRobot) that requests `https://YOUR-API-NAME.onrender.com/api/health` every 5 minutes, or use Render's paid Starter plan.

## Notifications and reminders

Notifications are in-app only — no email is sent. Every notification (leave requests and decisions, instructions, team changes) appears on the person's dashboard and in the bell menu, and the browser tab shows the unread count. If something is unseen, a banner on the dashboard reminds the person; dismissing it brings it back after 2 minutes while anything is unseen. Opening the bell counts as seen.

## Many teams

- **Teams** (admin) lists every team with search, filters (no head, low attendance, leave pending) and sorting. Open one for its head, members, today's numbers and its own register.
- **People** is where teams are created and changed: one dialog builds a team, its head and its members, including brand-new accounts.
- A **team head** sees only their own team. Admins see all teams and can mark attendance for any of them.

## Resetting login details

- **Employee or team head forgot their password:** an admin opens People, then Reset password next to their name. A team head can do this for employees in their own team. Generate a temporary password or type one; it is shown once, ends the person's open sessions, and they must choose a new password at sign in.
- **You know your password and want a new one:** use Change password in the left menu.
- **The admin forgot their password:** on the server, set `ADMIN_EMAIL` (the admin to recover) and a new `ADMIN_PASSWORD` in `backend/.env`, then run `npm run reset-admin` in `backend/`. Remove the password from `.env` afterwards.

## How access works

- No sign-up route exists. Accounts are created by an admin or a team head.
- Passwords are hashed with bcrypt (12 rounds). Login uses an httpOnly, SameSite=Strict cookie holding an HS256 JWT pinned to this issuer (8 hours); the token carries a version that password resets and deactivation bump to end sessions instantly.
- Every request re-reads the user from MongoDB, so role changes apply at once.
- Role checks run in the backend. A team head's data queries are limited to their own team's user ids in one place (`backend/src/utils/scope.ts`).
- Login is rate limited (10 failures per 15 minutes) plus a global API limiter; Helmet security headers and a 50 KB body limit are on.
- The browser never talks to MongoDB: only this server can, using `MONGODB_URI` (kept in `backend/.env`, never shipped to the frontend). Login is one indexed lookup by email plus a bcrypt compare, list endpoints keep their row limits and use lean queries, and API responses are gzip-compressed.
- Sign-ins (success and failure), sign-outs and password changes/resets are written to the `security_events` audit table.

## Working hours rules

Break is deducted when time on site exceeds 5 hours. Late means arriving after shift start plus the grace period. Overtime is worked time beyond scheduled hours (all hours on a day off). Under half the scheduled hours is a half day. Night shifts (end earlier than start) are supported. Change these rules in `backend/src/utils/time.ts`.

## Tests

`cd backend && npm test` runs the working-hours rules and the access checks that need no database.

## Known limits

- PDF export uses built-in fonts, so non-Latin names (for example Hindi) will not render in PDFs. CSV and Excel are fine.
- `npm audit` reports advisories inside `exceljs`'s dependencies. They matter only if you let users upload spreadsheets, which this app does not.
- If a team has no head, its employees' leave has nobody to decide it. The dashboard flags this; assign a head.
- There is no email or SMS. The dashboard checks for new notifications every 20 seconds.

## Credits and rights

Designed and developed by Magesh Kumar E.
Copyright (c) Workforce360. All rights reserved by Magesh Kumar E.
The credit appears in the footer of every screen, on the sign-in page and in the page metadata.
