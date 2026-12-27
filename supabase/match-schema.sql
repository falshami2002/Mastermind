-- Match engine tables + service-role RPCs.
-- Run after supabase/schema.sql (or re-run both). Safe to re-run.

create table if not exists public.question_bank (
  id uuid primary key default gen_random_uuid(),
  mode text not null
    check (mode in ('lies', 'buzzer', 'what-do-you-know', 'twenty-questions', 'career-paths')),
  prompt_text text not null,
  answer_key text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists question_bank_mode_idx on public.question_bank (mode);

-- answer_key lives here. Client Data API roles get no table access; match RPCs are security definer.
alter table public.question_bank enable row level security;
revoke all on table public.question_bank from public, anon, authenticated;
grant select, insert, update, delete on table public.question_bank to service_role;

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  lobby_id uuid not null references public.lobbies (id) on delete cascade,
  mode text not null
    check (mode in ('lies', 'buzzer', 'what-do-you-know', 'twenty-questions', 'career-paths')),
  status text not null default 'active'
    check (status in ('active', 'finished')),
  phase text not null default 'open'
    check (phase in ('prompt', 'open', 'answering', 'steal', 'reveal', 'between', 'finished')),
  question_index integer not null default 0,
  question_total integer not null default 10,
  prompt_text text not null default '',
  prompt_payload jsonb not null default '{}'::jsonb,
  answer_key text not null default '',
  buzz_player_id uuid,
  answering_player_id uuid,
  phase_ends_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists matches_one_active_per_lobby_uidx
  on public.matches (lobby_id)
  where status = 'active';

create index if not exists matches_lobby_id_idx on public.matches (lobby_id);

create table if not exists public.match_players (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  lobby_player_id uuid not null references public.lobby_players (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null,
  seat integer not null check (seat in (0, 1)),
  score integer not null default 0,
  unique (match_id, seat),
  unique (match_id, user_id),
  unique (match_id, lobby_player_id)
);

create index if not exists match_players_match_id_idx on public.match_players (match_id);

-- Clear FKs + finish match BEFORE delete so we never double-update `matches`
-- in one statement (ON DELETE SET NULL + AFTER trigger would conflict).
create or replace function public._finish_match_before_player_leave()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lobby_id uuid;
  v_was_active boolean := false;
begin
  select status = 'active' into v_was_active
  from public.matches
  where id = old.match_id;

  update public.matches
  set buzz_player_id = case
        when buzz_player_id = old.id then null
        else buzz_player_id
      end,
      answering_player_id = case
        when answering_player_id = old.id then null
        else answering_player_id
      end,
      status = case when status = 'active' then 'finished' else status end,
      phase = case when status = 'active' then 'finished' else phase end,
      version = case when status = 'active' then version + 1 else version end,
      updated_at = case when status = 'active' then now() else updated_at end
  where id = old.match_id
  returning lobby_id into v_lobby_id;

  -- Award forfeit while both seats still exist (this row is mid-delete).
  if coalesce(v_was_active, false)
    and to_regprocedure('public.apply_finished_match_stats(uuid,uuid)') is not null
  then
    perform public.apply_finished_match_stats(old.match_id, old.user_id);
  end if;

  if v_lobby_id is not null then
    update public.lobbies
    set status = 'open'
    where id = v_lobby_id
      and status = 'in_progress';
  end if;

  if coalesce(v_was_active, false)
    and to_regprocedure('public._after_match_finished(uuid)') is not null
  then
    perform public._after_match_finished(old.match_id);
  end if;

  return old;
end;
$$;

drop trigger if exists match_players_finish_match_on_leave on public.match_players;
drop trigger if exists match_players_finish_match_before_leave on public.match_players;
create trigger match_players_finish_match_before_leave
  before delete on public.match_players
  for each row
  execute function public._finish_match_before_player_leave();

alter table public.matches
  drop constraint if exists matches_buzz_player_id_fkey;
alter table public.matches
  drop constraint if exists matches_answering_player_id_fkey;
alter table public.matches
  add constraint matches_buzz_player_id_fkey
    foreign key (buzz_player_id) references public.match_players (id)
    on delete set null;
alter table public.matches
  add constraint matches_answering_player_id_fkey
    foreign key (answering_player_id) references public.match_players (id)
    on delete set null;

-- Realtime for live match boards.
-- Subscribe clients to match_players only (scores / leave). Do NOT publish
-- matches: that row carries answer_key and would leak over postgres_changes.
-- Buzz/phase wakes use Realtime broadcast from the acting client instead.
do $$
begin
  begin
    alter publication supabase_realtime drop table public.matches;
  exception
    when undefined_object then null;
    when others then null;
  end;
  begin
    alter publication supabase_realtime add table public.match_players;
  exception
    when duplicate_object then null;
  end;
end;
$$;

alter table public.match_players replica identity full;

-- Seated players can SELECT match_players so Realtime filters work (lobby-style).
-- All match reads for the board still go through service-role GET /api/match/:id.
-- SECURITY DEFINER avoids recursive RLS when the policy reads match_players.
create or replace function public.is_match_participant(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.match_players
    where match_id = p_match_id
      and user_id = auth.uid()
  );
$$;

revoke all on function public.is_match_participant(uuid) from public, anon;
grant execute on function public.is_match_participant(uuid) to authenticated, service_role;

alter table public.match_players enable row level security;

drop policy if exists "match_players_select_seated" on public.match_players;
create policy "match_players_select_seated" on public.match_players
  for select
  to authenticated
  using (public.is_match_participant(match_id));

revoke all on table public.match_players from public, anon, authenticated;
grant select on table public.match_players to authenticated;
grant select, insert, update, delete on table public.match_players to service_role;

-- Public stream of currently visible Buzzer words / Career clubs.
-- Full prompt_text and unrevealed crests stay on `matches` (not published).
create table if not exists public.match_live_stream (
  match_id uuid primary key references public.matches (id) on delete cascade,
  question_index integer not null default 0,
  phase text not null default 'open',
  match_version integer not null default 0,
  visible_prompt text not null default '',
  visible_crests jsonb not null default '[]'::jsonb,
  stream_complete boolean not null default false,
  revealed integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.match_live_stream
  add column if not exists question_index integer not null default 0;
alter table public.match_live_stream
  add column if not exists phase text not null default 'open';
alter table public.match_live_stream
  add column if not exists match_version integer not null default 0;

alter table public.match_live_stream replica identity full;
alter table public.match_live_stream enable row level security;

drop policy if exists "match_live_stream_select_seated" on public.match_live_stream;
create policy "match_live_stream_select_seated" on public.match_live_stream
  for select
  to authenticated
  using (public.is_match_participant(match_id));

revoke all on table public.match_live_stream from public, anon, authenticated;
grant select on table public.match_live_stream to authenticated;
grant select, insert, update, delete on table public.match_live_stream to service_role;

do $$
begin
  begin
    alter publication supabase_realtime add table public.match_live_stream;
  exception
    when duplicate_object then null;
  end;
end;
$$;

alter table public.matches enable row level security;
revoke all on table public.matches from public, anon, authenticated;
grant select, insert, update, delete on table public.matches to service_role;

alter table public.question_bank enable row level security;
revoke all on table public.question_bank from public, anon, authenticated;
grant select, insert, update, delete on table public.question_bank to service_role;

create or replace function public._match_public_payload(
  p_match public.matches,
  p_viewer_user_id uuid default null
)
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'id', p_match.id,
    'lobby_id', p_match.lobby_id,
    'mode', p_match.mode,
    'status', p_match.status,
    'phase', p_match.phase,
    'question_index', p_match.question_index,
    'question_total', p_match.question_total,
    'prompt_text', p_match.prompt_text,
    'prompt_payload', p_match.prompt_payload,
    'buzz_player_id', p_match.buzz_player_id,
    'answering_player_id', p_match.answering_player_id,
    'phase_ends_at', p_match.phase_ends_at,
    'version', p_match.version,
    'created_at', p_match.created_at,
    'updated_at', p_match.updated_at,
    'your_player_id', (
      select mp.id
      from public.match_players mp
      where mp.match_id = p_match.id
        and p_viewer_user_id is not null
        and mp.user_id = p_viewer_user_id
      limit 1
    ),
    'players', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', mp.id,
            'match_id', mp.match_id,
            'lobby_player_id', mp.lobby_player_id,
            'user_id', mp.user_id,
            'display_name', mp.display_name,
            'seat', mp.seat,
            'score', mp.score
          )
          order by mp.seat
        ),
        '[]'::jsonb
      )
      from public.match_players mp
      where mp.match_id = p_match.id
    )
  );
