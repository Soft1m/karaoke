-- =============================================================================
-- Fairness fixes (prepared 2026-12-22, owner approval needed before applying)
--
--  1. Simultaneous votes: every score / leaderboard write for an event runs under
--     one per-event transaction-level advisory lock (private.lock_event_scores).
--     Lock order everywhere: advisory lock FIRST, row locks after it. Triggers
--     take the same lock again (re-entrant within one transaction).
--     cast_vote reads the event row FOR SHARE, so it cannot slip past a
--     concurrent close / finalize; finalize_results recomputes the scores
--     from the votes under the lock before copying event_results.
--  2. Stuck queue: a cancelled or rejected application never keeps the
--     "next" / "performing" slot (moved back to "waiting"); existing rows repaired.
--  3. One attempt: once a member's performance in an event is performing or
--     completed, the member cannot edit or cancel it or apply again for that
--     event (RPC, RLS and guard triggers). Admins keep full control. "skipped"
--     keeps today's behaviour.
--
-- Every function below is a copy of the live definition (pg_get_functiondef,
-- 2026-12-22) with only the marked changes. Ranking (rank() by total points) is
-- unchanged. CREATE OR REPLACE keeps owners and grants.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Per-event lock for scores and the leaderboard
-- ---------------------------------------------------------------------------
create or replace function private.lock_event_scores(p_event_id uuid)
returns void language plpgsql set search_path = '' as $$
begin
  if p_event_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('karaoke:event_scores:' || p_event_id::text, 0));
  end if;
end;
$$;
revoke execute on function private.lock_event_scores(uuid) from public, anon, authenticated;

