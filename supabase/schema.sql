-- Run this in the Supabase SQL editor after creating a project.
-- Enables lobby create/join + Realtime player list updates.

create extension if not exists "pgcrypto";

create table if not exists public.lobbies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_name text not null,
  status text not null default 'open'
    check (status in ('open', 'full', 'in_progress', 'closed')),
  max_players integer not null default 4
    check (max_players between 2 and 8),
  created_at timestamptz not null default now()
);

create table if not exists public.lobby_players (
  id uuid primary key default gen_random_uuid(),
  lobby_id uuid not null references public.lobbies (id) on delete cascade,
  display_name text not null,
  is_host boolean not null default false,
  joined_at timestamptz not null default now(),
  unique (lobby_id, display_name)
);

create index if not exists lobby_players_lobby_id_idx
  on public.lobby_players (lobby_id);

-- Realtime: add tables to the publication (safe if already present).
do $$
begin
  begin
    alter publication supabase_realtime add table public.lobbies;
  exception
    when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.lobby_players;
  exception
    when duplicate_object then null;
  end;
end $$;

-- Side-project friendly: open read/write via anon key.
-- Tighten with auth.uid() policies once login is wired to Supabase Auth.
alter table public.lobbies enable row level security;
alter table public.lobby_players enable row level security;

drop policy if exists "lobbies_select" on public.lobbies;
create policy "lobbies_select" on public.lobbies
  for select using (true);

drop policy if exists "lobbies_insert" on public.lobbies;
create policy "lobbies_insert" on public.lobbies
  for insert with check (true);

drop policy if exists "lobbies_update" on public.lobbies;
create policy "lobbies_update" on public.lobbies
  for update using (true);

drop policy if exists "lobby_players_select" on public.lobby_players;
create policy "lobby_players_select" on public.lobby_players
  for select using (true);

drop policy if exists "lobby_players_insert" on public.lobby_players;
create policy "lobby_players_insert" on public.lobby_players
  for insert with check (true);

drop policy if exists "lobby_players_delete" on public.lobby_players;
create policy "lobby_players_delete" on public.lobby_players
  for delete using (true);
