-- ============================================================================
-- AHACKS 2.0 Submission Portal (ATC Club) — Supabase SQL Schema
-- Run this script in the Supabase Dashboard → SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Table: public.submissions (exact column specification)
-- ----------------------------------------------------------------------------

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  team_name text not null check (char_length(trim(team_name)) > 0),
  team_leader_name text not null check (char_length(trim(team_leader_name)) > 0),
  team_leader_email text not null check (char_length(trim(team_leader_email)) > 0),
  track text not null check (
    track in ('AI/ML', 'Web & App', 'Cybersecurity', 'Open Innovation')
  ),
  project_title text not null check (char_length(trim(project_title)) > 0),
  tagline text not null check (
    char_length(trim(tagline)) > 0 and char_length(tagline) <= 120
  ),
  description text not null check (char_length(trim(description)) > 0),
  github_url text not null check (github_url ~* '^https?://'),
  demo_video_url text not null check (demo_video_url ~* '^https?://'),
  live_demo_url text check (
    live_demo_url is null or live_demo_url ~* '^https?://'
  ),
  ppt_url text not null check (ppt_url ~* '^https?://'),
  status text not null default 'submitted' check (
    status in ('submitted', 'under-review', 'shortlisted')
  ),
  score integer check (score is null or (score >= 0 and score <= 100)),
  judge_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. Indexes
-- ----------------------------------------------------------------------------

create index if not exists submissions_created_at_idx
  on public.submissions (created_at desc);

create index if not exists submissions_track_idx
  on public.submissions (track);

create index if not exists submissions_status_idx
  on public.submissions (status);

-- ----------------------------------------------------------------------------
-- 3. Table-level Grants & Row Level Security (RLS)
-- ----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;

-- Public teams can insert new submissions and read back only receipt fields
-- (prevents anonymous users from reading emails, scores, or judge notes)
grant insert on table public.submissions to anon;
grant select (id, team_name, project_title, created_at, status)
  on table public.submissions to anon;

-- Authenticated judges/organizers have full access to review and score
grant select, insert, update, delete on table public.submissions to authenticated;

alter table public.submissions enable row level security;

drop policy if exists "Allow public team submissions" on public.submissions;
drop policy if exists "Allow receipt read on submissions" on public.submissions;
drop policy if exists "Allow judges to read all submissions" on public.submissions;
drop policy if exists "Allow judges to update submissions" on public.submissions;
drop policy if exists "Allow judges to delete submissions" on public.submissions;

-- Teams (anon or signed-in) can create submissions only with status = 'submitted'
create policy "Allow public team submissions"
  on public.submissions
  for insert
  to anon, authenticated
  with check (status = 'submitted');

-- Needed so INSERT ... RETURNING id, team_name, project_title, created_at works
-- for anonymous submitters (column-level GRANT above hides sensitive columns)
create policy "Allow receipt read on submissions"
  on public.submissions
  for select
  to anon
  using (true);

-- Judges/organizers can read all columns of every submission
create policy "Allow judges to read all submissions"
  on public.submissions
  for select
  to authenticated
  using (true);

-- Only authenticated judges/organizers can update status, score, judge_notes
create policy "Allow judges to update submissions"
  on public.submissions
  for update
  to authenticated
  using (true)
  with check (status in ('submitted', 'under-review', 'shortlisted'));

-- Only authenticated judges/organizers can delete submissions if needed
create policy "Allow judges to delete submissions"
  on public.submissions
  for delete
  to authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- 4. Enable Supabase Realtime for live judge queue updates
-- ----------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'submissions'
  ) then
    alter publication supabase_realtime add table public.submissions;
  end if;
end $$;
