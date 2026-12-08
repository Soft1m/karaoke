-- =============================================================================
-- Karaoke Community Platform — initial schema (Phase 1)
-- Tables for the full MVP, enums, helper functions, guard triggers, RLS.
-- Voting / leaderboard RPCs arrive in the Phase 3 migration.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role          as enum ('user', 'admin');
create type public.account_status     as enum ('active', 'disabled');
create type public.event_status       as enum ('draft', 'registration_open', 'registration_closed', 'live', 'completed');
create type public.performance_type   as enum ('solo', 'duet', 'group');
create type public.application_status as enum ('pending', 'approved', 'rejected', 'cancelled');
create type public.queue_status       as enum ('waiting', 'next', 'performing', 'completed', 'skipped');
create type public.lyrics_status      as enum ('not_available', 'pending', 'draft', 'ready', 'verified');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.profiles (
  id                     uuid primary key references auth.users (id) on delete cascade,
  display_name           text not null check (char_length(btrim(display_name)) between 1 and 40),
  discord_nickname       text check (char_length(discord_nickname) <= 64),
  twitch_nickname        text check (char_length(twitch_nickname) <= 64),
  avatar_url             text check (avatar_url ~* '^https://' and char_length(avatar_url) <= 500),
  locale                 text not null default 'en' check (locale in ('en', 'uk')),
  role                   public.user_role not null default 'user',
  status                 public.account_status not null default 'active',
  deletion_requested_at  timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
comment on table public.profiles is 'Public profile. Never stores email or password — those live only in auth.users.';

create table public.profile_contacts (
  user_id              uuid primary key references public.profiles (id) on delete cascade,
  contact_information  text check (char_length(contact_information) <= 200),
  is_public            boolean not null default false,
  updated_at           timestamptz not null default now()
);
comment on table public.profile_contacts is 'Separate table so that private contact info can never leak through a public profile query.';

create table public.events (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null check (char_length(btrim(name)) between 1 and 120),
  description           text check (char_length(description) <= 5000),
  starts_at             timestamptz,
  registration_start    timestamptz,
  registration_end      timestamptz,
  max_performances      integer check (max_performances > 0),
  cover_url             text check (cover_url ~* '^https://'),
  status                public.event_status not null default 'draft',
  is_public             boolean not null default true,
  auto_approve          boolean not null default true,
  voting_open           boolean not null default false,
  rating_min            smallint not null default 1,
  rating_max            smallint not null default 10,
  results_finalized_at  timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (rating_min >= 0 and rating_max > rating_min and rating_max <= 100),
  check (registration_end is null or registration_start is null or registration_end > registration_start)
);

create table public.performances (
  id                  uuid primary key default gen_random_uuid(),
  event_id            uuid not null references public.events (id) on delete cascade,
  owner_user_id       uuid references public.profiles (id) on delete set null,
  owner_display_name  text not null,               -- snapshot, survives account deletion
  song_title          text not null check (char_length(btrim(song_title)) between 1 and 200),
  artist              text not null check (char_length(btrim(artist)) between 1 and 200),
  track_url           text not null check (track_url ~* '^https?://' and char_length(track_url) <= 1000),
  source_platform     text not null default 'other'
                        check (source_platform in ('youtube', 'spotify', 'soundcloud', 'apple_music', 'yandex', 'other')),
  performance_type    public.performance_type not null default 'solo',
  application_status  public.application_status not null default 'pending',
  queue_status        public.queue_status not null default 'waiting',
  queue_position      integer not null default 0,
  additional_notes    text check (char_length(additional_notes) <= 1000),
  lyrics_status       public.lyrics_status not null default 'not_available',  -- prepared for Karaoke Mode
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index performances_event_queue_idx on public.performances (event_id, queue_position);
create index performances_owner_idx on public.performances (owner_user_id);
-- One active application per user per event
create unique index performances_one_per_user_idx
  on public.performances (event_id, owner_user_id)
  where owner_user_id is not null and application_status <> 'cancelled';
-- At most one "performing" and one "next" per event
create unique index performances_one_performing_idx on public.performances (event_id) where queue_status = 'performing';
create unique index performances_one_next_idx       on public.performances (event_id) where queue_status = 'next';

create table public.performance_participants (
  id              uuid primary key default gen_random_uuid(),
  performance_id  uuid not null references public.performances (id) on delete cascade,
  user_id         uuid references public.profiles (id) on delete set null,   -- null = no platform account
  display_name    text not null check (char_length(btrim(display_name)) between 1 and 40),
  created_at      timestamptz not null default now()
);
create index performance_participants_perf_idx on public.performance_participants (performance_id);
create index performance_participants_user_idx on public.performance_participants (user_id);
create unique index performance_participants_unique_user
  on public.performance_participants (performance_id, user_id) where user_id is not null;

create table public.votes (
  id              uuid primary key default gen_random_uuid(),
  performance_id  uuid not null references public.performances (id) on delete cascade,
  voter_user_id   uuid references public.profiles (id) on delete set null,
  rating          smallint not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint votes_one_per_user unique (performance_id, voter_user_id)
);
create index votes_voter_idx on public.votes (voter_user_id);

create table public.performance_scores (
  performance_id  uuid primary key references public.performances (id) on delete cascade,
  event_id        uuid not null references public.events (id) on delete cascade,
  vote_count      integer not null default 0,
  total_points    integer not null default 0,
  average_rating  numeric(5,2) not null default 0,
  updated_at      timestamptz not null default now()
);
create index performance_scores_event_idx on public.performance_scores (event_id);

create table public.event_results (
  event_id        uuid not null references public.events (id) on delete cascade,
  performance_id  uuid not null references public.performances (id) on delete cascade,
  position        integer not null,
  average_rating  numeric(5,2) not null,
  vote_count      integer not null,
  total_points    integer not null,
  finalized_at    timestamptz not null default now(),
  primary key (event_id, performance_id)
);

create table public.admin_activity_logs (
  id             bigint generated always as identity primary key,
  admin_user_id  uuid references public.profiles (id) on delete set null,
  action         text not null,
  entity_type    text not null,
  entity_id      text,
  details        jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now()
);
create index admin_activity_logs_created_idx on public.admin_activity_logs (created_at desc);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer, fixed search_path)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and status = 'active'
  );
