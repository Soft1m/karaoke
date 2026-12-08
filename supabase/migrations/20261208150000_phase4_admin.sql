-- =============================================================================
-- Phase 4: admin panel support
--  * account deletion: anonymize snapshots, delete auth user; admin "delete now";
--    daily pg_cron job for requests older than 7 days
--  * admin_save_performance: create/edit any application incl. co-performers (logged)
--  * audit trigger now also covers admin edits of other users' profiles
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Account deletion
-- ---------------------------------------------------------------------------
create or replace function private.delete_user_account(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.bypass_guard', 'on', true);
  -- Keep historical results, but without the person's name
  update public.performances set owner_display_name = 'Deleted user' where owner_user_id = p_user_id;
  update public.performance_participants set display_name = 'Deleted user' where user_id = p_user_id;
  -- Cascades: profiles, profile_contacts; FKs set null: performances.owner_user_id, votes.voter_user_id, participants.user_id
  delete from auth.users where id = p_user_id;
  perform set_config('app.bypass_guard', 'off', true);
end;
$$;
revoke execute on function private.delete_user_account(uuid) from public, anon, authenticated;

create or replace function public.admin_delete_user(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_profile public.profiles%rowtype;
begin
  perform private.require_admin();
  if p_user_id = (select auth.uid()) then
    raise exception 'you cannot delete your own account here' using errcode = 'P0001';
  end if;
  select * into v_profile from public.profiles where id = p_user_id;
  if not found then
    return;
  end if;
  perform private.log_admin_action('user.delete', 'profile', p_user_id::text,
    jsonb_build_object('display_name', v_profile.display_name, 'was_admin', v_profile.role = 'admin',
                       'requested_at', v_profile.deletion_requested_at));
  perform private.delete_user_account(p_user_id);
end;
$$;
revoke execute on function public.admin_delete_user(uuid) from public, anon;
grant  execute on function public.admin_delete_user(uuid) to authenticated;

create or replace function private.process_due_deletions()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_id    uuid;
  v_count integer := 0;
begin
  for v_id in
    select p.id from public.profiles p
    where p.deletion_requested_at is not null
      and p.deletion_requested_at <= now() - interval '7 days'
      -- never remove the last active administrator automatically
      and not (p.role = 'admin' and (select count(*) from public.profiles a where a.role = 'admin' and a.status = 'active') <= 1)
  loop
    perform private.delete_user_account(v_id);
    insert into public.admin_activity_logs (admin_user_id, action, entity_type, entity_id, details)
    values (null, 'user.delete_scheduled', 'profile', v_id::text, '{}'::jsonb);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke execute on function private.process_due_deletions() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('process-account-deletions', '23 3 * * *', $$select private.process_due_deletions()$$);

-- ---------------------------------------------------------------------------
-- Admin: create / edit any application (atomic, one log entry)
-- ---------------------------------------------------------------------------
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
revoke execute on function public.admin_save_performance(uuid, uuid, uuid, text, public.performance_type, text, text, text, text, text, public.application_status, jsonb) from public, anon;
grant  execute on function public.admin_save_performance(uuid, uuid, uuid, text, public.performance_type, text, text, text, text, text, public.application_status, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Audit: admin edits of other users' profiles
-- ---------------------------------------------------------------------------
create or replace function private.audit_admin_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_details jsonb := '{}'::jsonb;
  v_id      text;
  v_key     text;
  v_row     jsonb := to_jsonb(coalesce(new, old));
begin
  if not private.is_end_user_request() or private.guard_bypassed() or not private.is_admin() then
    return coalesce(new, old);
  end if;
  -- An admin editing their own application / profile is a normal user action
  if tg_table_name = 'performances' and (v_row->>'owner_user_id') = (select auth.uid())::text then
    return coalesce(new, old);
  end if;
  if tg_table_name = 'profiles' and (v_row->>'id') = (select auth.uid())::text then
    return coalesce(new, old);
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

create trigger profiles_audit after update on public.profiles
  for each row execute function private.audit_admin_change();