create or replace function private.refresh_leaderboard(p_event_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_event_id is null or not exists (select 1 from public.events where id = p_event_id) then
    return;
  end if;
  -- NEW: serialize delete + re-insert per event (no duplicate key between two refreshes)
  perform private.lock_event_scores(p_event_id);
  delete from public.leaderboard_positions where event_id = p_event_id;
  insert into public.leaderboard_positions (performance_id, event_id, position)
  select s.performance_id, s.event_id,
         rank() over (order by s.total_points desc)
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
    return;
  end if;
  -- NEW: take the lock before counting; the count below then sees every vote committed before us
  perform private.lock_event_scores(v_event);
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

create or replace function public.cast_vote(p_performance_id uuid, p_rating integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid      uuid := (select auth.uid());
  v_perf     public.performances%rowtype;
  v_event    public.events%rowtype;
  v_event_id uuid;
begin
  if v_uid is null or not private.is_active_user() then
    raise exception 'not allowed to vote' using errcode = '42501';
  end if;
  -- NEW: lock the event first, then read the rows we decide on
  select event_id into v_event_id from public.performances where id = p_performance_id;
  if v_event_id is null then
    raise exception 'performance not found' using errcode = 'P0002';
  end if;
  perform private.lock_event_scores(v_event_id);
  select * into v_perf from public.performances where id = p_performance_id;
  if not found or v_perf.application_status <> 'approved' then
    raise exception 'performance not found' using errcode = 'P0002';
  end if;
  -- NEW: FOR SHARE: a concurrent close / finalize either waits for this vote or is seen here
  select * into v_event from public.events where id = v_perf.event_id for share;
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

create or replace function public.set_voting_open(p_event_id uuid, p_open boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_final timestamptz;
begin
  perform private.require_admin();
  perform private.lock_event_scores(p_event_id); -- NEW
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
  v_vote     public.votes%rowtype;
  v_final    timestamptz;
  v_event_id uuid;
begin
  perform private.require_admin();
  select * into v_vote from public.votes where id = p_vote_id;
  if not found then
    return;
  end if;
  -- NEW: lock the event, then re-read the vote under the lock
  select p.event_id into v_event_id from public.performances p where p.id = v_vote.performance_id;
  perform private.lock_event_scores(v_event_id);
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
  perform private.lock_event_scores(p_event_id); -- NEW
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
  perform private.lock_event_scores(p_event_id); -- NEW
  perform set_config('app.bypass_guard', 'on', true);
  update public.events set voting_open = false, results_finalized_at = now() where id = p_event_id;
  -- NEW: recompute every score of the event from the votes, then re-rank, then snapshot
  insert into public.performance_scores (performance_id, event_id, vote_count, total_points, average_rating, updated_at)
  select p.id, p.event_id, count(v.id), coalesce(sum(v.rating), 0),
         coalesce(round(avg(v.rating)::numeric, 2), 0), now()
  from public.performances p
  left join public.votes v on v.performance_id = p.id
  where p.event_id = p_event_id
  group by p.id, p.event_id
  having count(v.id) > 0 or exists (select 1 from public.performance_scores s where s.performance_id = p.id)
  on conflict (performance_id) do update
    set vote_count = excluded.vote_count, total_points = excluded.total_points,
        average_rating = excluded.average_rating, updated_at = now();
  perform private.refresh_leaderboard(p_event_id);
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
  perform private.lock_event_scores(p_event_id); -- NEW
  perform set_config('app.bypass_guard', 'on', true);
  update public.events set results_finalized_at = null where id = p_event_id;
  delete from public.event_results where event_id = p_event_id;
  perform set_config('app.bypass_guard', 'off', true);
  perform private.log_admin_action('results.unfinalize', 'event', p_event_id::text, '{}'::jsonb);
end;
$$;

-- Deleting a performance re-ranks the event (performances_rank_change). Taking the
-- lock before the row lock keeps the order "advisory lock, then rows".
create or replace function public.admin_remove_performance(p_performance_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_perf public.performances%rowtype;
begin
  perform private.require_admin();
  select * into v_perf from public.performances where id = p_performance_id;
  if not found then
    return;
  end if;
  perform private.lock_event_scores(v_perf.event_id); -- NEW
  perform set_config('app.bypass_guard', 'on', true);
  delete from public.performances where id = p_performance_id;
  perform set_config('app.bypass_guard', 'off', true);
  perform private.log_admin_action('performance.delete', 'performance', p_performance_id::text,
    jsonb_build_object('song', v_perf.song_title, 'artist', v_perf.artist, 'performer', v_perf.owner_display_name));
end;
$$;

create or replace function public.admin_save_performance(
  p_id                 uuid,
  p_event_id           uuid,
  p_owner_user_id      uuid,
  p_owner_display_name text,
  p_performance_type   public.performance_type,
  p_song_title         text,
  p_artist             text,
  p_track_url          text,
  p_source_platform    text,
  p_additional_notes   text,
  p_application_status public.application_status,
  p_participants       jsonb default '[]'::jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id      uuid := p_id;
  v_count   integer := coalesce(jsonb_array_length(p_participants), 0);
  v_item    jsonb;
  v_user_id uuid;
  v_name    text;
  v_owner   uuid;
begin
  perform private.require_admin();
  if p_performance_type = 'solo' and v_count <> 0 then
    raise exception 'solo performances cannot have additional performers' using errcode = 'P0001';
  elsif p_performance_type = 'duet' and v_count <> 1 then
    raise exception 'a duet has exactly one additional performer' using errcode = 'P0001';
  elsif p_performance_type = 'group' and (v_count < 2 or v_count > 9) then
    raise exception 'a group has 2 to 9 additional performers' using errcode = 'P0001';
  end if;

  -- NEW: a status change re-ranks the event; lock it before touching rows
  perform private.lock_event_scores(coalesce((select event_id from public.performances where id = v_id), p_event_id));

  perform set_config('app.bypass_guard', 'on', true);
  if v_id is null then
    insert into public.performances
      (event_id, owner_user_id, owner_display_name, song_title, artist, track_url, source_platform,
       performance_type, additional_notes, application_status)
    values
      (p_event_id, p_owner_user_id, coalesce(nullif(btrim(p_owner_display_name), ''), '-'), p_song_title, p_artist,
       p_track_url, p_source_platform, p_performance_type, p_additional_notes, p_application_status)
    returning id, owner_user_id into v_id, v_owner;
  else
    select owner_user_id into v_owner from public.performances where id = v_id;
    update public.performances
    set song_title = p_song_title, artist = p_artist, track_url = p_track_url, source_platform = p_source_platform,
        performance_type = p_performance_type, additional_notes = p_additional_notes,
        application_status = p_application_status,
        owner_display_name = case when owner_user_id is null and nullif(btrim(p_owner_display_name), '') is not null
                                  then btrim(p_owner_display_name) else owner_display_name end
    where id = v_id;
    delete from public.performance_participants where performance_id = v_id;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_participants, '[]'::jsonb)) loop
    v_user_id := nullif(v_item->>'user_id', '')::uuid;
    v_name    := btrim(coalesce(v_item->>'display_name', ''));
    if v_user_id is not null then
      if v_user_id = v_owner then
        raise exception 'the main performer cannot also be a co-performer' using errcode = 'P0001';
      end if;
      select display_name into v_name from public.profiles where id = v_user_id;
      if v_name is null then
        raise exception 'participant not found' using errcode = 'P0001';
      end if;
    end if;
    insert into public.performance_participants (performance_id, user_id, display_name) values (v_id, v_user_id, v_name);
  end loop;
  perform set_config('app.bypass_guard', 'off', true);

  perform private.log_admin_action(case when p_id is null then 'performance.create' else 'performance.update' end,
    'performance', v_id::text,
    jsonb_build_object('song', p_song_title, 'artist', p_artist, 'type', p_performance_type,
                       'status', p_application_status, 'participants', v_count));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2 + 3. Guard triggers
-- ---------------------------------------------------------------------------
create or replace function private.performances_before_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if private.is_end_user_request() and not private.is_admin() and not private.guard_bypassed() then
    -- NEW (3): a performance that is on stage or finished belongs to the admins now
    if old.queue_status in ('performing', 'completed') then
      raise exception 'you have already performed in this event; only an administrator can change this application'
        using errcode = '42501';
    end if;
    if new.id is distinct from old.id
       or new.event_id is distinct from old.event_id
       or new.owner_user_id is distinct from old.owner_user_id
       or new.owner_display_name is distinct from old.owner_display_name
       or new.queue_status is distinct from old.queue_status
       or new.queue_position is distinct from old.queue_position
       or new.lyrics_status is distinct from old.lyrics_status then
      raise exception 'these fields can only be changed by an administrator' using errcode = '42501';
    end if;
    if new.application_status is distinct from old.application_status
       and new.application_status <> 'cancelled' then
      raise exception 'you can only cancel your application' using errcode = '42501';
    end if;
  end if;
  -- NEW (2): a cancelled / rejected application never keeps the "next" or "on stage" slot.
  -- Runs after the guard, for everyone, so a member's own cancel frees the slot too.
  if new.application_status in ('cancelled', 'rejected') and new.queue_status in ('next', 'performing') then
    new.queue_status := 'waiting';
  end if;
  return new;
end;
$$;

create or replace function private.performances_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_event   public.events%rowtype;
  v_count   integer;
  v_admin   boolean := private.is_admin();
begin
  select * into v_event from public.events where id = new.event_id;
  if not found then
    raise exception 'event not found' using errcode = '23503';
  end if;

  if private.is_end_user_request() then
    if not v_admin then
      if new.owner_user_id is distinct from (select auth.uid()) then
        raise exception 'applications must belong to the current user' using errcode = '42501';
      end if;
      -- NEW (3): one attempt per event (cancelled rows count too)
      if exists (
        select 1 from public.performances
        where event_id = new.event_id and owner_user_id = new.owner_user_id
          and queue_status in ('performing', 'completed')
      ) then
        raise exception 'you have already performed in this event' using errcode = 'P0001';
      end if;
      if not private.is_registration_open(new.event_id) then
        raise exception 'registration is closed' using errcode = 'P0001';
      end if;
    end if;
    if not v_admin or new.owner_user_id = (select auth.uid()) then
      new.application_status := case when v_event.auto_approve then 'approved' else 'pending' end;
      new.queue_status       := 'waiting';
      new.lyrics_status      := 'not_available';
    end if;
  end if;

  -- NEW (2): same rule as on update
  if new.application_status in ('cancelled', 'rejected') and new.queue_status in ('next', 'performing') then
    new.queue_status := 'waiting';
  end if;

  if v_event.max_performances is not null then
    select count(*) into v_count from public.performances
    where event_id = new.event_id and application_status in ('pending', 'approved');
    if v_count >= v_event.max_performances then
      raise exception 'maximum number of performances reached' using errcode = 'P0001';
    end if;
  end if;

  if new.owner_user_id is not null then
    select display_name into new.owner_display_name from public.profiles where id = new.owner_user_id;
  end if;
  if new.owner_display_name is null then
    raise exception 'owner_display_name is required for manually added performances' using errcode = '23502';
  end if;

  select coalesce(max(queue_position), 0) + 1 into new.queue_position
  from public.performances where event_id = new.event_id;

  return new;
end;
$$;

-- Used by the performances_update_own and participants_*_own RLS policies and by
-- save_my_application. NEW (3): not once the performance is on stage or finished.
create or replace function private.can_edit_performance(p_performance_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.performances p
    where p.id = p_performance_id
      and p.owner_user_id = (select auth.uid())
      and p.application_status in ('pending', 'approved')
      and (p.queue_status not in ('performing', 'completed') or private.is_admin())
      and private.is_registration_open(p.event_id)
  );
$$;

create or replace function public.save_my_application(
  p_event_id         uuid,
  p_performance_type public.performance_type,
  p_song_title       text,
  p_artist           text,
  p_track_url        text,
  p_source_platform  text,
  p_additional_notes text,
  p_participants     jsonb default '[]'::jsonb
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_uid      uuid := (select auth.uid());
  v_perf_id  uuid;
  v_count    integer := coalesce(jsonb_array_length(p_participants), 0);
  v_item     jsonb;
  v_user_id  uuid;
  v_name     text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not private.is_active_user() then
    raise exception 'account is disabled' using errcode = '42501';
  end if;
  -- NEW (3): clear message instead of a generic failure (cancelled rows count too)
  if not private.is_admin() and exists (
    select 1 from public.performances
    where event_id = p_event_id and owner_user_id = v_uid and queue_status in ('performing', 'completed')
  ) then
    raise exception 'you have already performed in this event' using errcode = 'P0001';
  end if;
  if not private.is_registration_open(p_event_id) then
    raise exception 'registration is closed' using errcode = 'P0001';
  end if;

  if p_performance_type = 'solo' and v_count <> 0 then
    raise exception 'solo performances cannot have additional performers' using errcode = 'P0001';
  elsif p_performance_type = 'duet' and v_count <> 1 then
    raise exception 'a duet has exactly one additional performer' using errcode = 'P0001';
  elsif p_performance_type = 'group' and (v_count < 2 or v_count > 9) then
    raise exception 'a group has 2 to 9 additional performers' using errcode = 'P0001';
  end if;

  select id into v_perf_id from public.performances
  where event_id = p_event_id and owner_user_id = v_uid and application_status <> 'cancelled'
  for update;

  if v_perf_id is null then
    insert into public.performances
      (event_id, owner_user_id, owner_display_name, song_title, artist, track_url, source_platform, performance_type, additional_notes)
    values
      (p_event_id, v_uid, '-', p_song_title, p_artist, p_track_url, p_source_platform, p_performance_type, p_additional_notes)
    returning id into v_perf_id;
  else
    if not private.can_edit_performance(v_perf_id) then
      raise exception 'this application can no longer be edited' using errcode = 'P0001';
    end if;
    update public.performances
    set song_title = p_song_title, artist = p_artist, track_url = p_track_url,
        source_platform = p_source_platform, performance_type = p_performance_type,
        additional_notes = p_additional_notes
    where id = v_perf_id;
    delete from public.performance_participants where performance_id = v_perf_id;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_participants, '[]'::jsonb)) loop
    v_user_id := nullif(v_item->>'user_id', '')::uuid;
    v_name    := btrim(coalesce(v_item->>'display_name', ''));
    if v_user_id is not null then
      if v_user_id = v_uid then
        raise exception 'you are already the main performer' using errcode = 'P0001';
      end if;
      select display_name into v_name from public.profiles where id = v_user_id and status = 'active';
      if v_name is null then
        raise exception 'participant not found' using errcode = 'P0001';
      end if;
    end if;
    insert into public.performance_participants (performance_id, user_id, display_name)
    values (v_perf_id, v_user_id, v_name);
  end loop;

  return v_perf_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Repair: free slots still held by cancelled / rejected applications.
-- Checked on 2026-12-22: 0 such rows in production.
-- ---------------------------------------------------------------------------
do $$
declare v_count integer;
begin
  update public.performances set queue_status = 'waiting'
  where application_status in ('cancelled', 'rejected') and queue_status in ('next', 'performing');
  get diagnostics v_count = row_count;
  raise notice 'stuck queue rows moved to waiting: %', v_count;
end $$;
