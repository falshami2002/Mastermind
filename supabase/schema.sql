-- Run this in the Supabase SQL editor after creating a project.
-- Tables + Realtime + repair trigger.
-- Authorization: Next.js checks the cookie user, then calls service-role RPCs
-- with that user id (p_user_id). RPCs provide locks + single-transaction writes.
-- Safe to re-run: uses IF NOT EXISTS / CREATE OR REPLACE / drop-then-create.
-- Then run supabase/match-schema.sql for matches, question bank, and match RPCs.

create extension if not exists "pgcrypto";

-- Data API stays on for service-role PostgREST. New public objects must not
-- auto-grant to anon/authenticated; each table/function grants explicitly.
-- PUBLIC EXECUTE on functions is a global Postgres default, so revoke it
-- without IN SCHEMA. Per-schema REVOKE cannot remove a global grant.
alter default privileges for role postgres
  revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges for role postgres in schema public
  grant execute on functions to service_role;

-- Friend lobbies are 1v1.
alter table if exists public.lobbies
  alter column max_players set default 2;

create table if not exists public.lobbies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_name text not null,
  status text not null default 'open'
    check (status in ('open', 'full', 'in_progress', 'closed')),
  max_players integer not null default 2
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

-- Stable browser identity for session restore + leave.
alter table public.lobby_players
  add column if not exists client_id uuid;

-- Prefer case-insensitive uniqueness over exact-case unique(lobby_id, display_name).
alter table public.lobby_players
  drop constraint if exists lobby_players_lobby_id_display_name_key;

create unique index if not exists lobby_players_lobby_id_lower_name_idx
  on public.lobby_players (lobby_id, lower(display_name));

drop index if exists public.lobby_players_lobby_id_client_id_idx;
create unique index lobby_players_lobby_id_client_id_idx
  on public.lobby_players (lobby_id, client_id);

alter table public.lobby_players
  alter column client_id set default gen_random_uuid();
alter table public.lobby_players
  alter column client_id set not null;

-- Bind seats to Supabase Auth users (create/join/leave require a signed-in JWT).
alter table public.lobby_players
  add column if not exists user_id uuid references auth.users (id) on delete cascade;

drop index if exists public.lobby_players_lobby_id_user_id_idx;
create unique index lobby_players_lobby_id_user_id_idx
  on public.lobby_players (lobby_id, user_id);

alter table public.lobby_players
  alter column user_id set not null;

-- One Auth user may hold only one seat across all lobbies.
drop index if exists public.lobby_players_user_id_uidx;
create unique index lobby_players_user_id_uidx
  on public.lobby_players (user_id);

create index if not exists lobby_players_lobby_id_idx
  on public.lobby_players (lobby_id);

