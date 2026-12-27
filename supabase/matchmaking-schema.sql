-- Global matchmaking queue (no mode / ping split) + dual mode votes.
-- Run after supabase/schema.sql and supabase/match-schema.sql. Safe to re-run.
--
-- Flow:
--   Find match → votes style → each player votes one mode → play those two.
--   Play a friend → playlist style → pick any number of modes → play in order.
-- If series points tie, sudden-death Buzzer rounds until someone scores.

-- ---------------------------------------------------------------------------
-- Lobby columns for mode voting / two-mode series
-- ---------------------------------------------------------------------------

alter table public.lobbies
  add column if not exists mode_votes jsonb not null default '{}'::jsonb;

alter table public.lobbies
  add column if not exists queued_modes text[] not null default '{}';

alter table public.lobbies
  add column if not exists series_index integer not null default 0;

alter table public.lobbies
  add column if not exists series_scores jsonb not null default '{}'::jsonb;

alter table public.lobbies
  add column if not exists needs_sudden_death boolean not null default false;

alter table public.lobbies
  add column if not exists series_style text not null default 'playlist';

alter table public.lobbies
  drop constraint if exists lobbies_series_style_check;
alter table public.lobbies
  add constraint lobbies_series_style_check
  check (series_style in ('votes', 'playlist'));

comment on column public.lobbies.mode_votes is
  'Map of lobby_player.id → game mode id (queue / votes style only).';
comment on column public.lobbies.queued_modes is
  'Ordered modes for the series (votes: two join-order votes; playlist: host picks any count).';
comment on column public.lobbies.series_index is
  'How many series matches have been started (modes, then sudden death).';
comment on column public.lobbies.series_scores is
  'Cumulative points by lobby_player.id across the current series.';
comment on column public.lobbies.needs_sudden_death is
  'True while series points are tied — play Buzzer sudden death until someone scores.';
comment on column public.lobbies.series_style is
  'votes = Find match dual votes; playlist = Play a friend multi-mode pick.';

-- ---------------------------------------------------------------------------
-- Matchmaking queue
-- ---------------------------------------------------------------------------

create table if not exists public.matchmaking_queue (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  client_id uuid not null,
  created_at timestamptz not null default now()
);

create index if not exists matchmaking_queue_created_at_idx
  on public.matchmaking_queue (created_at asc);

alter table public.matchmaking_queue enable row level security;
alter table public.matchmaking_queue replica identity full;

revoke all on table public.matchmaking_queue from public, anon, authenticated;
grant select, insert, update, delete on table public.matchmaking_queue to service_role;
-- Authenticated may SELECT only their own waiting row (Realtime wake on DELETE).
grant select on table public.matchmaking_queue to authenticated;

drop policy if exists matchmaking_queue_select_own on public.matchmaking_queue;
create policy matchmaking_queue_select_own on public.matchmaking_queue
  for select to authenticated
  using (auth.uid() = user_id);

do $$
begin
  alter publication supabase_realtime add table public.matchmaking_queue;
exception
  when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------------
-- Lobby payload includes vote / series fields
-- ---------------------------------------------------------------------------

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
    'mode_votes', coalesce(p_lobby.mode_votes, '{}'::jsonb),
    'queued_modes', to_jsonb(coalesce(p_lobby.queued_modes, '{}'::text[])),
    'series_index', coalesce(p_lobby.series_index, 0),
    'series_scores', coalesce(p_lobby.series_scores, '{}'::jsonb),
    'needs_sudden_death', coalesce(p_lobby.needs_sudden_death, false),
    'series_style', coalesce(p_lobby.series_style, 'playlist'),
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

-- Clear votes when the roster is no longer a full 1v1 pair.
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
    set status = 'closed',
        mode_votes = '{}'::jsonb,
        queued_modes = '{}'::text[],
        series_index = 0,
        series_scores = '{}'::jsonb,
        needs_sudden_death = false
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
      end,
      mode_votes = case
        when v_count <> 2 then '{}'::jsonb
        else mode_votes
      end,
      queued_modes = case
        when v_count <> 2 then '{}'::text[]
        else queued_modes
      end,
      series_index = case
        when v_count <> 2 then 0
        else series_index
      end,
      series_scores = case
        when v_count <> 2 then '{}'::jsonb
        else series_scores
      end,
      needs_sudden_death = case
        when v_count <> 2 then false
        else needs_sudden_death
      end
  where id = p_lobby_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Matchmaking RPCs
