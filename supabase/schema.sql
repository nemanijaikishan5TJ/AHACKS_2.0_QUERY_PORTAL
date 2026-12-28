-- ============================================================================
-- AHACKS 2.0 Query Portal (ATC Club) — Supabase SQL Schema
-- Run this entire script in the Supabase Dashboard → SQL Editor.
-- ============================================================================

-- Enable pgcrypto for gen_random_uuid() (enabled by default on Supabase)
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Tables
-- ----------------------------------------------------------------------------

create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  student_name text not null check (char_length(trim(student_name)) > 0),
  student_email text not null check (char_length(trim(student_email)) > 0),
  category text not null check (
    category in (
      'Registration',
      'Problem Statements',
      'Payment',
      'Venue',
      'General'
    )
  ),
  status text not null default 'open' check (
    status in ('open', 'in-progress', 'resolved')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  sender_role text not null check (sender_role in ('student', 'volunteer')),
  sender_name text not null check (char_length(trim(sender_name)) > 0),
  content text not null check (char_length(trim(content)) > 0),
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. Indexes for fast ticket sorting and chat thread fetches
-- ----------------------------------------------------------------------------

create index if not exists tickets_created_at_idx
  on public.tickets (created_at desc);

create index if not exists tickets_status_idx
  on public.tickets (status);

create index if not exists messages_ticket_id_created_at_idx
  on public.messages (ticket_id, created_at asc);

-- ----------------------------------------------------------------------------
-- 3. Automatic updated_at trigger on tickets & status bump on volunteer reply
-- ----------------------------------------------------------------------------

create or replace function public.handle_new_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.tickets
  set
    updated_at = now(),
    status = case
      when new.sender_role = 'volunteer' and status = 'open' then 'in-progress'
      else status
    end
  where id = new.ticket_id;

  return new;
end;
$$;

drop trigger if exists on_message_inserted on public.messages;
create trigger on_message_inserted
  after insert on public.messages
  for each row
  execute function public.handle_new_message();

-- ----------------------------------------------------------------------------
-- 4. Table-level Grants & Row Level Security (RLS)
-- ----------------------------------------------------------------------------

-- Ensure PostgREST roles have table-level privileges (RLS enforces row rules)
grant usage on schema public to anon, authenticated;
grant select, insert on table public.tickets to anon;
grant select, insert, update, delete on table public.tickets to authenticated;
grant select, insert on table public.messages to anon, authenticated;

alter table public.tickets enable row level security;
alter table public.messages enable row level security;

-- Drop existing policies if re-running this script
drop policy if exists "Allow anyone to create open tickets" on public.tickets;
drop policy if exists "Allow reading tickets" on public.tickets;
drop policy if exists "Allow volunteers to update tickets" on public.tickets;
drop policy if exists "Allow volunteers to delete tickets" on public.tickets;

drop policy if exists "Allow reading messages" on public.messages;
drop policy if exists "Allow students to send messages" on public.messages;
drop policy if exists "Allow volunteers to send messages" on public.messages;

-- TICKETS policies
-- Students (unauthenticated) can create new tickets only with status = 'open'
create policy "Allow anyone to create open tickets"
  on public.tickets
  for insert
  to anon, authenticated
  with check (status = 'open');

-- Required so students can reload their ticket by UUID & subscribe to Realtime,
-- and authenticated volunteers can view the full ticket queue.
create policy "Allow reading tickets"
  on public.tickets
  for select
  to anon, authenticated
  using (true);

-- Only authenticated ATC volunteers can update ticket status (e.g. Mark as Resolved)
create policy "Allow volunteers to update tickets"
  on public.tickets
  for update
  to authenticated
  using (true)
  with check (status in ('open', 'in-progress', 'resolved'));

-- Only authenticated ATC volunteers can delete tickets if needed
create policy "Allow volunteers to delete tickets"
  on public.tickets
  for delete
  to authenticated
  using (true);

-- MESSAGES policies
-- Required for loading thread history and Supabase Realtime INSERT delivery
create policy "Allow reading messages"
  on public.messages
  for select
  to anon, authenticated
  using (true);

-- Unauthenticated students can only insert messages as sender_role = 'student'
create policy "Allow students to send messages"
  on public.messages
  for insert
  to anon
  with check (sender_role = 'student');

-- Authenticated volunteers can insert messages as sender_role = 'volunteer'
create policy "Allow volunteers to send messages"
  on public.messages
  for insert
  to authenticated
  with check (sender_role in ('volunteer', 'student'));

-- ----------------------------------------------------------------------------
-- 5. Enable Supabase Realtime for tickets and messages
-- ----------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'tickets'
  ) then
    alter publication supabase_realtime add table public.tickets;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 6. Volunteer Setup Note (Manual step in Supabase Dashboard):
--    • Go to Authentication → Providers → Email and DISABLE "Allow new users to sign up"
--      so only organizers can add volunteer accounts.
--    • Go to Authentication → Users → "Add user" to create email/password accounts
--      for ATC Club volunteers.
-- ----------------------------------------------------------------------------
