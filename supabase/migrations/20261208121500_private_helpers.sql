-- =============================================================================
-- Hardening: move internal helper and trigger functions out of the API-exposed
-- `public` schema into `private`, so they cannot be called via /rest/v1/rpc.
-- ALTER ... SET SCHEMA keeps function OIDs, so existing RLS policies and
-- triggers keep working; bodies that call other helpers are redefined below.
-- Intentional RPCs (admin_set_user_role, admin_set_user_status,
-- request_account_deletion, cancel_account_deletion) stay in `public`.
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;   -- needed for RLS policy evaluation only

alter function public.is_admin()                         set schema private;
alter function public.is_active_user()                   set schema private;
alter function public.is_performance_member(uuid)        set schema private;
alter function public.is_registration_open(uuid)         set schema private;
alter function public.can_edit_performance(uuid)         set schema private;
alter function public.is_end_user_request()              set schema private;
alter function public.guard_bypassed()                   set schema private;
alter function public.log_admin_action(text, text, text, jsonb) set schema private;
alter function public.set_updated_at()                   set schema private;
alter function public.handle_new_user()                  set schema private;
alter function public.profiles_guard()                   set schema private;
alter function public.performances_before_insert()       set schema private;
alter function public.performances_before_update()       set schema private;
alter function public.participants_limit()               set schema private;

-- Trigger functions: nobody needs EXECUTE (triggers fire regardless)
revoke execute on function private.set_updated_at()             from public, anon, authenticated;
revoke execute on function private.handle_new_user()            from public, anon, authenticated;
revoke execute on function private.profiles_guard()             from public, anon, authenticated;
revoke execute on function private.performances_before_insert() from public, anon, authenticated;
revoke execute on function private.performances_before_update() from public, anon, authenticated;
revoke execute on function private.participants_limit()         from public, anon, authenticated;
revoke execute on function private.log_admin_action(text, text, text, jsonb) from public, anon, authenticated;

-- Helpers used inside RLS policies must stay executable by API roles
grant execute on function private.is_admin()                  to anon, authenticated;
grant execute on function private.is_active_user()            to anon, authenticated;
grant execute on function private.is_performance_member(uuid) to anon, authenticated;
grant execute on function private.is_registration_open(uuid)  to anon, authenticated;
grant execute on function private.can_edit_performance(uuid)  to anon, authenticated;
grant execute on function private.is_end_user_request()       to anon, authenticated;
grant execute on function private.guard_bypassed()            to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Redefine bodies that referenced helpers via `public.`
-- ---------------------------------------------------------------------------
create or replace function private.can_edit_performance(p_performance_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.performances p
    where p.id = p_performance_id
      and p.owner_user_id = (select auth.uid())
      and p.application_status in ('pending', 'approved')
      and private.is_registration_open(p.event_id)
  );
$$;

create or replace function private.log_admin_action(
  p_action text, p_entity_type text, p_entity_id text, p_details jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  insert into public.admin_activity_logs (admin_user_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb));
end;
$$;

create or replace function private.profiles_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if private.is_end_user_request() and not private.guard_bypassed() then
    if new.id is distinct from old.id
       or new.role is distinct from old.role
       or new.status is distinct from old.status
       or new.deletion_requested_at is distinct from old.deletion_requested_at then
      raise exception 'role, status and deletion fields can only be changed through dedicated actions'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.performances_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_event   public.events%rowtype;
  v_count   integer;
begin
  select * into v_event from public.events where id = new.event_id;
  if not found then
    raise exception 'event not found' using errcode = '23503';
  end if;

  if private.is_end_user_request() and not private.is_admin() then
    if new.owner_user_id is distinct from (select auth.uid()) then
      raise exception 'applications must belong to the current user' using errcode = '42501';
    end if;
    if not private.is_registration_open(new.event_id) then
      raise exception 'registration is closed' using errcode = 'P0001';
    end if;
    new.application_status := case when v_event.auto_approve then 'approved' else 'pending' end;
    new.queue_status       := 'waiting';
    new.lyrics_status      := 'not_available';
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

create or replace function private.performances_before_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if private.is_end_user_request() and not private.is_admin() and not private.guard_bypassed() then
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
  return new;
end;
$$;

create or replace function public.admin_set_user_role(p_user_id uuid, p_role public.user_role)
returns void language plpgsql security definer set search_path = '' as $$
declare v_admins integer;
begin
  if not private.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_role = 'user' then
    select count(*) into v_admins from public.profiles where role = 'admin' and status = 'active' and id <> p_user_id;
    if v_admins = 0 then
      raise exception 'cannot remove the last administrator' using errcode = 'P0001';
    end if;
  end if;
  perform set_config('app.bypass_guard', 'on', true);
  update public.profiles set role = p_role where id = p_user_id;
  perform set_config('app.bypass_guard', 'off', true);
  perform private.log_admin_action('user.set_role', 'profile', p_user_id::text, jsonb_build_object('role', p_role));
end;
$$;

create or replace function public.admin_set_user_status(p_user_id uuid, p_status public.account_status)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'you cannot change your own status' using errcode = 'P0001';
  end if;
  perform set_config('app.bypass_guard', 'on', true);
  update public.profiles set status = p_status where id = p_user_id;
  perform set_config('app.bypass_guard', 'off', true);
  perform private.log_admin_action('user.set_status', 'profile', p_user_id::text, jsonb_build_object('status', p_status));
end;
$$;

-- Convenience for the UI: is the current user an admin? (safe: reveals only own role)
create or replace function public.current_user_is_admin()
returns boolean language sql stable security invoker set search_path = '' as $$
  select private.is_admin();
$$;
revoke execute on function public.current_user_is_admin() from public, anon;
grant  execute on function public.current_user_is_admin() to authenticated;
