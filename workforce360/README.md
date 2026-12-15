# Workforce360

Attendance and leave management for admins, team heads and employees.
React + TypeScript + Vite + Tailwind (frontend) and Node + Express + Supabase/Postgres (backend).

```
workforce360/
  backend/    Express API, Supabase data layer, security, reports (schema in supabase/schema.sql)
  frontend/   React app
```

You need Node.js 20.19 or newer and a free [Supabase](https://supabase.com) project (step 1 below).

## Supabase setup (5 minutes, once)

1. Create a free project at supabase.com.
2. In the dashboard open **SQL Editor**, paste the whole of `backend/supabase/schema.sql`, and click **Run**. This creates every table with Row Level Security enabled and **no public policies** — the anon key can read nothing; only this backend's service_role key can reach the data.
3. In **Project Settings → API**, copy the **Project URL** and the **service_role secret key**.

## Step 1: Backend, login and roles

```bash
cd backend
npm install
cp .env.example .env
```

Edit `.env`:
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: from the Supabase setup above. The service key is a server secret — never put it in frontend code.
- `JWT_SECRET`: run `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` and paste the result.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD`: your first admin (password 10+ characters, letters and numbers).

Create the admin and start the API:

```bash
npm run seed          # creates the first admin (once)
npm run dev           # API on http://localhost:4000
```

`npm run seed` creates only your admin account. No sample people, teams, shifts or data are added; everyone uses 09:00 to 18:00, Monday to Friday, until you create shifts.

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

**1. Database.** Create a free Supabase project and run `backend/supabase/schema.sql` in its SQL Editor (see *Supabase setup* above). Copy the Project URL and service_role key.

**2. Backend on Render.** Push this folder to GitHub. In Render choose New, Blueprint, and select the repository (it reads `render.yaml`). Fill in:

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Supabase Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role secret key (server only) |

`JWT_SECRET` is generated for you. Then open the service's Shell and run `ADMIN_EMAIL=you@company.com ADMIN_PASSWORD='a-long-password1' npm run seed` once to create the admin (free plans without a Shell can run the seed from your own computer with the same Supabase settings).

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
- Every request re-reads the user from Supabase, so role changes apply at once.
- Role checks run in the backend. A team head's data queries are limited to their own team's user ids in one place (`backend/src/utils/scope.ts`).
- Login is rate limited (10 failures per 15 minutes) plus a global API limiter; Helmet security headers and a 50 KB body limit are on.
- Supabase Row Level Security is enabled with no public policies: the browser never talks to Supabase and only this server's service_role key (kept in `backend/.env`, never shipped to the frontend) can access data.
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
