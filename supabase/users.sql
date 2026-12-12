-- Elisha: personal logins, roles and the activity log.
-- Safe to run more than once. Run it in Supabase → SQL Editor.

create table if not exists app_users (
  id                bigint generated always as identity primary key,
  email             text not null unique,
  name              text not null,
  role              text not null check (role in ('owner','manager','accounts','staff','viewer')),
  status            text not null default 'invited' check (status in ('invited','active','disabled')),
  password_hash     text,
  token_hash        text,          -- one-time invite / reset link (sha256, never the raw token)
  token_expires_at  timestamptz,
  last_login_at     timestamptz,
  created_at        timestamptz not null default now()
);

create table if not exists activity_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor       text not null,       -- who did it (name / email, or "Owner (passcode)")
  action      text not null,       -- login, invite, role_change, approve, ...
  detail      text
);
create index if not exists activity_log_at_idx on activity_log (at desc);

-- Only the server (service_role) may touch these. No public policies.
alter table app_users    enable row level security;
alter table activity_log enable row level security;
