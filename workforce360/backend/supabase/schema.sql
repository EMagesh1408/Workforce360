-- Workforce360 · Supabase (Postgres) schema
-- Run once in the Supabase dashboard: SQL Editor → New query → paste everything → Run.
-- Security model: Row Level Security is enabled on every table with NO anon/authenticated
-- policies, so the public anon key can read nothing. Only the backend's server-side
-- service_role key (which bypasses RLS by design) can access data. Never expose that key.

create extension if not exists pgcrypto;

-- Teams first (head is wired to users afterwards, to break the users<->teams cycle)
create table if not exists public.teams (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  description text not null default '',
  color       text not null default '#7C3AED',
  head_id     uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.shifts (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  start_time    text not null,
  end_time      text not null,
  break_minutes int  not null default 60,
  grace_minutes int  not null default 10,
  working_days  int[] not null default '{1,2,3,4,5}',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.users (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null,
  email                text not null unique,
  password_hash        text not null,
  role                 text not null default 'employee' check (role in ('admin','team_head','employee')),
  designation          text,
  team_id              uuid references public.teams(id) on delete set null,
  shift_id             uuid references public.shifts(id) on delete set null,
  join_date            text not null,
  active               boolean not null default true,
  must_change_password boolean not null default true,
  token_version        int not null default 0,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- Now that users exist, wire teams.head -> users
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'teams_head_id_fkey') then
    alter table public.teams
      add constraint teams_head_id_fkey
      foreign key (head_id) references public.users(id) on delete set null;
  end if;
end $$;

create table if not exists public.attendance (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.users(id) on delete cascade,
  date             text not null,
  check_in         timestamptz,
  check_out        timestamptz,
  worked_minutes   int not null default 0,
  late_minutes     int not null default 0,
  overtime_minutes int not null default 0,
  status           text not null default 'present' check (status in ('present','late','half_day','absent')),
  source           text not null default 'self' check (source in ('self','lead','admin')),
  marked_by        uuid references public.users(id) on delete set null,
  corrections      jsonb not null default '[]'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, date)
);

create table if not exists public.leaves (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.users(id) on delete cascade,
  type         text not null check (type in ('casual','sick','earned','unpaid')),
  from_date    text not null,
  to_date      text not null,
  half_day     boolean not null default false,
  days         numeric not null,
  reason       text not null,
  status       text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  decided_by   uuid references public.users(id) on delete set null,
  decided_at   timestamptz,
  decision_note text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.work_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users(id) on delete cascade,
  date        text not null,
  assignment  text not null default '',
  assigned_by uuid references public.users(id) on delete set null,
  status      text not null default 'not_started' check (status in ('not_started','in_progress','completed','blocked')),
  comments    jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, date)
);

create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.users(id) on delete cascade,
  type       text not null check (type in ('leave','attendance','instruction','people')),
  title      text not null,
  message    text not null,
  link       text,
  read       boolean not null default false,
  seen       boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.instructions (
  id         uuid primary key default gen_random_uuid(),
  from_id    uuid not null references public.users(id) on delete cascade,
  recipients uuid[] not null default '{}',
  audience   text not null default 'Selected people',
  title      text not null,
  message    text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notices (
  id              uuid primary key default gen_random_uuid(),
  created_by      uuid not null references public.users(id) on delete cascade,
  title           text not null,
  message         text not null,
  priority        text not null default 'info' check (priority in ('info','important','urgent')),
  recipients      uuid[] not null default '{}',
  acknowledged_by uuid[] not null default '{}',
  expires_at      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Security audit trail: sign-ins (ok/failed), sign-outs, password changes/resets.
create table if not exists public.security_events (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.users(id) on delete set null,
  email      text,
  event      text not null,
  ip         text,
  created_at timestamptz not null default now()
);

create index if not exists leaves_user_idx on public.leaves(user_id);
create index if not exists attendance_date_idx on public.attendance(date);
create index if not exists notifications_user_idx on public.notifications(user_id);
create index if not exists notifications_seen_read_idx on public.notifications(seen, read);
create index if not exists work_user_date_idx on public.work_entries(user_id, date);
create index if not exists users_team_idx on public.users(team_id);

-- Lock everything down: RLS on, and deliberately NO policies for anon/authenticated.
-- The backend connects with the service_role key, which bypasses RLS; the browser
-- never talks to Supabase directly and never sees any key.
do $$
declare t text;
begin
  foreach t in array array['teams','shifts','users','attendance','leaves','work_entries','notifications','instructions','notices','security_events']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Keep updated_at honest on every write through PostgREST.
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['teams','shifts','users','attendance','leaves','work_entries','notifications','instructions','notices']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;
