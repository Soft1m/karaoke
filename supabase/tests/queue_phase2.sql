-- Phase 2 tests: applications + queue RPCs + audit log. Runs in a transaction and rolls back.
begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@test.local',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000d', 'dan@test.local',   'authenticated', 'authenticated');
update public.profiles set role = 'admin', display_name = 'Admin' where id = '00000000-0000-0000-0000-00000000000a';
update public.profiles set display_name = 'Bob'   where id = '00000000-0000-0000-0000-00000000000b';
update public.profiles set display_name = 'Carol' where id = '00000000-0000-0000-0000-00000000000c';
update public.profiles set display_name = 'Dan'   where id = '00000000-0000-0000-0000-00000000000d';
insert into public.events (id, name, status) values ('10000000-0000-0000-0000-000000000001', 'Test Night', 'registration_open');

create temp table _results (name text, ok boolean) on commit drop;
grant all on _results to anon, authenticated;

-- bob: duet with carol
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000b"}', true);
select public.save_my_application('10000000-0000-0000-0000-000000000001', 'duet', 'Song B', 'Artist', 'https://youtu.be/b', 'youtube', null,
  '[{"user_id":"00000000-0000-0000-0000-00000000000c","display_name":"ignored"}]');
insert into _results select 'duet saved with registered partner snapshot', count(*) = 1
  from public.performance_participants where display_name = 'Carol';
-- edit: switch to group with a guest + carol
select public.save_my_application('10000000-0000-0000-0000-000000000001', 'group', 'Song B2', 'Artist', 'https://youtu.be/b', 'youtube', 'note',
  '[{"user_id":"00000000-0000-0000-0000-00000000000c"},{"user_id":null,"display_name":"Guest"}]');
insert into _results select 'edit keeps one application', count(*) = 1 from public.performances where owner_user_id = '00000000-0000-0000-0000-00000000000b';
insert into _results select 'participants replaced', count(*) = 2 from public.performance_participants;
do $$ begin
  perform public.save_my_application('10000000-0000-0000-0000-000000000001', 'duet', 'X', 'Y', 'https://youtu.be/b', 'youtube', null, '[]');
  insert into _results values ('duet without partner rejected', false);
exception when raise_exception then insert into _results values ('duet without partner rejected', true);
end $$;
do $$ begin
  perform public.save_my_application('10000000-0000-0000-0000-000000000001', 'duet', 'X', 'Y', 'https://youtu.be/b', 'youtube', null,
    '[{"user_id":"00000000-0000-0000-0000-00000000000b"}]');
  insert into _results values ('cannot add yourself', false);
exception when raise_exception then insert into _results values ('cannot add yourself', true);
end $$;
do $$ begin
  perform public.set_queue_status((select id from public.performances limit 1), 'performing');
  insert into _results values ('user cannot change queue', false);
exception when insufficient_privilege then insert into _results values ('user cannot change queue', true);
end $$;
reset role;

-- carol and dan: solos
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000c"}', true);
select public.save_my_application('10000000-0000-0000-0000-000000000001', 'solo', 'Song C', 'Artist', 'https://youtu.be/c', 'youtube', null, '[]');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000d"}', true);
select public.save_my_application('10000000-0000-0000-0000-000000000001', 'solo', 'Song D', 'Artist', 'https://youtu.be/d', 'youtube', null, '[]');
reset role;

-- admin: queue control
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000a"}', true);
select public.advance_queue('10000000-0000-0000-0000-000000000001');
insert into _results select 'advance: first performs, second next',
  (select queue_status from public.performances where song_title = 'Song B2') = 'performing'
  and (select queue_status from public.performances where song_title = 'Song C') = 'next';
select public.advance_queue('10000000-0000-0000-0000-000000000001');
insert into _results select 'advance again: completed / performing / next',
  (select queue_status from public.performances where song_title = 'Song B2') = 'completed'
  and (select queue_status from public.performances where song_title = 'Song C') = 'performing'
  and (select queue_status from public.performances where song_title = 'Song D') = 'next';
select public.reorder_queue('10000000-0000-0000-0000-000000000001',
  array[(select id from public.performances where song_title = 'Song D'),
        (select id from public.performances where song_title = 'Song C'),
        (select id from public.performances where song_title = 'Song B2')]);
insert into _results select 'reorder applied', queue_position = 1 from public.performances where song_title = 'Song D';
select public.set_queue_status((select id from public.performances where song_title = 'Song D'), 'performing');
insert into _results select 'only one performer', count(*) = 1 from public.performances where queue_status = 'performing';
update public.events set name = 'Renamed Night' where id = '10000000-0000-0000-0000-000000000001';
insert into _results select 'direct admin edit is audited', count(*) = 1 from public.admin_activity_logs where action = 'events.update';
insert into _results select 'RPCs are audited', count(*) >= 4 from public.admin_activity_logs where action like 'queue.%';
reset role;

-- registration closed: bob cannot edit
update public.events set status = 'registration_closed' where id = '10000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000b"}', true);
do $$ begin
  perform public.save_my_application('10000000-0000-0000-0000-000000000001', 'solo', 'Late', 'Y', 'https://youtu.be/b', 'youtube', null, '[]');
  insert into _results values ('edit blocked after registration closes', false);
exception when raise_exception then insert into _results values ('edit blocked after registration closes', true);
end $$;
reset role;

-- anon sees the queue with participants
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
insert into _results select 'anon sees queue', count(*) = 3 from public.performances;
insert into _results select 'anon sees participants', count(*) = 2 from public.performance_participants;
reset role;

select name, ok from _results order by ok, name;
rollback;
