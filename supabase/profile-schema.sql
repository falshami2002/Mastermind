-- Player profile stats (W/L/form). Run after match-schema.sql. Safe to re-run.
-- Stats are written only for auth.users rows seated in finished matches.

create table if not exists public.player_stats (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  level integer not null default 1 check (level >= 1),
  xp integer not null default 0 check (xp >= 0),
  played integer not null default 0 check (played >= 0),
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  draws integer not null default 0 check (draws >= 0),
  form text[] not null default '{}'::text[],
  by_mode jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Idempotent awards so finish + leave cannot double-count a match.
create table if not exists public.match_stat_awards (
  match_id uuid not null references public.matches (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  result text not null check (result in ('W', 'D', 'L')),
  mode text not null,
  created_at timestamptz not null default now(),
  primary key (match_id, user_id)
);

create index if not exists match_stat_awards_user_id_idx
  on public.match_stat_awards (user_id);

create or replace function public._apply_one_match_result(
  p_user_id uuid,
  p_display_name text,
  p_result text,
  p_mode text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stats public.player_stats%rowtype;
  v_form text[];
  v_xp_gain integer;
  v_mode jsonb;
  v_prior jsonb;
begin
  if p_user_id is null or p_result not in ('W', 'D', 'L') then
    return;
  end if;

  insert into public.player_stats (user_id, display_name)
  values (p_user_id, coalesce(nullif(trim(p_display_name), ''), ''))
  on conflict (user_id) do nothing;

  select * into v_stats
  from public.player_stats
  where user_id = p_user_id
  for update;

  v_form := array_prepend(p_result, coalesce(v_stats.form, '{}'::text[]));
  if cardinality(v_form) > 8 then
    v_form := v_form[1:8];
  end if;

  v_xp_gain := case p_result
    when 'W' then 40
    when 'D' then 20
    else 10
  end;

  v_mode := coalesce(v_stats.by_mode, '{}'::jsonb);
  if p_mode is not null and length(trim(p_mode)) > 0 then
    v_prior := coalesce(v_mode -> p_mode, '{"played":0,"wins":0,"losses":0}'::jsonb);
    v_mode := jsonb_set(
      v_mode,
      array[p_mode],
      jsonb_build_object(
        'played', coalesce((v_prior->>'played')::int, 0) + 1,
        'wins', coalesce((v_prior->>'wins')::int, 0) + case when p_result = 'W' then 1 else 0 end,
        'losses', coalesce((v_prior->>'losses')::int, 0) + case when p_result = 'L' then 1 else 0 end
      ),
      true
    );
  end if;

  update public.player_stats
  set display_name = case
        when coalesce(nullif(trim(p_display_name), ''), '') <> ''
          then trim(p_display_name)
        else display_name
      end,
      played = played + 1,
      wins = wins + case when p_result = 'W' then 1 else 0 end,
      losses = losses + case when p_result = 'L' then 1 else 0 end,
      draws = draws + case when p_result = 'D' then 1 else 0 end,
      form = v_form,
      xp = xp + v_xp_gain,
      level = greatest(1, floor((xp + v_xp_gain) / 250)::int + 1),
      by_mode = v_mode,
      updated_at = now()
  where user_id = p_user_id;
end;
$$;

-- Score-based results, or forfeit when p_forfeit_user_id is set (leave mid-match).
create or replace function public.apply_finished_match_stats(
  p_match_id uuid,
  p_forfeit_user_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  r record;
  v_max integer := 0;
  v_min integer := 0;
  v_result text;
begin
  if p_match_id is null then
    return;
  end if;

  select * into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found or v_match.status is distinct from 'finished' then
    return;
  end if;

  if p_forfeit_user_id is not null then
    for r in
      select user_id, display_name
      from public.match_players
      where match_id = p_match_id
    loop
      if exists (
        select 1 from public.match_stat_awards
        where match_id = p_match_id and user_id = r.user_id
      ) then
        continue;
      end if;

      v_result := case
        when r.user_id = p_forfeit_user_id then 'L'
        else 'W'
      end;

      insert into public.match_stat_awards (match_id, user_id, result, mode)
      values (p_match_id, r.user_id, v_result, v_match.mode);

      perform public._apply_one_match_result(
        r.user_id,
        r.display_name,
        v_result,
        v_match.mode
      );
    end loop;
    return;
  end if;

  select coalesce(max(score), 0), coalesce(min(score), 0)
  into v_max, v_min
  from public.match_players
  where match_id = p_match_id;

  for r in
    select user_id, display_name, score
    from public.match_players
    where match_id = p_match_id
  loop
    if exists (
      select 1 from public.match_stat_awards
      where match_id = p_match_id and user_id = r.user_id
    ) then
      continue;
    end if;

    if v_max = v_min then
      v_result := 'D';
    elsif r.score = v_max then
      v_result := 'W';
    else
      v_result := 'L';
    end if;

    insert into public.match_stat_awards (match_id, user_id, result, mode)
    values (p_match_id, r.user_id, v_result, v_match.mode);

    perform public._apply_one_match_result(
      r.user_id,
      r.display_name,
      v_result,
      v_match.mode
    );
  end loop;
end;
$$;

create or replace function public.get_player_stats(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stats public.player_stats%rowtype;
begin
  if p_user_id is null then
    raise exception 'userId is required.' using errcode = '22023';
  end if;

  select * into v_stats
  from public.player_stats
  where user_id = p_user_id;

  if not found then
    return jsonb_build_object(
      'user_id', p_user_id,
      'display_name', '',
      'level', 1,
      'xp', 0,
      'played', 0,
      'wins', 0,
      'losses', 0,
      'draws', 0,
      'form', '[]'::jsonb,
      'by_mode', '{}'::jsonb,
      'updated_at', to_jsonb(now())
    );
  end if;

  return jsonb_build_object(
    'user_id', v_stats.user_id,
    'display_name', v_stats.display_name,
    'level', v_stats.level,
    'xp', v_stats.xp,
    'played', v_stats.played,
    'wins', v_stats.wins,
    'losses', v_stats.losses,
    'draws', v_stats.draws,
    'form', to_jsonb(coalesce(v_stats.form, '{}'::text[])),
    'by_mode', coalesce(v_stats.by_mode, '{}'::jsonb),
    'updated_at', v_stats.updated_at
  );
end;
$$;

revoke all on function public._apply_one_match_result(uuid, text, text, text)
  from public, anon, authenticated;
revoke all on function public.apply_finished_match_stats(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.get_player_stats(uuid)
  from public, anon, authenticated;

grant execute on function public.apply_finished_match_stats(uuid, uuid) to service_role;
grant execute on function public.get_player_stats(uuid) to service_role;
grant execute on function public._apply_one_match_result(uuid, text, text, text) to service_role;

alter table public.player_stats enable row level security;
alter table public.match_stat_awards enable row level security;

revoke all on table public.player_stats from public, anon, authenticated;
revoke all on table public.match_stat_awards from public, anon, authenticated;
grant select, insert, update, delete on table public.player_stats to service_role;
grant select, insert, update, delete on table public.match_stat_awards to service_role;
