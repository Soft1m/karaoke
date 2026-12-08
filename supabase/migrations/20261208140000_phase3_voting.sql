-- =============================================================================
-- Phase 3: voting, scores, leaderboard, finalization
--  * cast_vote               — the only way to create/change a vote
--  * performance_scores      — maintained by trigger (admin-only via RLS)
--  * leaderboard_positions   — public, positions only (no points), realtime-enabled
--  * admin RPCs              — open/close voting, delete vote, reset, finalize/unfinalize
-- Ranking: average desc, then vote count desc; exact ties share a position (rank()).
-- =============================================================================

create table public.leaderboard_positions (
  performance_id  uuid primary key references public.performances (id) on delete cascade,
  event_id        uuid not null references public.events (id) on delete cascade,
  position        integer not null,
  updated_at      timestamptz not null default now()
);
create index leaderboard_positions_event_idx on public.leaderboard_positions (event_id, position);
comment on table public.leaderboard_positions is 'Public ranking (positions only). Points stay admin-only in performance_scores.';

alter table public.leaderboard_positions enable row level security;
create policy leaderboard_select on public.leaderboard_positions for select to anon, authenticated
  using (exists (select 1 from public.events e where e.id = event_id and ((e.is_public and e.status <> 'draft') or private.is_admin())));