$$;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and status = 'active'
  );
$$;

-- Is the current user the owner or a registered co-performer of a performance?
create or replace function public.is_performance_member(p_performance_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.performances p
    where p.id = p_performance_id and p.owner_user_id = (select auth.uid())
  ) or exists (
    select 1 from public.performance_participants pp
    where pp.performance_id = p_performance_id and pp.user_id = (select auth.uid())
  );
$$;

-- Is registration currently open for an event?
create or replace function public.is_registration_open(p_event_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.events e
    where e.id = p_event_id
      and e.status = 'registration_open'
      and (e.registration_start is null or now() >= e.registration_start)
      and (e.registration_end   is null or now() <  e.registration_end)
  );
$$;

-- Can the current (non-admin) user edit this performance application?
create or replace function public.can_edit_performance(p_performance_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.performances p
    where p.id = p_performance_id
      and p.owner_user_id = (select auth.uid())
      and p.application_status in ('pending', 'approved')
      and public.is_registration_open(p.event_id)
  );
$$;

-- True when the call comes from an end-user JWT (anon/authenticated), i.e. not
-- from the SQL editor, migrations or the service role.
create or replace function public.is_end_user_request()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(auth.role(), '') in ('anon', 'authenticated');
$$;

-- Internal escape hatch for trusted security-definer RPCs.
create or replace function public.guard_bypassed()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(current_setting('app.bypass_guard', true), '') = 'on';
$$;

