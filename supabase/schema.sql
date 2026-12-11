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
  joined_at timestamptz not null default now()
);

-- Prefer case-insensitive uniqueness over exact-case unique(lobby_id, display_name).
alter table public.lobby_players
  drop constraint if exists lobby_players_lobby_id_display_name_key;

create unique index if not exists lobby_players_lobby_id_lower_name_idx
  on public.lobby_players (lobby_id, lower(display_name));

create index if not exists lobby_players_lobby_id_idx
  on public.lobby_players (lobby_id);

-- DELETE payloads need full rows so Realtime filters on lobby_id still match.
alter table public.lobbies replica identity full;
alter table public.lobby_players replica identity full;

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

-- New Supabase projects do not auto-grant public tables to the Data API roles.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on table public.lobbies to anon, authenticated, service_role;
grant select, insert, update, delete on table public.lobby_players to anon, authenticated, service_role;

create or replace function public._lobby_code(length integer default 6)
returns text
language plpgsql
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i integer;
begin
  for i in 1..length loop
    result := result || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return result;
end;
$$;

-- Atomic create: lobby + host player in one transaction.
create or replace function public.create_lobby(
  p_display_name text,
  p_max_players integer default 4
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := left(btrim(p_display_name), 24);
  v_lobby public.lobbies%rowtype;
  v_code text;
  v_attempt integer;
begin
  if char_length(v_name) < 2 then
    raise exception 'displayName must be at least 2 characters.' using errcode = '22023';
  end if;
  if p_max_players is null or p_max_players < 2 or p_max_players > 8 then
    raise exception 'maxPlayers must be an integer between 2 and 8.' using errcode = '22023';
  end if;

  for v_attempt in 1..8 loop
    v_code := public._lobby_code(6);
    begin
      insert into public.lobbies (code, host_name, max_players, status)
      values (v_code, v_name, p_max_players, 'open')
      returning * into v_lobby;
      exit;
    exception
      when unique_violation then
        if v_attempt = 8 then
          raise exception 'Could not allocate a unique lobby code. Try again.';
        end if;
    end;
  end loop;

  insert into public.lobby_players (lobby_id, display_name, is_host)
  values (v_lobby.id, v_name, true);

  return jsonb_build_object(
    'id', v_lobby.id,
    'code', v_lobby.code,
    'host_name', v_lobby.host_name,
    'status', v_lobby.status,
    'max_players', v_lobby.max_players,
    'created_at', v_lobby.created_at,
    'players', (
      select coalesce(jsonb_agg(to_jsonb(p) order by p.joined_at), '[]'::jsonb)
      from public.lobby_players p
      where p.lobby_id = v_lobby.id
    )
  );
end;
$$;

-- Atomic join: lock lobby row, enforce cap + case-insensitive name uniqueness.
create or replace function public.join_lobby_by_code(
  p_code text,
  p_display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(regexp_replace(btrim(p_code), '[^A-Za-z0-9]', '', 'g'));
  v_name text := left(btrim(p_display_name), 24);
  v_lobby public.lobbies%rowtype;
  v_count integer;
begin
  if char_length(v_code) < 4 then
    raise exception 'Lobby code is required.' using errcode = '22023';
  end if;
  if char_length(v_name) < 2 then
    raise exception 'displayName must be at least 2 characters.' using errcode = '22023';
  end if;

  select * into v_lobby
  from public.lobbies
  where code = v_code
  for update;

  if not found then
    raise exception 'Lobby not found.' using errcode = 'P0002';
  end if;

  if v_lobby.status is distinct from 'open' then
    raise exception 'Lobby is % and cannot be joined.', v_lobby.status using errcode = 'P0001';
  end if;

  select count(*) into v_count
  from public.lobby_players
  where lobby_id = v_lobby.id;

  if v_count >= v_lobby.max_players then
    -- Return an error payload instead of RAISE so the status update commits.
    update public.lobbies set status = 'full' where id = v_lobby.id;
    return jsonb_build_object(
      'error', 'Lobby is full.',
      'http_status', 409
    );
  end if;

  if exists (
    select 1
    from public.lobby_players
    where lobby_id = v_lobby.id
      and lower(display_name) = lower(v_name)
  ) then
    raise exception 'That display name is already in this lobby.' using errcode = 'P0001';
  end if;

  insert into public.lobby_players (lobby_id, display_name, is_host)
  values (v_lobby.id, v_name, false);

  select count(*) into v_count
  from public.lobby_players
  where lobby_id = v_lobby.id;

  if v_count >= v_lobby.max_players then
    update public.lobbies set status = 'full' where id = v_lobby.id;
    v_lobby.status := 'full';
  end if;

  return jsonb_build_object(
    'id', v_lobby.id,
    'code', v_lobby.code,
    'host_name', v_lobby.host_name,
    'status', v_lobby.status,
    'max_players', v_lobby.max_players,
    'created_at', v_lobby.created_at,
    'players', (
      select coalesce(jsonb_agg(to_jsonb(p) order by p.joined_at), '[]'::jsonb)
      from public.lobby_players p
      where p.lobby_id = v_lobby.id
    )
  );
end;
$$;

grant execute on function public.create_lobby(text, integer) to anon, authenticated, service_role;
grant execute on function public.join_lobby_by_code(text, text) to anon, authenticated, service_role;