$$;

drop function if exists public.start_match(uuid, uuid, text);
drop function if exists public.claim_buzz(uuid, uuid, uuid);
drop function if exists public.save_match_state(uuid, uuid, integer, jsonb);
drop function if exists public.get_match(uuid, uuid);
drop function if exists public.get_active_match_for_lobby(uuid, uuid);
drop function if exists public.pick_questions(text, integer);

create or replace function public.pick_questions(p_mode text, p_limit integer)
returns setof public.question_bank
language sql
security definer
set search_path = public
as $$
  select *
  from public.question_bank
  where mode = p_mode
  order by random()
  limit greatest(1, least(coalesce(p_limit, 10), 40));
$$;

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

  v_total := case p_mode
    when 'buzzer' then 10
    when 'twenty-questions' then 10
    when 'career-paths' then 5
    when 'lies' then 5
    else 5
  end;

  select * into v_first
  from public.pick_questions(p_mode, 1)
  limit 1;

  if not found then
    raise exception 'No questions seeded for this mode. Run match-schema.sql seeds.' using errcode = 'P0001';
  end if;

  insert into public.matches (
    lobby_id, mode, status, phase, question_index, question_total,
    prompt_text, prompt_payload, answer_key, version
  )
  values (
    p_lobby_id,
    p_mode,
    'active',
    'open',
    0,
    v_total,
    v_first.prompt_text,
    (
      case
        when p_mode = 'career-paths' then
          coalesce(v_first.payload, '{}'::jsonb) || jsonb_build_object('revealed', 0)
        else coalesce(v_first.payload, '{}'::jsonb)
      end
    ) || jsonb_build_object(
      'question_id', v_first.id,
      'used_question_ids', jsonb_build_array(v_first.id)
    ),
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

  -- Mode bootstrap that needs seat ids (after match_players exist).
  if p_mode = 'buzzer' then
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
  elsif p_mode = 'career-paths' then
    update public.matches
    set phase_ends_at = now() + interval '20 seconds'
    where id = v_match.id
    returning * into v_match;
  elsif p_mode = 'what-do-you-know' then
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
  elsif p_mode = 'twenty-questions' then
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
  elsif p_mode = 'lies' then
    update public.matches
    set prompt_payload = coalesce(prompt_payload, '{}'::jsonb) || jsonb_build_object(
      'bid', 0
    ),
        phase_ends_at = now() + interval '20 seconds'
    where id = v_match.id
    returning * into v_match;
  end if;

  update public.lobbies
  set status = 'in_progress'
  where id = p_lobby_id;

  return public._match_public_payload(v_match, p_user_id);
end;
$$;

create or replace function public.claim_buzz(
  p_user_id uuid,
  p_match_id uuid,
  p_expected_version integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_player public.match_players%rowtype;
begin
  if p_user_id is null or p_match_id is null then
    raise exception 'userId and matchId are required.' using errcode = '22023';
  end if;

  select * into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    raise exception 'Match not found.' using errcode = 'P0002';
  end if;

  if v_match.status is distinct from 'active' then
    raise exception 'Match is not active.' using errcode = 'P0001';
  end if;

  if v_match.version is distinct from p_expected_version then
    return jsonb_build_object(
      'error', 'Match changed. Refresh and try again.',
      'http_status', 409,
      'match', public._match_public_payload(v_match, p_user_id)
    );
  end if;

  if v_match.phase is distinct from 'open' then
    raise exception 'Buzzing is not open right now.' using errcode = 'P0001';
  end if;

  if v_match.phase_ends_at is not null and v_match.phase_ends_at <= now() then
    raise exception 'Buzz window expired.' using errcode = 'P0001';
  end if;

  if v_match.buzz_player_id is not null then
    raise exception 'Someone already buzzed.' using errcode = 'P0001';
  end if;

  select * into v_player
  from public.match_players
  where match_id = p_match_id
    and user_id = p_user_id;

  if not found then
    raise exception 'You are not in this match.' using errcode = '42501';
  end if;

  update public.matches
  set buzz_player_id = v_player.id,
      answering_player_id = v_player.id,
      phase = 'answering',
      phase_ends_at = now() + interval '15 seconds',
      version = version + 1,
      updated_at = now()
  where id = p_match_id
  returning * into v_match;

  return public._match_public_payload(v_match, p_user_id);
end;
$$;

-- Persist a Next.js-validated state transition with optimistic concurrency.
create or replace function public.save_match_state(
  p_user_id uuid,
  p_match_id uuid,
  p_expected_version integer,
  p_state jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_player public.match_players%rowtype;
  v_players jsonb;
  v_row jsonb;
begin
  if p_user_id is null or p_match_id is null or p_state is null then
    raise exception 'userId, matchId, and state are required.' using errcode = '22023';
  end if;

  select * into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    raise exception 'Match not found.' using errcode = 'P0002';
  end if;

  select * into v_player
  from public.match_players
  where match_id = p_match_id
    and user_id = p_user_id;

  if not found then
    raise exception 'You are not in this match.' using errcode = '42501';
  end if;

  if v_match.version is distinct from p_expected_version then
    return jsonb_build_object(
      'error', 'Match changed. Refresh and try again.',
      'http_status', 409,
      'match', public._match_public_payload(v_match, p_user_id)
    );
  end if;

  update public.matches
  set status = coalesce(p_state->>'status', status),
      phase = coalesce(p_state->>'phase', phase),
      question_index = coalesce((p_state->>'question_index')::int, question_index),
      question_total = coalesce((p_state->>'question_total')::int, question_total),
      prompt_text = coalesce(p_state->>'prompt_text', prompt_text),
      prompt_payload = coalesce(p_state->'prompt_payload', prompt_payload),
      answer_key = coalesce(p_state->>'answer_key', answer_key),
      buzz_player_id = nullif(p_state->>'buzz_player_id', '')::uuid,
      answering_player_id = nullif(p_state->>'answering_player_id', '')::uuid,
      phase_ends_at = nullif(p_state->>'phase_ends_at', '')::timestamptz,
      version = version + 1,
      updated_at = now()
  where id = p_match_id
  returning * into v_match;

  v_players := p_state->'players';
  if jsonb_typeof(v_players) = 'array' then
    for v_row in select * from jsonb_array_elements(v_players)
    loop
      update public.match_players
      set score = coalesce((v_row->>'score')::int, score)
      where id = (v_row->>'id')::uuid
        and match_id = p_match_id;
    end loop;
  end if;

  if v_match.status = 'finished' then
    update public.lobbies
    set status = 'open'
    where id = v_match.lobby_id
      and status = 'in_progress';

    -- Optional until profile-schema.sql is applied.
    if to_regprocedure('public.apply_finished_match_stats(uuid,uuid)') is not null then
      perform public.apply_finished_match_stats(v_match.id, null);
    end if;

    -- Optional until matchmaking-schema.sql is applied (series scores / sudden death).
    if to_regprocedure('public._after_match_finished(uuid)') is not null then
      perform public._after_match_finished(v_match.id);
    end if;
  end if;

  return public._match_public_payload(v_match, p_user_id);
end;
$$;

create or replace function public.get_match(
  p_user_id uuid,
  p_match_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
begin
  select * into v_match from public.matches where id = p_match_id;
  if not found then
    raise exception 'Match not found.' using errcode = 'P0002';
  end if;

  if p_user_id is not null and not exists (
    select 1 from public.match_players
    where match_id = p_match_id and user_id = p_user_id
  ) then
    -- Allow lobby members who somehow need read; still require seat for now.
    raise exception 'You are not in this match.' using errcode = '42501';
  end if;

  return public._match_public_payload(v_match, p_user_id);
end;
$$;

create or replace function public.get_active_match_for_lobby(
  p_user_id uuid,
  p_lobby_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
begin
  if p_user_id is null or p_lobby_id is null then
    raise exception 'userId and lobbyId are required.' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.lobby_players
    where lobby_id = p_lobby_id and user_id = p_user_id
  ) then
    raise exception 'You are not in this lobby.' using errcode = '42501';
  end if;

  select * into v_match
  from public.matches
  where lobby_id = p_lobby_id
    and status = 'active'
  order by created_at desc
  limit 1;

  if not found then
    return null;
  end if;

  return public._match_public_payload(v_match, p_user_id);
end;
$$;

create or replace function public.load_match_internal(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
begin
  select * into v_match from public.matches where id = p_match_id;
  if not found then
    raise exception 'Match not found.' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'match', to_jsonb(v_match),
    'players', (
      select coalesce(jsonb_agg(to_jsonb(mp) order by mp.seat), '[]'::jsonb)
      from public.match_players mp
      where mp.match_id = p_match_id
    )
  );
end;
$$;

-- Grants: service role only.
drop function if exists public._finish_match_after_player_leave();
revoke all on function public._finish_match_before_player_leave() from public, anon, authenticated;
revoke all on function public.start_match(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.claim_buzz(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.save_match_state(uuid, uuid, integer, jsonb) from public, anon, authenticated;
revoke all on function public.get_match(uuid, uuid) from public, anon, authenticated;
revoke all on function public.get_active_match_for_lobby(uuid, uuid) from public, anon, authenticated;
revoke all on function public.pick_questions(text, integer) from public, anon, authenticated;
revoke all on function public.load_match_internal(uuid) from public, anon, authenticated;
revoke all on function public._match_public_payload(public.matches, uuid) from public, anon, authenticated;

grant execute on function public.start_match(uuid, uuid, text) to service_role;
grant execute on function public.claim_buzz(uuid, uuid, integer) to service_role;
grant execute on function public.save_match_state(uuid, uuid, integer, jsonb) to service_role;
grant execute on function public.get_match(uuid, uuid) to service_role;
grant execute on function public.get_active_match_for_lobby(uuid, uuid) to service_role;
grant execute on function public.pick_questions(text, integer) to service_role;
grant execute on function public.load_match_internal(uuid) to service_role;
grant execute on function public._finish_match_before_player_leave() to service_role;
grant execute on function public._match_public_payload(public.matches, uuid) to service_role;

-- Monotonic public stream write: older ticks cannot replace a newer prefix.
create or replace function public.publish_match_live_stream(
  p_match_id uuid,
  p_question_index integer,
  p_phase text,
  p_match_version integer,
  p_visible_prompt text,
  p_visible_crests jsonb,
  p_stream_complete boolean,
  p_revealed integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.match_live_stream (
    match_id, question_index, phase, match_version,
    visible_prompt, visible_crests, stream_complete, revealed, updated_at
  )
  values (
    p_match_id, p_question_index, p_phase, p_match_version,
    coalesce(p_visible_prompt, ''), coalesce(p_visible_crests, '[]'::jsonb),
    coalesce(p_stream_complete, false), coalesce(p_revealed, 0), now()
  )
  on conflict (match_id) do update
  set question_index = excluded.question_index,
      phase = excluded.phase,
      match_version = excluded.match_version,
      visible_prompt = excluded.visible_prompt,
      visible_crests = excluded.visible_crests,
      stream_complete = excluded.stream_complete,
      revealed = excluded.revealed,
      updated_at = now()
  where
    excluded.question_index > public.match_live_stream.question_index
    or (
      excluded.question_index = public.match_live_stream.question_index
      and excluded.match_version > public.match_live_stream.match_version
    )
    or (
      excluded.question_index = public.match_live_stream.question_index
      and excluded.match_version = public.match_live_stream.match_version
      and (
        length(excluded.visible_prompt) > length(public.match_live_stream.visible_prompt)
        or jsonb_array_length(excluded.visible_crests)
          > jsonb_array_length(public.match_live_stream.visible_crests)
        or (
          excluded.stream_complete
          and not public.match_live_stream.stream_complete
        )
        or excluded.revealed > public.match_live_stream.revealed
      )
    );
end;
$$;

revoke all on function public.publish_match_live_stream(uuid, integer, text, integer, text, jsonb, boolean, integer) from public, anon, authenticated;
grant execute on function public.publish_match_live_stream(uuid, integer, text, integer, text, jsonb, boolean, integer) to service_role;

-- Seed pack (idempotent-ish: only insert when a mode has zero rows).
do $$
begin
  if not exists (select 1 from public.question_bank where mode = 'buzzer') then
    insert into public.question_bank (mode, prompt_text, answer_key, payload) values
      ('buzzer', 'Who scored the winner in the 2014 World Cup final?', 'Mario Gotze', '{}'),
      ('buzzer', 'Which club did Mo Salah leave for Liverpool?', 'Roma', '{}'),
      ('buzzer', 'Who won the Ballon d''Or in 2023?', 'Lionel Messi|Messi', '{}'),
      ('buzzer', 'Which nation won Euro 2016?', 'Portugal', '{}'),
      ('buzzer', 'Who is Manchester City''s all-time top scorer?', 'Sergio Aguero|Aguero', '{}'),
      ('buzzer', 'Which club plays at the Emirates Stadium?', 'Arsenal', '{}'),
      ('buzzer', 'Who captained France to the 2018 World Cup?', 'Hugo Lloris|Lloris', '{}'),
      ('buzzer', 'Which Brazilian won the 2007 Ballon d''Or?', 'Kaka', '{}'),
      ('buzzer', 'Which club did Jude Bellingham leave for Real Madrid?', 'Borussia Dortmund|Dortmund', '{}'),
      ('buzzer', 'Who managed Leicester City to the 2015-16 Premier League title?', 'Claudio Ranieri|Ranieri', '{}'),
      ('buzzer', 'Which club won the first Premier League season?', 'Manchester United|Man United', '{}'),
      ('buzzer', 'Who scored a hat-trick in the 2022 World Cup final?', 'Kylian Mbappe|Mbappe', '{}');
  end if;

  if not exists (select 1 from public.question_bank where mode = 'career-paths') then
    insert into public.question_bank (mode, prompt_text, answer_key, payload) values
      ('career-paths', 'Active or retired: Active', 'Kylian Mbappe|Mbappe', '{"activeOrRetired":"active","crests":["Bondy","Monaco","Paris Saint-Germain","Real Madrid"],"revealed":0}'),
      ('career-paths', 'Active or retired: Active', 'Erling Haaland|Haaland', '{"activeOrRetired":"active","crests":["Bryne","Molde","Salzburg","Dortmund","Manchester City"],"revealed":0}'),
      ('career-paths', 'Active or retired: Active', 'Bruno Fernandes|Fernandes', '{"activeOrRetired":"active","crests":["Boavista","Novara","Udinese","Sampdoria","Sporting CP","Manchester United"],"revealed":0}'),
      ('career-paths', 'Active or retired: Retired', 'Thierry Henry|Henry', '{"activeOrRetired":"retired","crests":["Monaco","Juventus","Arsenal","Barcelona","New York Red Bulls"],"revealed":0}'),
      ('career-paths', 'Active or retired: Active', 'Virgil van Dijk|van Dijk|Van Dijk', '{"activeOrRetired":"active","crests":["Groningen","Celtic","Southampton","Liverpool"],"revealed":0}'),
      ('career-paths', 'Active or retired: Active', 'Son Heung-min|Son|Heung-min Son', '{"activeOrRetired":"active","crests":["Hamburg","Leverkusen","Tottenham"],"revealed":0}');
  end if;

  if not exists (select 1 from public.question_bank where mode = 'lies') then
    insert into public.question_bank (mode, prompt_text, answer_key, payload) values
      ('lies', 'How many current Premier League clubs can you name that have won the Champions League?', '3', '{"bid":0}'),
      ('lies', 'How many Brazil World Cup wins can you name by year?', '5', '{"bid":0}'),
      ('lies', 'How many clubs has Cristiano Ronaldo played for as a senior?', '5', '{"bid":0}'),
      ('lies', 'How many Premier League Golden Boot winners since 2015 can you name?', '6', '{"bid":0}'),
      ('lies', 'How many London clubs currently in the Premier League can you name?', '6', '{"bid":0}');
  end if;

  if not exists (select 1 from public.question_bank where mode = 'what-do-you-know') then
    insert into public.question_bank (mode, prompt_text, answer_key, payload) values
      ('what-do-you-know', 'Category: Ballon d''Or winners since 2000', 'category', '{"category":"Ballon d''Or winners since 2000"}'),
      ('what-do-you-know', 'Category: Premier League clubs that have won the title', 'category', '{"category":"Premier League title winners"}'),
      ('what-do-you-know', 'Category: World Cup host nations', 'category', '{"category":"World Cup hosts"}'),
      ('what-do-you-know', 'Category: Current Premier League managers', 'category', '{"category":"Current PL managers"}'),
      ('what-do-you-know', 'Category: Champions League winners since 2010', 'category', '{"category":"UCL winners since 2010"}');
  end if;

  if not exists (select 1 from public.question_bank where mode = 'twenty-questions') then
    insert into public.question_bank (mode, prompt_text, answer_key, payload) values
      ('twenty-questions', 'Which club did Mo Salah leave for Liverpool?', 'Roma', '{}'),
      ('twenty-questions', 'Who won Euro 2020?', 'Italy', '{}'),
      ('twenty-questions', 'Which stadium do Tottenham play at?', 'Tottenham Hotspur Stadium|Tottenham Stadium', '{}'),
      ('twenty-questions', 'Who is Arsenal''s record appearance maker?', 'David O''Leary|O''Leary|Oleary', '{}'),
      ('twenty-questions', 'Which country does Luka Modric play for?', 'Croatia', '{}'),
      ('twenty-questions', 'Who scored the Escape to Victory of modern finals: the 2005 Istanbul winner for Liverpool?', 'Jerzy Dudek|Dudek', '{}'),
      ('twenty-questions', 'Which club won the 2023 Champions League?', 'Manchester City|Man City', '{}'),
      ('twenty-questions', 'Who won the 2005 Ballon d''Or?', 'Ronaldinho', '{}'),
      ('twenty-questions', 'Which club is nicknamed The Magpies?', 'Newcastle United|Newcastle', '{}'),
      ('twenty-questions', 'Who managed Chelsea to the 2012 Champions League?', 'Di Matteo|Roberto Di Matteo', '{}');
  end if;

  -- Repair spoiled Career Paths prompts from earlier seed revisions (re-run safe).
  update public.question_bank
  set prompt_text = case
    when coalesce(payload->>'activeOrRetired', '') = 'retired'
      then 'Active or retired: Retired'
    else 'Active or retired: Active'
  end
  where mode = 'career-paths'
    and (
      prompt_text like 'Career path (%'
      or position('→' in prompt_text) > 0
      or position('->' in prompt_text) > 0
    );
end;
$$;