create or replace function public.log_admin_action(
  p_action text, p_entity_type text, p_entity_id text, p_details jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  insert into public.admin_activity_logs (admin_user_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- Generic triggers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_updated_at          before update on public.profiles          for each row execute function public.set_updated_at();
create trigger profile_contacts_updated_at  before update on public.profile_contacts  for each row execute function public.set_updated_at();
create trigger events_updated_at            before update on public.events            for each row execute function public.set_updated_at();
create trigger performances_updated_at      before update on public.performances      for each row execute function public.set_updated_at();
create trigger votes_updated_at             before update on public.votes             for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Auth: create a profile automatically after the first successful sign-in
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Display name is deliberately NOT derived from the email address.
  insert into public.profiles (id, display_name)
  values (new.id, 'Singer-' || upper(substr(replace(new.id::text, '-', ''), 1, 5)));
  insert into public.profile_contacts (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Guard: users cannot change their own role / status via direct updates
-- ---------------------------------------------------------------------------
create or replace function public.profiles_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if public.is_end_user_request() and not public.guard_bypassed() then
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
create trigger profiles_guard before update on public.profiles for each row execute function public.profiles_guard();

-- ---------------------------------------------------------------------------
-- Guard: performance applications
-- ---------------------------------------------------------------------------
create or replace function public.performances_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_event   public.events%rowtype;
  v_count   integer;
begin
  select * into v_event from public.events where id = new.event_id;
  if not found then
    raise exception 'event not found' using errcode = '23503';
  end if;

  if public.is_end_user_request() and not public.is_admin() then
    if new.owner_user_id is distinct from (select auth.uid()) then
      raise exception 'applications must belong to the current user' using errcode = '42501';
    end if;
    if not public.is_registration_open(new.event_id) then
      raise exception 'registration is closed' using errcode = 'P0001';
    end if;
    -- Users never choose these values themselves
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
create trigger performances_before_insert before insert on public.performances
  for each row execute function public.performances_before_insert();

create or replace function public.performances_before_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if public.is_end_user_request() and not public.is_admin() and not public.guard_bypassed() then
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
create trigger performances_before_update before update on public.performances
  for each row execute function public.performances_before_update();

-- Co-performer limits: duet = 1 additional performer, group = up to 9.
create or replace function public.participants_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_type  public.performance_type;
  v_count integer;
begin
  select performance_type into v_type from public.performances where id = new.performance_id;
  select count(*) into v_count from public.performance_participants where performance_id = new.performance_id;
  if v_type = 'solo' then
    raise exception 'solo performances cannot have additional performers' using errcode = 'P0001';
  elsif v_type = 'duet' and v_count >= 1 then
    raise exception 'a duet has exactly one additional performer' using errcode = 'P0001';
  elsif v_type = 'group' and v_count >= 9 then
    raise exception 'a group can have at most 9 additional performers' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger participants_limit before insert on public.performance_participants
  for each row execute function public.participants_limit();

-- ---------------------------------------------------------------------------
-- Admin RPCs for profile role / status (logged)
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_user_role(p_user_id uuid, p_role public.user_role)
returns void language plpgsql security definer set search_path = '' as $$
declare v_admins integer;
begin
  if not public.is_admin() then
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
  perform public.log_admin_action('user.set_role', 'profile', p_user_id::text, jsonb_build_object('role', p_role));
end;
$$;

create or replace function public.admin_set_user_status(p_user_id uuid, p_status public.account_status)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'you cannot change your own status' using errcode = 'P0001';
  end if;
  perform set_config('app.bypass_guard', 'on', true);
  update public.profiles set status = p_status where id = p_user_id;
  perform set_config('app.bypass_guard', 'off', true);
  perform public.log_admin_action('user.set_status', 'profile', p_user_id::text, jsonb_build_object('status', p_status));
end;
$$;

-- Account deletion with a 7-day grace period (processing job arrives in Phase 4)
create or replace function public.request_account_deletion()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  perform set_config('app.bypass_guard', 'on', true);
  update public.profiles set deletion_requested_at = now()
  where id = (select auth.uid()) and deletion_requested_at is null;
  perform set_config('app.bypass_guard', 'off', true);
end;
$$;

create or replace function public.cancel_account_deletion()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.bypass_guard', 'on', true);
  update public.profiles set deletion_requested_at = null where id = (select auth.uid());
  perform set_config('app.bypass_guard', 'off', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles                 enable row level security;
alter table public.profile_contacts         enable row level security;
alter table public.events                   enable row level security;
alter table public.performances             enable row level security;
alter table public.performance_participants enable row level security;
alter table public.votes                    enable row level security;
alter table public.performance_scores       enable row level security;
alter table public.event_results            enable row level security;
alter table public.admin_activity_logs      enable row level security;

-- profiles: public columns readable by everyone; disabled accounts hidden from the public
create policy profiles_select on public.profiles for select to anon, authenticated
  using (status = 'active' or id = (select auth.uid()) or (select public.is_admin()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid()) and status = 'active')
  with check (id = (select auth.uid()));
create policy profiles_update_admin on public.profiles for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- profile_contacts: public only when the owner opted in
create policy contacts_select on public.profile_contacts for select to anon, authenticated
  using (is_public or user_id = (select auth.uid()) or (select public.is_admin()));
create policy contacts_update_own on public.profile_contacts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy contacts_update_admin on public.profile_contacts for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- events
create policy events_select on public.events for select to anon, authenticated
  using ((is_public and status <> 'draft') or (select public.is_admin()));
create policy events_admin_insert on public.events for insert to authenticated with check ((select public.is_admin()));
create policy events_admin_update on public.events for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy events_admin_delete on public.events for delete to authenticated using ((select public.is_admin()));

-- performances
create policy performances_select on public.performances for select to anon, authenticated
  using (
    (application_status = 'approved' and exists (
       select 1 from public.events e where e.id = event_id and e.is_public and e.status <> 'draft'))
    or owner_user_id = (select auth.uid())
    or (select public.is_admin())
  );
create policy performances_insert_own on public.performances for insert to authenticated
  with check (owner_user_id = (select auth.uid()) and (select public.is_active_user()));
create policy performances_insert_admin on public.performances for insert to authenticated
  with check ((select public.is_admin()));
create policy performances_update_own on public.performances for update to authenticated
  using (public.can_edit_performance(id) and (select public.is_active_user()))
  with check (owner_user_id = (select auth.uid()));
create policy performances_update_admin on public.performances for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy performances_delete_admin on public.performances for delete to authenticated
  using ((select public.is_admin()));

-- performance_participants
create policy participants_select on public.performance_participants for select to anon, authenticated
  using (exists (select 1 from public.performances p where p.id = performance_id));  -- inherits performances RLS
create policy participants_write_own on public.performance_participants for insert to authenticated
  with check (public.can_edit_performance(performance_id));
create policy participants_delete_own on public.performance_participants for delete to authenticated
  using (public.can_edit_performance(performance_id));
create policy participants_admin_all on public.performance_participants for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- votes: users see only their own; writes go through the Phase 3 RPC
create policy votes_select on public.votes for select to authenticated
  using (voter_user_id = (select auth.uid()) or (select public.is_admin()));
create policy votes_admin_delete on public.votes for delete to authenticated
  using ((select public.is_admin()));

-- scores: admin only (public leaderboard exposes positions via a function)
create policy scores_select_admin on public.performance_scores for select to authenticated
  using ((select public.is_admin()));
create policy results_select_admin on public.event_results for select to authenticated
  using ((select public.is_admin()));

-- admin logs
create policy logs_select_admin on public.admin_activity_logs for select to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Privileges: helper / admin functions are not callable by anon
-- ---------------------------------------------------------------------------
revoke execute on function public.log_admin_action(text, text, text, jsonb) from public, anon;
revoke execute on function public.admin_set_user_role(uuid, public.user_role) from public, anon;
revoke execute on function public.admin_set_user_status(uuid, public.account_status) from public, anon;
revoke execute on function public.request_account_deletion() from public, anon;
revoke execute on function public.cancel_account_deletion() from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant  execute on function public.log_admin_action(text, text, text, jsonb) to authenticated;
grant  execute on function public.admin_set_user_role(uuid, public.user_role) to authenticated;
grant  execute on function public.admin_set_user_status(uuid, public.account_status) to authenticated;
grant  execute on function public.request_account_deletion() to authenticated;
grant  execute on function public.cancel_account_deletion() to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: queue and event changes are broadcast (clients refetch via RLS)
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.performances;
alter publication supabase_realtime add table public.events;