-- ---------------------------------------------------------------------------

create or replace function public.enqueue_matchmaking(
  p_user_id uuid,
  p_display_name text,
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
  v_partner public.matchmaking_queue%rowtype;
  v_lobby public.lobbies%rowtype;
  v_existing jsonb;
  v_code text;
  v_attempt integer;
begin
  if p_user_id is null then
    raise exception 'userId is required.' using errcode = '22023';
  end if;
  if char_length(v_name) < 2 then
    v_name := 'Guest' || (1000 + floor(random() * 9000)::int)::text;
  end if;

  -- Already seated (partner matched us while we were waiting) — do not leave.
  v_existing := public.my_active_lobby(p_user_id);
  if v_existing is not null then
    delete from public.matchmaking_queue where user_id = p_user_id;
    return jsonb_build_object(
      'matched', true,
      'waiting', false,
      'lobby', v_existing
    );
  end if;

  -- Serialize enqueue so two concurrent waiters cannot both miss each other.
  perform pg_advisory_xact_lock(hashtextextended('matchmaking_queue', 0));

  -- Re-check after the lock in case a partner seated us mid-flight.
  v_existing := public.my_active_lobby(p_user_id);
  if v_existing is not null then
    delete from public.matchmaking_queue where user_id = p_user_id;
    return jsonb_build_object(
      'matched', true,
      'waiting', false,
      'lobby', v_existing
    );
  end if;

  delete from public.matchmaking_queue where user_id = p_user_id;
  perform public._leave_user_lobbies(p_user_id);

  select *
  into v_partner
  from public.matchmaking_queue
  order by created_at asc
  for update
  limit 1;

  if found then
    delete from public.matchmaking_queue where user_id = v_partner.user_id;
    perform public._leave_user_lobbies(v_partner.user_id);

    for v_attempt in 1..8 loop
      v_code := public._lobby_code(6);
      begin
        insert into public.lobbies (code, host_name, max_players, status, series_style)
        values (v_code, v_partner.display_name, 2, 'open', 'votes')
        returning * into v_lobby;
        exit;
      exception
        when unique_violation then
          if v_attempt = 8 then
            raise exception 'Could not allocate a unique lobby code. Try again.';
          end if;
      end;
    end loop;

    if lower(v_name) = lower(v_partner.display_name) then
      -- Put the waiting partner back; caller must pick a different name.
      insert into public.matchmaking_queue (user_id, display_name, client_id, created_at)
      values (
        v_partner.user_id,
        v_partner.display_name,
        v_partner.client_id,
        v_partner.created_at
      );
      delete from public.lobbies where id = v_lobby.id;
      raise exception 'That display name is already taken. Pick another.'
        using errcode = 'P0001';
    end if;

    insert into public.lobby_players (lobby_id, display_name, is_host, client_id, user_id)
    values
      (v_lobby.id, v_partner.display_name, true, v_partner.client_id, v_partner.user_id),
      (v_lobby.id, v_name, false, v_client_id, p_user_id);

    update public.lobbies
    set status = 'full'
    where id = v_lobby.id
    returning * into v_lobby;

    return jsonb_build_object(
      'matched', true,
      'waiting', false,
      'lobby', public._lobby_payload(v_lobby, v_client_id)
    );
  end if;

  insert into public.matchmaking_queue (user_id, display_name, client_id)
  values (p_user_id, v_name, v_client_id);

  return jsonb_build_object(
    'matched', false,
    'waiting', true,
    'lobby', null
  );
end;
$$;

create or replace function public.cancel_matchmaking(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user_id is null then
    raise exception 'userId is required.' using errcode = '22023';
  end if;

  delete from public.matchmaking_queue where user_id = p_user_id;

  return jsonb_build_object('waiting', false);
end;
$$;

create or replace function public.get_matchmaking_status(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_waiting boolean;
  v_lobby jsonb;
begin
  if p_user_id is null then
    raise exception 'userId is required.' using errcode = '22023';
  end if;

  -- Same lock as enqueue so lobby vs queue cannot tear mid-match.
  perform pg_advisory_xact_lock(hashtextextended('matchmaking_queue', 0));

  v_lobby := public.my_active_lobby(p_user_id);
  if v_lobby is not null then
    delete from public.matchmaking_queue where user_id = p_user_id;
    return jsonb_build_object(
      'waiting', false,
      'matched', true,
      'lobby', v_lobby
    );
  end if;

  select exists (
    select 1 from public.matchmaking_queue where user_id = p_user_id
  ) into v_waiting;

  return jsonb_build_object(
    'waiting', v_waiting,
    'matched', false,
    'lobby', null
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Mode votes → two-mode series (+ sudden death on points tie)
-- ---------------------------------------------------------------------------

create or replace function public._series_points_tied(p_lobby_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_scores jsonb;
  v_a uuid;
  v_b uuid;
  v_sa integer;
  v_sb integer;
begin
  select series_scores into v_scores
  from public.lobbies
  where id = p_lobby_id;

  select id into v_a
  from public.lobby_players
  where lobby_id = p_lobby_id
  order by joined_at asc
  limit 1;

  select id into v_b
  from public.lobby_players
  where lobby_id = p_lobby_id
    and id is distinct from v_a
  order by joined_at asc
  limit 1;

  if v_a is null or v_b is null then
    return false;
  end if;

  v_sa := coalesce((v_scores ->> v_a::text)::int, 0);
  v_sb := coalesce((v_scores ->> v_b::text)::int, 0);
  return v_sa = v_sb;
end;
$$;

-- Called from match-schema when a match finishes (normal or forfeit).
create or replace function public._after_match_finished(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_lobby public.lobbies%rowtype;
  v_scores jsonb;
  r record;
  v_key text;
  v_prev integer;
  v_tied boolean := false;
  v_a uuid;
  v_b uuid;
  v_sa integer;
  v_sb integer;
begin
  if p_match_id is null then
    return;
  end if;

  select * into v_match from public.matches where id = p_match_id;
  if not found or v_match.status is distinct from 'finished' then
    return;
  end if;

  select * into v_lobby
  from public.lobbies
  where id = v_match.lobby_id
  for update;

  if not found then
    return;
  end if;

  -- Only accumulate for lobbies that are running a mode series.
  if coalesce(array_length(v_lobby.queued_modes, 1), 0) < 1
     and not coalesce(v_lobby.needs_sudden_death, false)
     and coalesce(v_lobby.series_index, 0) = 0 then
    return;
  end if;

  v_scores := coalesce(v_lobby.series_scores, '{}'::jsonb);
  for r in
    select lobby_player_id, score
    from public.match_players
    where match_id = p_match_id
  loop
    v_key := r.lobby_player_id::text;
    v_prev := coalesce((v_scores ->> v_key)::int, 0);
    v_scores := v_scores || jsonb_build_object(v_key, v_prev + coalesce(r.score, 0));
  end loop;

  -- After the regular series (and any sudden-death rounds), keep SD going
  -- while cumulative points are still tied (e.g. unanswered 0–0 Buzzer).
  if coalesce(array_length(v_lobby.queued_modes, 1), 0) >= 1
     and coalesce(v_lobby.series_index, 0) >= coalesce(array_length(v_lobby.queued_modes, 1), 0)
  then
    select id into v_a
    from public.lobby_players
    where lobby_id = v_lobby.id
    order by joined_at asc
    limit 1;
    select id into v_b
    from public.lobby_players
    where lobby_id = v_lobby.id
      and id is distinct from v_a
    order by joined_at asc
    limit 1;
    v_sa := coalesce((v_scores ->> v_a::text)::int, 0);
    v_sb := coalesce((v_scores ->> v_b::text)::int, 0);
    v_tied := v_a is not null and v_b is not null and v_sa = v_sb;
  else
    v_tied := false;
  end if;

  update public.lobbies
  set series_scores = v_scores,
      needs_sudden_death = v_tied
  where id = v_lobby.id;
end;
$$;

create or replace function public.cast_mode_vote(
  p_user_id uuid,
  p_lobby_id uuid,
  p_mode text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lobby public.lobbies%rowtype;
  v_player public.lobby_players%rowtype;
  v_count integer;
  v_votes jsonb;
  v_queued text[];
  r record;
  v_mode text;
  v_viewer_client uuid;
  v_fresh boolean;
begin
  if p_user_id is null or p_lobby_id is null then
    raise exception 'userId and lobbyId are required.' using errcode = '22023';
  end if;
  if p_mode not in ('lies', 'buzzer', 'what-do-you-know', 'twenty-questions', 'career-paths') then
    raise exception 'Unknown game mode.' using errcode = '22023';
  end if;

  select * into v_lobby
  from public.lobbies
  where id = p_lobby_id
  for update;

  if not found then
    raise exception 'Lobby not found.' using errcode = 'P0002';
  end if;

  if v_lobby.status = 'closed' then
    raise exception 'Lobby is closed.' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.matches m
    where m.lobby_id = p_lobby_id and m.status = 'active'
  ) then
    raise exception 'Cannot change modes while a match is in progress.' using errcode = 'P0001';
  end if;

  if coalesce(v_lobby.series_style, 'playlist') is distinct from 'votes' then
    raise exception 'This lobby uses a mode playlist instead of votes.' using errcode = 'P0001';
  end if;

  if coalesce(v_lobby.needs_sudden_death, false) then
    raise exception 'Series is tied — play sudden death before voting again.' using errcode = 'P0001';
  end if;

  select * into v_player
  from public.lobby_players
  where lobby_id = p_lobby_id
    and user_id = p_user_id;

  if not found then
    raise exception 'You are not in this lobby.' using errcode = '42501';
  end if;

  select count(*) into v_count
  from public.lobby_players
  where lobby_id = p_lobby_id;

  if v_count <> 2 then
    raise exception 'Mode votes need exactly two players.' using errcode = 'P0001';
  end if;

  -- Lock votes once the series has started until it fully completes.
  if coalesce(v_lobby.series_index, 0) > 0
     and coalesce(v_lobby.series_index, 0) < 2 then
    raise exception 'Modes are locked until this series finishes.' using errcode = 'P0001';
  end if;

  v_viewer_client := v_player.client_id;

  -- Fresh voting round after a finished series (no sudden death pending).
  v_fresh := coalesce(v_lobby.series_index, 0) >= 2;

  if v_fresh then
    v_votes := jsonb_build_object(v_player.id::text, p_mode);
    v_queued := '{}'::text[];
    update public.lobbies
    set mode_votes = v_votes,
        queued_modes = v_queued,
        series_index = 0,
        series_scores = '{}'::jsonb,
        needs_sudden_death = false
    where id = p_lobby_id
    returning * into v_lobby;
  else
    v_votes := coalesce(v_lobby.mode_votes, '{}'::jsonb)
      || jsonb_build_object(v_player.id::text, p_mode);

    v_queued := '{}'::text[];
    for r in
      select p.id
      from public.lobby_players p
      where p.lobby_id = p_lobby_id
      order by p.joined_at asc
    loop
      v_mode := v_votes ->> r.id::text;
      if v_mode is null then
        v_queued := '{}'::text[];
        exit;
      end if;
      v_queued := array_append(v_queued, v_mode);
    end loop;

    if coalesce(array_length(v_queued, 1), 0) <> 2 then
      v_queued := '{}'::text[];
    end if;

    update public.lobbies
    set mode_votes = v_votes,
        queued_modes = v_queued,
        series_index = case
          when coalesce(array_length(v_queued, 1), 0) = 2 then 0
          else series_index
        end,
        series_scores = case
          when coalesce(array_length(v_queued, 1), 0) = 2 then '{}'::jsonb
          else series_scores
        end,
        needs_sudden_death = false
    where id = p_lobby_id
    returning * into v_lobby;
  end if;

  return public._lobby_payload(v_lobby, v_viewer_client);
end;
$$;

-- Host starts the next queued mode, or sudden-death Buzzer when tied.
create or replace function public.start_match(
  p_user_id uuid,
  p_lobby_id uuid,
  p_mode text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lobby public.lobbies%rowtype;
  v_host public.lobby_players%rowtype;
  v_count integer;
  v_match public.matches%rowtype;
  v_total integer;
  r record;
  v_seat integer := 0;
  v_first public.question_bank%rowtype;
  v_player_a uuid;
  v_player_b uuid;
  v_mode text;
  v_queue_len integer;
  v_next_index integer;
  v_sudden boolean := false;
  v_payload jsonb;
begin
  if p_user_id is null or p_lobby_id is null then
    raise exception 'userId and lobbyId are required.' using errcode = '22023';
  end if;

  select * into v_lobby
  from public.lobbies
  where id = p_lobby_id
  for update;

  if not found then
    raise exception 'Lobby not found.' using errcode = 'P0002';
  end if;

  if v_lobby.status = 'closed' then
    raise exception 'Lobby is closed.' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.matches m
    where m.lobby_id = p_lobby_id and m.status = 'active'
  ) then
    raise exception 'A match is already in progress for this lobby.' using errcode = 'P0001';
  end if;

  select * into v_host
  from public.lobby_players
  where lobby_id = p_lobby_id
    and user_id = p_user_id
    and is_host = true;

  if not found then
    raise exception 'Only the host can start a match.' using errcode = 'P0001';
  end if;

  select count(*) into v_count
  from public.lobby_players
  where lobby_id = p_lobby_id;

  if v_count < 2 then
    raise exception 'Need two players to start a 1v1 match.' using errcode = 'P0001';
  end if;

  if v_count > 2 then
    raise exception 'Quickplay matches are 1v1 (exactly two seats).' using errcode = 'P0001';
  end if;

  v_sudden := coalesce(v_lobby.needs_sudden_death, false);
  v_queue_len := coalesce(array_length(v_lobby.queued_modes, 1), 0);
  v_next_index := coalesce(v_lobby.series_index, 0);

  if v_sudden then
    v_mode := 'buzzer';
    v_total := 1;
    if p_mode is not null
       and btrim(p_mode) <> ''
       and p_mode is distinct from 'buzzer' then
      raise exception 'Sudden death is a Buzzer question.' using errcode = 'P0001';
    end if;
  else
    if v_queue_len < 1 then
      if coalesce(v_lobby.series_style, 'playlist') = 'votes' then
        raise exception 'Both players must vote for a mode before starting.' using errcode = 'P0001';
      end if;
      raise exception 'Pick at least one mode for the series before starting.' using errcode = 'P0001';
    end if;

    if v_next_index >= v_queue_len then
      raise exception 'Series complete. Set modes again to play another series.' using errcode = 'P0001';
    end if;

    v_mode := v_lobby.queued_modes[v_next_index + 1];
    if v_mode is null then
      raise exception 'Series modes are incomplete.' using errcode = 'P0001';
    end if;

    if p_mode is not null
       and btrim(p_mode) <> ''
       and p_mode is distinct from v_mode then
      raise exception 'Next mode is locked to the series playlist.' using errcode = 'P0001';
    end if;

    if v_mode not in ('lies', 'buzzer', 'what-do-you-know', 'twenty-questions', 'career-paths') then
      raise exception 'Unknown game mode.' using errcode = '22023';
    end if;

    v_total := case v_mode
      when 'buzzer' then 10
      when 'twenty-questions' then 10
      when 'career-paths' then 5
      when 'lies' then 5
      else 5
    end;
  end if;

  select * into v_first
  from public.pick_questions(v_mode, 1)
  limit 1;

  if not found then
    raise exception 'No questions seeded for this mode. Run match-schema.sql seeds.' using errcode = 'P0001';
  end if;

  v_payload := (
    case
      when v_mode = 'career-paths' then
        coalesce(v_first.payload, '{}'::jsonb) || jsonb_build_object('revealed', 0)
      else coalesce(v_first.payload, '{}'::jsonb)
    end
  ) || jsonb_build_object(
    'question_id', v_first.id,
    'used_question_ids', jsonb_build_array(v_first.id)
  );

  if v_sudden then
    v_payload := v_payload || jsonb_build_object('sudden_death', true);
  end if;

  insert into public.matches (
    lobby_id, mode, status, phase, question_index, question_total,
    prompt_text, prompt_payload, answer_key, version
  )
  values (
    p_lobby_id,
    v_mode,
    'active',
    'open',
    0,
    v_total,
    v_first.prompt_text,
    v_payload,
    v_first.answer_key,
    1
  )
  returning * into v_match;

  for r in
    select *
    from public.lobby_players
    where lobby_id = p_lobby_id
    order by joined_at asc
  loop
    insert into public.match_players (
      match_id, lobby_player_id, user_id, display_name, seat, score
    )
    values (v_match.id, r.id, r.user_id, r.display_name, v_seat, 0)
    returning id into v_player_b;
    if v_seat = 0 then
      v_player_a := v_player_b;
    end if;
    v_seat := v_seat + 1;
  end loop;

  if v_mode = 'buzzer' then
    update public.matches
    set prompt_payload = coalesce(prompt_payload, '{}'::jsonb) || jsonb_build_object(
      'words', to_jsonb(string_to_array(trim(both from prompt_text), ' ')),
      'stream_started_at', to_char(timezone('utc', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    ),
        phase_ends_at = now() + (
          greatest(
            1,
            coalesce(array_length(string_to_array(trim(both from prompt_text), ' '), 1), 1)
          ) * 280 + 12000
        ) * interval '1 millisecond'
    where id = v_match.id
    returning * into v_match;
  elsif v_mode = 'career-paths' then
    update public.matches
    set phase_ends_at = now() + interval '20 seconds'
    where id = v_match.id
    returning * into v_match;
  elsif v_mode = 'what-do-you-know' then
    update public.matches
    set phase = 'answering',
        answering_player_id = v_player_a,
        buzz_player_id = v_player_a,
        phase_ends_at = now() + interval '5 seconds',
        prompt_payload = coalesce(prompt_payload, '{}'::jsonb) || jsonb_build_object(
          'lives', jsonb_build_object(v_player_a::text, 3, v_player_b::text, 3),
          'passes', jsonb_build_object(v_player_a::text, 1, v_player_b::text, 1),
          'used_answers', '[]'::jsonb
        )
    where id = v_match.id
    returning * into v_match;
  elsif v_mode = 'twenty-questions' then
    update public.matches
    set phase = 'answering',
        answering_player_id = v_player_a,
        buzz_player_id = v_player_a,
        phase_ends_at = now() + interval '15 seconds',
        prompt_payload = coalesce(prompt_payload, '{}'::jsonb) || jsonb_build_object(
          'battery_player_id', v_player_a
        )
    where id = v_match.id
    returning * into v_match;
  elsif v_mode = 'lies' then
    update public.matches
    set prompt_payload = coalesce(prompt_payload, '{}'::jsonb) || jsonb_build_object(
      'bid', 0
    ),
        phase_ends_at = now() + interval '20 seconds'
    where id = v_match.id
    returning * into v_match;
  end if;

  update public.lobbies
  set status = 'in_progress',
      series_index = case
        when v_sudden then greatest(
          coalesce(series_index, 0),
          coalesce(array_length(queued_modes, 1), 0)
        ) + 1
        else v_next_index + 1
      end
  where id = p_lobby_id;

  return public._match_public_payload(v_match, p_user_id);
end;
$$;


-- Friend invite: host (or seat) picks any number of modes for the series.
create or replace function public.set_series_modes(
  p_user_id uuid,
  p_lobby_id uuid,
  p_modes text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lobby public.lobbies%rowtype;
  v_player public.lobby_players%rowtype;
  v_count integer;
  v_mode text;
  v_clean text[] := '{}'::text[];
  i integer;
begin
  if p_user_id is null or p_lobby_id is null then
    raise exception 'userId and lobbyId are required.' using errcode = '22023';
  end if;

  select * into v_lobby
  from public.lobbies
  where id = p_lobby_id
  for update;

  if not found then
    raise exception 'Lobby not found.' using errcode = 'P0002';
  end if;

  if v_lobby.status = 'closed' then
    raise exception 'Lobby is closed.' using errcode = 'P0001';
  end if;

  if coalesce(v_lobby.series_style, 'playlist') is distinct from 'playlist' then
    raise exception 'This lobby uses mode votes instead of a playlist.' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.matches m
    where m.lobby_id = p_lobby_id and m.status = 'active'
  ) then
    raise exception 'Cannot change modes while a match is in progress.' using errcode = 'P0001';
  end if;

  if coalesce(v_lobby.needs_sudden_death, false) then
    raise exception 'Series is tied — play sudden death before changing modes.' using errcode = 'P0001';
  end if;

  if coalesce(v_lobby.series_index, 0) > 0
     and coalesce(v_lobby.series_index, 0) < coalesce(array_length(v_lobby.queued_modes, 1), 0) then
    raise exception 'Modes are locked until this series finishes.' using errcode = 'P0001';
  end if;

  select * into v_player
  from public.lobby_players
  where lobby_id = p_lobby_id
    and user_id = p_user_id;

  if not found then
    raise exception 'You are not in this lobby.' using errcode = '42501';
  end if;

  select count(*) into v_count
  from public.lobby_players
  where lobby_id = p_lobby_id;

  if v_count <> 2 then
    raise exception 'Mode playlist needs exactly two players.' using errcode = 'P0001';
  end if;

  if p_modes is null or coalesce(array_length(p_modes, 1), 0) < 1 then
    raise exception 'Pick at least one game mode.' using errcode = '22023';
  end if;

  if coalesce(array_length(p_modes, 1), 0) > 12 then
    raise exception 'Too many modes in one series (max 12).' using errcode = '22023';
  end if;

  for i in 1..array_length(p_modes, 1) loop
    v_mode := p_modes[i];
    if v_mode not in ('lies', 'buzzer', 'what-do-you-know', 'twenty-questions', 'career-paths') then
      raise exception 'Unknown game mode.' using errcode = '22023';
    end if;
    v_clean := array_append(v_clean, v_mode);
  end loop;

  update public.lobbies
  set queued_modes = v_clean,
      mode_votes = '{}'::jsonb,
      series_index = 0,
      series_scores = '{}'::jsonb,
      needs_sudden_death = false,
      series_style = 'playlist'
  where id = p_lobby_id
  returning * into v_lobby;

  return public._lobby_payload(v_lobby, v_player.client_id);
end;
$$;

revoke all on function public.enqueue_matchmaking(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.cancel_matchmaking(uuid) from public, anon, authenticated;
revoke all on function public.get_matchmaking_status(uuid) from public, anon, authenticated;
revoke all on function public.cast_mode_vote(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.set_series_modes(uuid, uuid, text[]) from public, anon, authenticated;
revoke all on function public._after_match_finished(uuid) from public, anon, authenticated;
revoke all on function public._series_points_tied(uuid) from public, anon, authenticated;

grant execute on function public.enqueue_matchmaking(uuid, text, uuid) to service_role;
grant execute on function public.cancel_matchmaking(uuid) to service_role;
grant execute on function public.get_matchmaking_status(uuid) to service_role;
grant execute on function public.cast_mode_vote(uuid, uuid, text) to service_role;
grant execute on function public.set_series_modes(uuid, uuid, text[]) to service_role;
grant execute on function public._after_match_finished(uuid) to service_role;
grant execute on function public._series_points_tied(uuid) to service_role;
-- start_match already granted in match-schema.sql; recreate keeps grants on some PG versions:
grant execute on function public.start_match(uuid, uuid, text) to service_role;