-- Repair lobby after seats disappear outside leave_lobby (e.g. auth.users cascade).
create or replace function public._repair_lobby(p_lobby_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lobby public.lobbies%rowtype;
  v_count integer;
  v_host public.lobby_players%rowtype;
begin
  if p_lobby_id is null then
    return;
  end if;

  select * into v_lobby
  from public.lobbies
  where id = p_lobby_id
  for update;

  if not found or v_lobby.status = 'closed' then
    return;
  end if;

  select count(*) into v_count
  from public.lobby_players
  where lobby_id = p_lobby_id;

  if v_count = 0 then
    update public.lobbies
    set status = 'closed'
    where id = p_lobby_id;
    return;
  end if;

  select * into v_host
  from public.lobby_players
  where lobby_id = p_lobby_id
    and is_host = true
  order by joined_at asc
  limit 1;

  if not found then
    select * into v_host
    from public.lobby_players
    where lobby_id = p_lobby_id
    order by joined_at asc
    limit 1;
  end if;

  update public.lobby_players
  set is_host = (id = v_host.id)
  where lobby_id = p_lobby_id;

  update public.lobbies
  set host_name = v_host.display_name,
      status = case
        when status = 'full' and v_count < max_players then 'open'
        else status
      end
  where id = p_lobby_id;
end;
$$;

create or replace function public._lobby_players_after_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._repair_lobby(old.lobby_id);
  return old;
end;
$$;

drop trigger if exists lobby_players_after_delete on public.lobby_players;
create trigger lobby_players_after_delete
  after delete on public.lobby_players
  for each row
  execute function public._lobby_players_after_delete();

-- Lobby wakes use Realtime broadcast + API refresh so WAL rows with
-- client_id / user_id are not published to browsers.
alter table public.lobbies replica identity full;
alter table public.lobby_players replica identity full;

do $$
begin
  begin
    alter publication supabase_realtime drop table public.lobbies;
  exception
    when undefined_object then null;
    when others then null;
  end;
  begin
    alter publication supabase_realtime drop table public.lobby_players;
  exception
    when undefined_object then null;
    when others then null;
  end;
end $$;

-- Seated SELECT policies stay as defense in depth. Lobby wakes are broadcast-only,
-- so client roles get no table grants; Next.js reads with the service role.
alter table public.lobbies enable row level security;
alter table public.lobby_players enable row level security;

create or replace function public.is_lobby_member(p_lobby_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.lobby_players
    where lobby_id = p_lobby_id
      and user_id = auth.uid()
  );
$$;

revoke all on function public.is_lobby_member(uuid) from public, anon;
grant execute on function public.is_lobby_member(uuid) to authenticated, service_role;

drop policy if exists "lobbies_select" on public.lobbies;
create policy "lobbies_select" on public.lobbies
  for select
  to authenticated
  using (public.is_lobby_member(id));

drop policy if exists "lobbies_insert" on public.lobbies;
drop policy if exists "lobbies_update" on public.lobbies;
drop policy if exists "lobby_players_select" on public.lobby_players;
drop policy if exists "lobby_players_insert" on public.lobby_players;
drop policy if exists "lobby_players_delete" on public.lobby_players;

create policy "lobby_players_select" on public.lobby_players
  for select
  to authenticated
  using (public.is_lobby_member(lobby_id));

-- New Supabase projects do not auto-grant public tables to the Data API roles.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on table public.lobbies to service_role;
grant select, insert, update, delete on table public.lobby_players to service_role;
revoke all on table public.lobbies from public, anon, authenticated;
revoke all on table public.lobby_players from public, anon, authenticated;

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

create or replace function public._lobby_payload(
  p_lobby public.lobbies,
  p_viewer_client_id uuid default null
)
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'id', p_lobby.id,
    'code', p_lobby.code,
    'host_name', p_lobby.host_name,
    'status', p_lobby.status,
    'max_players', p_lobby.max_players,
    'created_at', p_lobby.created_at,
    'your_player_id', (
      select p.id
      from public.lobby_players p
      where p.lobby_id = p_lobby.id
        and (
          (p_viewer_client_id is not null and p.client_id = p_viewer_client_id)
          or (auth.uid() is not null and p.user_id = auth.uid())
        )
      limit 1
    ),
    'players', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'lobby_id', p.lobby_id,
            'display_name', p.display_name,
            'is_host', p.is_host,
            'joined_at', p.joined_at,
            'client_id', null
          )
          order by p.joined_at
        ),
        '[]'::jsonb
      )
      from public.lobby_players p
      where p.lobby_id = p_lobby.id
    )
  );
$$;

drop function if exists public.create_lobby(text, integer);
drop function if exists public.create_lobby(text, integer, uuid);
drop function if exists public.create_lobby(uuid, text, integer, uuid);
drop function if exists public.join_lobby_by_code(text, text);
drop function if exists public.join_lobby_by_code(text, text, uuid);
drop function if exists public.join_lobby_by_code(uuid, text, text, uuid);
drop function if exists public.leave_lobby(uuid, uuid);
drop function if exists public.leave_lobby(uuid, uuid, uuid);
drop function if exists public.my_active_lobby();
drop function if exists public.my_active_lobby(uuid);

