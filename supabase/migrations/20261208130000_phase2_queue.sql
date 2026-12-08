-- =============================================================================
-- Phase 2: applications and live queue
--  * save_my_application  — atomic create/update of the user's application + co-performers
--  * set_queue_status / advance_queue / reorder_queue / admin_remove_performance — admin queue RPCs
--  * audit trigger        — direct admin edits of events/performances go to admin_activity_logs
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Self-applications always get server-chosen statuses, even when the applicant
-- is an admin (admins adding someone else's performance keep full control).
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- Application: create or update the caller's application atomically.
-- p_participants: [{"user_id": uuid|null, "display_name": text}, …]
-- Runs as the caller (security invoker) so RLS and guard triggers still apply.
-- ---------------------------------------------------------------------------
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
revoke execute on function public.save_my_application(uuid, public.performance_type, text, text, text, text, text, jsonb) from public, anon;
grant  execute on function public.save_my_application(uuid, public.performance_type, text, text, text, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Admin queue RPCs (security definer, admin-checked, one log entry each)
-- ---------------------------------------------------------------------------
create or replace function private.require_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function private.require_admin() from public, anon, authenticated;

create or replace function public.set_queue_status(p_performance_id uuid, p_status public.queue_status)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_perf public.performances%rowtype;
begin
  perform private.require_admin();
  select * into v_perf from public.performances where id = p_performance_id for update;
  if not found then
    raise exception 'performance not found' using errcode = 'P0002';
  end if;
  if v_perf.application_status <> 'approved' then
    raise exception 'only approved performances can be in the queue' using errcode = 'P0001';
  end if;

  perform set_config('app.bypass_guard', 'on', true);
  -- Only one performer and one "next" at a time
  if p_status = 'performing' then
    update public.performances set queue_status = 'completed'
    where event_id = v_perf.event_id and queue_status = 'performing' and id <> p_performance_id;
  elsif p_status = 'next' then
    update public.performances set queue_status = 'waiting'
    where event_id = v_perf.event_id and queue_status = 'next' and id <> p_performance_id;
  end if;
  update public.performances set queue_status = p_status where id = p_performance_id;
  perform set_config('app.bypass_guard', 'off', true);

  perform private.log_admin_action('queue.set_status', 'performance', p_performance_id::text,
    jsonb_build_object('from', v_perf.queue_status, 'to', p_status, 'song', v_perf.song_title, 'performer', v_perf.owner_display_name));
end;
$$;

-- One click during the show: performing → completed, next → performing, first waiting → next.
create or replace function public.advance_queue(p_event_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_next    uuid;
  v_waiting uuid;
begin
  perform private.require_admin();
  perform set_config('app.bypass_guard', 'on', true);

  update public.performances set queue_status = 'completed'
  where event_id = p_event_id and queue_status = 'performing';

  select id into v_next from public.performances
  where event_id = p_event_id and queue_status = 'next' and application_status = 'approved';
  if v_next is null then
    select id into v_next from public.performances
    where event_id = p_event_id and queue_status = 'waiting' and application_status = 'approved'
    order by queue_position limit 1;
  end if;
  if v_next is not null then
    update public.performances set queue_status = 'performing' where id = v_next;
  end if;

  select id into v_waiting from public.performances
  where event_id = p_event_id and queue_status = 'waiting' and application_status = 'approved'
  order by queue_position limit 1;
  if v_waiting is not null then
    update public.performances set queue_status = 'next' where id = v_waiting;
  end if;

  perform set_config('app.bypass_guard', 'off', true);
  perform private.log_admin_action('queue.advance', 'event', p_event_id::text,
    jsonb_build_object('performing', v_next, 'next', v_waiting));
end;
$$;

-- p_ids: performance ids in the new order (any subset of the event's performances)
create or replace function public.reorder_queue(p_event_id uuid, p_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  perform set_config('app.bypass_guard', 'on', true);
  update public.performances p
  set queue_position = o.pos
  from unnest(p_ids) with ordinality as o(id, pos)
  where p.id = o.id and p.event_id = p_event_id;
  perform set_config('app.bypass_guard', 'off', true);
  perform private.log_admin_action('queue.reorder', 'event', p_event_id::text,
    jsonb_build_object('count', coalesce(array_length(p_ids, 1), 0)));
end;
$$;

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
  perform set_config('app.bypass_guard', 'on', true);
  delete from public.performances where id = p_performance_id;
  perform set_config('app.bypass_guard', 'off', true);
  perform private.log_admin_action('performance.delete', 'performance', p_performance_id::text,
    jsonb_build_object('song', v_perf.song_title, 'artist', v_perf.artist, 'performer', v_perf.owner_display_name));
end;
$$;

revoke execute on function public.set_queue_status(uuid, public.queue_status) from public, anon;
revoke execute on function public.advance_queue(uuid) from public, anon;
revoke execute on function public.reorder_queue(uuid, uuid[]) from public, anon;
revoke execute on function public.admin_remove_performance(uuid) from public, anon;
grant  execute on function public.set_queue_status(uuid, public.queue_status) to authenticated;
grant  execute on function public.advance_queue(uuid) to authenticated;
grant  execute on function public.reorder_queue(uuid, uuid[]) to authenticated;
grant  execute on function public.admin_remove_performance(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Audit: direct admin edits of events / performances (RPCs log themselves)
-- ---------------------------------------------------------------------------
create or replace function private.audit_admin_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_details jsonb := '{}'::jsonb;
  v_id      text;
  v_key     text;
begin
  if not private.is_end_user_request() or private.guard_bypassed() or not private.is_admin() then
    return coalesce(new, old);
  end if;
  -- An admin editing their own application is a normal user action
  if tg_table_name = 'performances' then
    if (to_jsonb(coalesce(new, old))->>'owner_user_id') = (select auth.uid())::text then
      return coalesce(new, old);
    end if;
  end if;

  if tg_op = 'UPDATE' then
    for v_key in select key from jsonb_each(to_jsonb(new)) loop
      if v_key <> 'updated_at' and (to_jsonb(new)->v_key) is distinct from (to_jsonb(old)->v_key) then
        v_details := v_details || jsonb_build_object(v_key, jsonb_build_object('from', to_jsonb(old)->v_key, 'to', to_jsonb(new)->v_key));
      end if;
    end loop;
    if v_details = '{}'::jsonb then
      return new;
    end if;
    v_id := new.id::text;
  elsif tg_op = 'INSERT' then
    v_id := new.id::text;
    v_details := to_jsonb(new) - 'created_at' - 'updated_at';
  else
    v_id := old.id::text;
    v_details := to_jsonb(old) - 'created_at' - 'updated_at';
  end if;

  insert into public.admin_activity_logs (admin_user_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), tg_table_name || '.' || lower(tg_op), rtrim(tg_table_name, 's'), v_id, v_details);
  return coalesce(new, old);
end;
$$;
revoke execute on function private.audit_admin_change() from public, anon, authenticated;

create trigger events_audit after insert or update or delete on public.events
  for each row execute function private.audit_admin_change();
create trigger performances_audit after insert or update or delete on public.performances
  for each row execute function private.audit_admin_change();

-- Realtime should also see participant changes (for the queue cards)
alter publication supabase_realtime add table public.performance_participants;
