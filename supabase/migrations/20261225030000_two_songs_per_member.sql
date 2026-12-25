-- A member may enter up to two songs in an event (was: one). A song keeps its place in that count once it has been
-- sung, even if the application is cancelled later, so nobody gets a third go.
-- save_my_application stays as it was for the site version that is live while this is applied.

drop index if exists public.performances_one_per_user_idx;
create index if not exists performances_event_owner_idx on public.performances (event_id, owner_user_id);

create or replace function private.performances_application_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_user_id is null
     or (new.application_status = 'cancelled' and new.queue_status not in ('performing', 'completed')) then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.owner_user_id is not distinct from new.owner_user_id and old.event_id = new.event_id
       and (old.application_status <> 'cancelled' or old.queue_status in ('performing', 'completed')) then
      return new; -- it already holds its place
    end if;
  end if;
  -- two requests at once must not both see one free place
  perform pg_advisory_xact_lock(hashtextextended('application:' || new.event_id || ':' || new.owner_user_id, 0));
  if (select count(*) from public.performances p
      where p.event_id = new.event_id and p.owner_user_id = new.owner_user_id and p.id <> new.id
        and (p.application_status <> 'cancelled' or p.queue_status in ('performing', 'completed'))) >= 2 then
    raise exception 'application limit reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- "z": runs after the other triggers have set the final status of a new row.
drop trigger if exists performances_z_application_limit on public.performances;
create trigger performances_z_application_limit
  before insert or update on public.performances
  for each row execute function private.performances_application_limit();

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

-- One application by its id; null creates another one.
create or replace function public.save_application(
  p_performance_id   uuid,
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
  v_perf_id  uuid := p_performance_id;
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

  if v_perf_id is null then
    insert into public.performances
      (event_id, owner_user_id, owner_display_name, song_title, artist, track_url, source_platform, performance_type, additional_notes)
    values
      (p_event_id, v_uid, '-', p_song_title, p_artist, p_track_url, p_source_platform, p_performance_type, p_additional_notes)
    returning id into v_perf_id;
  else
    perform 1 from public.performances
    where id = v_perf_id and event_id = p_event_id and owner_user_id = v_uid and application_status <> 'cancelled'
    for update;
    if not found or not private.can_edit_performance(v_perf_id) then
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
    insert into public.performance_participants (performance_id, user_id, display_name) values (v_perf_id, v_user_id, v_name);
  end loop;
  return v_perf_id;
end;
$$;

revoke execute on function public.save_application(uuid, uuid, public.performance_type, text, text, text, text, text, jsonb) from public, anon;
grant  execute on function public.save_application(uuid, uuid, public.performance_type, text, text, text, text, text, jsonb) to authenticated;