-- Drop every seat for this Auth user except an optional lobby (create/join reuse).
-- Internal only — execute revoked from API roles below.
-- Locks affected lobbies in id order so delete→_repair_lobby cannot deadlock
-- with another join that already holds a different lobby lock.
create or replace function public._leave_user_lobbies(
  p_user_id uuid,
  p_except_lobby_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  if p_user_id is null then
    return;
  end if;

  -- Serialize leave+create/join for this Auth user (blocks overlapping double seats).
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  -- Stable lock order before seat deletes (repair also FOR UPDATEs these rows).
  perform 1
  from public.lobbies l
  where l.id in (
    select distinct p.lobby_id
    from public.lobby_players p
    where p.user_id = p_user_id
      and (p_except_lobby_id is null or p.lobby_id is distinct from p_except_lobby_id)
  )
  order by l.id
  for update;

  for r in
    select id
    from public.lobby_players
    where user_id = p_user_id
      and (p_except_lobby_id is null or lobby_id is distinct from p_except_lobby_id)
    for update
  loop
    delete from public.lobby_players where id = r.id;
  end loop;
end;
$$;

-- Called by Next.js with the authenticated user id (service role only).
create or replace function public.my_active_lobby(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_player public.lobby_players%rowtype;
  v_lobby public.lobbies%rowtype;
begin
  if p_user_id is null then
    raise exception 'userId is required.' using errcode = '22023';
  end if;

  select p.* into v_player
  from public.lobby_players p
  join public.lobbies l on l.id = p.lobby_id
  where p.user_id = p_user_id
    and l.status is distinct from 'closed'
  order by p.joined_at desc
  limit 1;

  if not found then
    return null;
  end if;

  select * into v_lobby from public.lobbies where id = v_player.lobby_id;
  return public._lobby_payload(v_lobby, v_player.client_id);
end;
$$;

-- Atomic create in one transaction. Next.js authorizes; passes p_user_id.
create or replace function public.create_lobby(
  p_user_id uuid,
  p_display_name text,
  p_max_players integer default 2,
  p_client_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := left(btrim(coalesce(p_display_name, '')), 24);
  v_client_id uuid := coalesce(p_client_id, gen_random_uuid());
  v_lobby public.lobbies%rowtype;
  v_code text;
  v_attempt integer;
begin
  if p_user_id is null then
    raise exception 'userId is required.' using errcode = '22023';
  end if;
  if char_length(v_name) < 2 then
    v_name := 'Guest' || (1000 + floor(random() * 9000)::int)::text;
  end if;
  -- Friend and Find-match lobbies are 1v1.
  p_max_players := 2;

  -- One active seat per Auth user (rolled back if insert fails).
  perform public._leave_user_lobbies(p_user_id);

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

  insert into public.lobby_players (lobby_id, display_name, is_host, client_id, user_id)
  values (v_lobby.id, v_name, true, v_client_id, p_user_id);

  return public._lobby_payload(v_lobby, v_client_id);
end;
$$;

-- Atomic join with lobby row lock. Next.js authorizes; passes p_user_id.
create or replace function public.join_lobby_by_code(
  p_user_id uuid,
  p_code text,
  p_display_name text,
  p_client_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(regexp_replace(btrim(p_code), '[^A-Za-z0-9]', '', 'g'));
  v_name text := left(btrim(coalesce(p_display_name, '')), 24);
  v_client_id uuid := coalesce(p_client_id, gen_random_uuid());
  v_lobby public.lobbies%rowtype;
  v_count integer;
  v_existing public.lobby_players%rowtype;
  v_make_host boolean;
  v_dest_id uuid;
begin
  if p_user_id is null then
    raise exception 'userId is required.' using errcode = '22023';
  end if;
  if char_length(v_code) < 4 then
    raise exception 'Lobby code is required.' using errcode = '22023';
  end if;
  if char_length(v_name) < 2 then
    v_name := 'Guest' || (1000 + floor(random() * 9000)::int)::text;
  end if;

  -- Serialize this user's seat moves before taking lobby locks.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  select id into v_dest_id
  from public.lobbies
  where code = v_code;

  if not found then
    raise exception 'Lobby not found.' using errcode = 'P0002';
  end if;

  -- Lock destination + any lobbies this user is leaving, in id order, so
  -- cross-joins (A→B and B→A) cannot deadlock inside delete→_repair_lobby.
  perform 1
  from public.lobbies l
  where l.id = v_dest_id
     or l.id in (
       select p.lobby_id
       from public.lobby_players p
       where p.user_id = p_user_id
     )
  order by l.id
  for update;

  select * into v_lobby
  from public.lobbies
  where id = v_dest_id;

  if not found then
    raise exception 'Lobby not found.' using errcode = 'P0002';
  end if;

  if v_lobby.status = 'closed' then
    raise exception 'Lobby is closed and cannot be joined.' using errcode = 'P0001';
  end if;

  select * into v_existing
  from public.lobby_players
  where lobby_id = v_lobby.id
    and user_id = p_user_id;

  if found then
    perform public._leave_user_lobbies(p_user_id, v_lobby.id);

    if exists (
      select 1
      from public.lobby_players other
      where other.lobby_id = v_lobby.id
        and other.id <> v_existing.id
        and lower(other.display_name) = lower(v_name)
    ) then
      raise exception 'That display name is already in this lobby.' using errcode = 'P0001';
    end if;

    -- Always refresh client_id so _lobby_payload can resolve your_player_id.
    update public.lobby_players
    set display_name = v_name,
        client_id = v_client_id
    where id = v_existing.id;

    return public._lobby_payload(v_lobby, v_client_id);
  end if;

  if v_lobby.status is distinct from 'open' then
    raise exception 'Lobby is % and cannot be joined.', v_lobby.status using errcode = 'P0001';
  end if;

  select count(*) into v_count
  from public.lobby_players
  where lobby_id = v_lobby.id;

  if v_count >= v_lobby.max_players then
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

  -- Capacity + name checks pass before dropping other seats (same transaction).
  perform public._leave_user_lobbies(p_user_id);

  v_make_host := v_count = 0 or not exists (
    select 1
    from public.lobby_players
    where lobby_id = v_lobby.id
      and is_host
  );

  insert into public.lobby_players (lobby_id, display_name, is_host, client_id, user_id)
  values (v_lobby.id, v_name, v_make_host, v_client_id, p_user_id);

  if v_make_host then
    update public.lobbies
    set host_name = v_name
    where id = v_lobby.id
    returning * into v_lobby;
  end if;

  select count(*) into v_count
  from public.lobby_players
  where lobby_id = v_lobby.id;

  if v_count >= v_lobby.max_players then
    update public.lobbies set status = 'full' where id = v_lobby.id;
    v_lobby.status := 'full';
  end if;

  return public._lobby_payload(v_lobby, v_client_id);
end;
$$;

create or replace function public.leave_lobby(
  p_user_id uuid,
  p_lobby_id uuid,
  p_client_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lobby public.lobbies%rowtype;
  v_player public.lobby_players%rowtype;
begin
  if p_user_id is null then
    raise exception 'userId is required.' using errcode = '22023';
  end if;
  if p_lobby_id is null then
    raise exception 'lobbyId is required.' using errcode = '22023';
  end if;

  select * into v_lobby
  from public.lobbies
  where id = p_lobby_id
  for update;

  if not found then
    raise exception 'Lobby not found.' using errcode = 'P0002';
  end if;

  select * into v_player
  from public.lobby_players
  where lobby_id = p_lobby_id
    and user_id = p_user_id;

  if not found then
    return jsonb_build_object(
      'left', true,
      'lobby', null
    );
  end if;

  delete from public.lobby_players
  where id = v_player.id;

  select * into v_lobby
  from public.lobbies
  where id = p_lobby_id;

  if not found or v_lobby.status = 'closed' then
    return jsonb_build_object(
      'left', true,
      'lobby', null
    );
  end if;

  return jsonb_build_object(
    'left', true,
    'lobby', public._lobby_payload(v_lobby, null)
  );
end;
$$;

-- Service role only — Next.js authorizes the user id before calling.
revoke all on function public.create_lobby(uuid, text, integer, uuid) from public, anon, authenticated;
revoke all on function public.join_lobby_by_code(uuid, text, text, uuid) from public, anon, authenticated;
revoke all on function public.leave_lobby(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.my_active_lobby(uuid) from public, anon, authenticated;
grant execute on function public.create_lobby(uuid, text, integer, uuid) to service_role;
grant execute on function public.join_lobby_by_code(uuid, text, text, uuid) to service_role;
grant execute on function public.leave_lobby(uuid, uuid, uuid) to service_role;
grant execute on function public.my_active_lobby(uuid) to service_role;

-- Internal helpers: not callable via the Data API.
revoke all on function public._leave_user_lobbies(uuid, uuid) from public, anon, authenticated;
revoke all on function public._repair_lobby(uuid) from public, anon, authenticated;
revoke all on function public._lobby_players_after_delete() from public, anon, authenticated;
revoke all on function public._lobby_code(integer) from public, anon, authenticated;
revoke all on function public._lobby_payload(public.lobbies, uuid) from public, anon, authenticated;
grant execute on function public._leave_user_lobbies(uuid, uuid) to service_role;
grant execute on function public._repair_lobby(uuid) to service_role;
grant execute on function public._lobby_players_after_delete() to service_role;
grant execute on function public._lobby_code(integer) to service_role;
grant execute on function public._lobby_payload(public.lobbies, uuid) to service_role;