-- ---------------------------------------------------------------------------
-- Recalculation
-- ---------------------------------------------------------------------------
create or replace function private.refresh_leaderboard(p_event_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Skip when the event itself is being deleted (cascade)
  if p_event_id is null or not exists (select 1 from public.events where id = p_event_id) then
    return;
  end if;
  delete from public.leaderboard_positions where event_id = p_event_id;
  insert into public.leaderboard_positions (performance_id, event_id, position)
  select s.performance_id, s.event_id,
         rank() over (order by s.average_rating desc, s.vote_count desc)
  from public.performance_scores s
  join public.performances p on p.id = s.performance_id
  where s.event_id = p_event_id and s.vote_count > 0 and p.application_status = 'approved';
end;
$$;

create or replace function private.recalculate_score(p_performance_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_event uuid;
begin
  select event_id into v_event from public.performances where id = p_performance_id;
  if v_event is null then
    return; -- performance was deleted (cascade); its scores are gone too
  end if;
  insert into public.performance_scores (performance_id, event_id, vote_count, total_points, average_rating, updated_at)
  select p_performance_id, v_event, count(*), coalesce(sum(rating), 0),
         coalesce(round(avg(rating)::numeric, 2), 0), now()
  from public.votes where performance_id = p_performance_id
  on conflict (performance_id) do update
    set vote_count = excluded.vote_count, total_points = excluded.total_points,
        average_rating = excluded.average_rating, updated_at = now();
  perform private.refresh_leaderboard(v_event);
end;
$$;

create or replace function private.votes_after_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.recalculate_score(coalesce(new.performance_id, old.performance_id));
  if tg_op = 'UPDATE' and new.performance_id is distinct from old.performance_id then
    perform private.recalculate_score(old.performance_id);
  end if;
  return null;
end;
$$;
create trigger votes_after_change after insert or update or delete on public.votes
  for each row execute function private.votes_after_change();

-- Re-rank when a performance leaves the competition (rejected/cancelled/deleted)
create or replace function private.performances_rank_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform private.refresh_leaderboard(old.event_id);
    return old;
  end if;
  if new.application_status is distinct from old.application_status then
    perform private.refresh_leaderboard(new.event_id);
  end if;
  return new;
end;
$$;
create trigger performances_rank_change after update of application_status or delete on public.performances
  for each row execute function private.performances_rank_change();

revoke execute on function private.refresh_leaderboard(uuid) from public, anon, authenticated;
revoke execute on function private.recalculate_score(uuid) from public, anon, authenticated;
revoke execute on function private.votes_after_change() from public, anon, authenticated;
revoke execute on function private.performances_rank_change() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Voting
-- ---------------------------------------------------------------------------
create or replace function public.cast_vote(p_performance_id uuid, p_rating integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := (select auth.uid());
  v_perf  public.performances%rowtype;
  v_event public.events%rowtype;
begin
  if v_uid is null or not private.is_active_user() then
    raise exception 'not allowed to vote' using errcode = '42501';
  end if;
  select * into v_perf from public.performances where id = p_performance_id;
  if not found or v_perf.application_status <> 'approved' then
    raise exception 'performance not found' using errcode = 'P0002';
  end if;
  select * into v_event from public.events where id = v_perf.event_id;
  if not v_event.voting_open or v_event.results_finalized_at is not null then
    raise exception 'voting is closed' using errcode = 'P0001';
  end if;
  if v_perf.queue_status <> 'completed' then
    raise exception 'only completed performances can be rated' using errcode = 'P0001';
  end if;
  if private.is_performance_member(p_performance_id) then
    raise exception 'you cannot vote for your own performance' using errcode = 'P0001';
  end if;
  if p_rating is null or p_rating < v_event.rating_min or p_rating > v_event.rating_max then
    raise exception 'rating out of range' using errcode = 'P0001';
  end if;

  insert into public.votes (performance_id, voter_user_id, rating)
  values (p_performance_id, v_uid, p_rating)
  on conflict (performance_id, voter_user_id) do update set rating = excluded.rating;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin voting RPCs (logged)
-- ---------------------------------------------------------------------------
create or replace function public.set_voting_open(p_event_id uuid, p_open boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_final timestamptz;
begin
  perform private.require_admin();
  select results_finalized_at into v_final from public.events where id = p_event_id;
  if p_open and v_final is not null then
    raise exception 'results are finalized' using errcode = 'P0001';
  end if;
  perform set_config('app.bypass_guard', 'on', true);
  update public.events set voting_open = p_open where id = p_event_id;
  perform set_config('app.bypass_guard', 'off', true);
  perform private.log_admin_action(case when p_open then 'voting.open' else 'voting.close' end, 'event', p_event_id::text, '{}'::jsonb);
end;
$$;

create or replace function public.admin_delete_vote(p_vote_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_vote  public.votes%rowtype;
  v_final timestamptz;
begin
  perform private.require_admin();
  select * into v_vote from public.votes where id = p_vote_id;
  if not found then
    return;
  end if;
  select e.results_finalized_at into v_final
  from public.performances p join public.events e on e.id = p.event_id where p.id = v_vote.performance_id;
  if v_final is not null then
    raise exception 'results are finalized' using errcode = 'P0001';
  end if;
  delete from public.votes where id = p_vote_id;
  perform private.log_admin_action('vote.delete', 'vote', p_vote_id::text,
    jsonb_build_object('performance_id', v_vote.performance_id, 'voter_user_id', v_vote.voter_user_id, 'rating', v_vote.rating));
end;
$$;

create or replace function public.reset_votes(p_event_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
  v_final timestamptz;
begin
  perform private.require_admin();
  select results_finalized_at into v_final from public.events where id = p_event_id;
  if v_final is not null then
    raise exception 'results are finalized' using errcode = 'P0001';
  end if;
  delete from public.votes v using public.performances p
  where v.performance_id = p.id and p.event_id = p_event_id;
  get diagnostics v_count = row_count;
  perform private.log_admin_action('voting.reset', 'event', p_event_id::text, jsonb_build_object('deleted_votes', v_count));
  return v_count;
end;
$$;

create or replace function public.finalize_results(p_event_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform set_config('app.bypass_guard', 'on', true);
  update public.events set voting_open = false, results_finalized_at = now() where id = p_event_id;
  delete from public.event_results where event_id = p_event_id;
  insert into public.event_results (event_id, performance_id, position, average_rating, vote_count, total_points)
  select s.event_id, s.performance_id, l.position, s.average_rating, s.vote_count, s.total_points
  from public.leaderboard_positions l
  join public.performance_scores s on s.performance_id = l.performance_id
  where l.event_id = p_event_id;
  perform set_config('app.bypass_guard', 'off', true);
  perform private.log_admin_action('results.finalize', 'event', p_event_id::text,
    jsonb_build_object('ranked', (select count(*) from public.event_results where event_id = p_event_id)));
end;
$$;

create or replace function public.unfinalize_results(p_event_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform set_config('app.bypass_guard', 'on', true);
  update public.events set results_finalized_at = null where id = p_event_id;
  delete from public.event_results where event_id = p_event_id;
  perform set_config('app.bypass_guard', 'off', true);
  perform private.log_admin_action('results.unfinalize', 'event', p_event_id::text, '{}'::jsonb);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.cast_vote(uuid, integer)',
    'public.set_voting_open(uuid, boolean)',
    'public.admin_delete_vote(uuid)',
    'public.reset_votes(uuid)',
    'public.finalize_results(uuid)',
    'public.unfinalize_results(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- Direct writes to votes are not allowed; cast_vote / admin RPCs only.
drop policy if exists votes_admin_delete on public.votes;

alter publication supabase_realtime add table public.leaderboard_positions;
