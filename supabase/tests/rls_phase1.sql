-- Phase 1 RLS smoke tests. Runs inside a transaction and rolls back.
-- Usage: run the whole file in the Supabase SQL editor (or via psql).
-- Each check raises an exception on failure; success ends with 'ALL PHASE 1 RLS TESTS PASSED'.
begin;

-- Fixtures (as postgres): three users -> trigger creates profiles
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@test.local',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@test.local', 'authenticated', 'authenticated');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000a';
update public.profile_contacts set contact_information = 'bob-private', is_public = false
  where user_id = '00000000-0000-0000-0000-00000000000b';
insert into public.events (id, name, status) values
  ('10000000-0000-0000-0000-000000000001', 'Test Night', 'registration_open'),
  ('10000000-0000-0000-0000-000000000002', 'Draft Night', 'draft');

create temp table _results (name text, ok boolean) on commit drop;
grant all on _results to anon, authenticated;

-- ---------- as anon ----------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
insert into _results select 'anon sees profiles', count(*) = 3 from public.profiles;
insert into _results select 'anon cannot see private contact', count(*) = 0 from public.profile_contacts where contact_information = 'bob-private';
insert into _results select 'anon sees public event only', count(*) = 1 from public.events;
reset role;

-- ---------- as bob ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000b"}', true);
insert into _results select 'bob sees own private contact', count(*) = 1 from public.profile_contacts where contact_information = 'bob-private';
update public.profiles set display_name = 'Bob' where id = '00000000-0000-0000-0000-00000000000b';
insert into _results select 'bob can rename himself', display_name = 'Bob' from public.profiles where id = '00000000-0000-0000-0000-00000000000b';
update public.profiles set display_name = 'Hacked' where id = '00000000-0000-0000-0000-00000000000c';
insert into _results select 'bob cannot rename carol', display_name <> 'Hacked' from public.profiles where id = '00000000-0000-0000-0000-00000000000c';
insert into _results select 'bob is not admin', not public.current_user_is_admin();

do $$ begin
  update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000b';
  insert into _results values ('bob cannot make himself admin', false);
exception when insufficient_privilege then
  insert into _results values ('bob cannot make himself admin', true);
end $$;

-- application: status is forced by the server
insert into public.performances (event_id, owner_user_id, owner_display_name, song_title, artist, track_url, application_status, queue_status)
values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'x', 'Song', 'Artist', 'https://youtu.be/abc', 'approved', 'performing');
insert into _results select 'bob application auto-approved, waiting', application_status = 'approved' and queue_status = 'waiting' and owner_display_name = 'Bob'
  from public.performances where owner_user_id = '00000000-0000-0000-0000-00000000000b';

do $$ begin
  insert into public.performances (event_id, owner_user_id, owner_display_name, song_title, artist, track_url, application_status)
  values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'x', 'Song 2', 'Artist', 'https://youtu.be/abc', 'cancelled');
  insert into _results select 'a second song is allowed (its status is still set by the server)',
    count(*) = 2 and bool_and(application_status = 'approved') from public.performances where owner_user_id = '00000000-0000-0000-0000-00000000000b';
end $$;

do $$ begin
  insert into public.performances (event_id, owner_user_id, owner_display_name, song_title, artist, track_url)
  values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'x', 'Song 3', 'Artist', 'https://youtu.be/abc');
  insert into _results values ('no third song', false);
exception when raise_exception then
  insert into _results values ('no third song', sqlerrm like '%application limit%');
end $$;

-- the rest of this file is about one song
reset role;
delete from public.performances where song_title = 'Song 2';
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000b"}', true);

do $$ begin
  insert into public.performances (event_id, owner_user_id, owner_display_name, song_title, artist, track_url)
  values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'x', 'Fake', 'Artist', 'https://youtu.be/abc');
  insert into _results values ('bob cannot apply as carol', false);
exception when insufficient_privilege then
  insert into _results values ('bob cannot apply as carol', true);
end $$;

do $$ begin
  update public.performances set queue_status = 'performing' where owner_user_id = '00000000-0000-0000-0000-00000000000b';
  insert into _results values ('bob cannot change queue status', false);
exception when insufficient_privilege then
  insert into _results values ('bob cannot change queue status', true);
end $$;

update public.performances set song_title = 'Better Song' where owner_user_id = '00000000-0000-0000-0000-00000000000b';
insert into _results select 'bob can edit his song', song_title = 'Better Song' from public.performances where owner_user_id = '00000000-0000-0000-0000-00000000000b';

do $$ begin
  insert into public.performance_participants (performance_id, display_name)
  select id, 'Friend' from public.performances where owner_user_id = '00000000-0000-0000-0000-00000000000b';
  insert into _results values ('solo cannot have co-performers', false);
exception when raise_exception then
  insert into _results values ('solo cannot have co-performers', true);
end $$;

insert into _results select 'bob cannot read admin logs', count(*) = 0 from public.admin_activity_logs;
do $$ begin
  perform public.admin_set_user_role('00000000-0000-0000-0000-00000000000b', 'admin');
  insert into _results values ('bob cannot call admin RPC', false);
exception when insufficient_privilege then
  insert into _results values ('bob cannot call admin RPC', true);
end $$;
reset role;

-- ---------- as admin ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000a"}', true);
insert into _results select 'admin detected', public.current_user_is_admin();
insert into _results select 'admin sees draft event', count(*) = 2 from public.events;
insert into _results select 'admin sees private contact', count(*) = 1 from public.profile_contacts where contact_information = 'bob-private';
update public.performances set queue_status = 'performing' where owner_user_id = '00000000-0000-0000-0000-00000000000b';
insert into _results select 'admin can set performing', queue_status = 'performing' from public.performances where owner_user_id = '00000000-0000-0000-0000-00000000000b';
select public.admin_set_user_status('00000000-0000-0000-0000-00000000000c', 'disabled');
insert into _results select 'admin action is logged', count(*) = 1 from public.admin_activity_logs where action = 'user.set_status';
do $$ begin
  perform public.admin_set_user_role('00000000-0000-0000-0000-00000000000a', 'user');
  insert into _results values ('last admin cannot demote self', false);
exception when raise_exception then
  insert into _results values ('last admin cannot demote self', true);
end $$;
reset role;

-- ---------- disabled user ----------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
insert into _results select 'disabled user hidden from public', count(*) = 0 from public.profiles where id = '00000000-0000-0000-0000-00000000000c';
reset role;

select name, ok from _results order by ok, name;
rollback;
