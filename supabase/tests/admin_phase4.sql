-- Phase 4 tests: account deletion (manual + scheduled), admin_save_performance, profile audit. Rolls back.
begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@test.local',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000d', 'dan@test.local',   'authenticated', 'authenticated');
update public.profiles set role = 'admin', display_name = 'Admin' where id = '00000000-0000-0000-0000-00000000000a';
update public.profiles set display_name = 'Bob'   where id = '00000000-0000-0000-0000-00000000000b';
update public.profiles set display_name = 'Carol' where id = '00000000-0000-0000-0000-00000000000c';
update public.profiles set display_name = 'Dan', deletion_requested_at = now() - interval '8 days' where id = '00000000-0000-0000-0000-00000000000d';
insert into public.events (id, name, status, voting_open) values ('10000000-0000-0000-0000-000000000001', 'Admin Night', 'live', true);
insert into public.performances (id, event_id, owner_user_id, owner_display_name, song_title, artist, track_url, application_status, queue_status) values
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'x', 'B song', 'A', 'https://x.io/b', 'approved', 'completed');
insert into public.votes (performance_id, voter_user_id, rating) values
  ('20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c', 9);

create temp table _results (name text, ok boolean) on commit drop;
grant all on _results to anon, authenticated;

-- admin creates a guest group performance and edits it
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000a"}', true);
select public.admin_save_performance(null, '10000000-0000-0000-0000-000000000001', null, 'Walk-in Trio', 'group',
  'Song G', 'Artist', 'https://x.io/g', 'other', null, 'approved',
  '[{"user_id":null,"display_name":"Guest 1"},{"user_id":"00000000-0000-0000-0000-00000000000c"}]');
insert into _results select 'admin adds guest performance', count(*) = 1 from public.performances where owner_display_name = 'Walk-in Trio' and owner_user_id is null;
insert into _results select 'registered co-performer name snapshot', count(*) = 1 from public.performance_participants where display_name = 'Carol';
select public.admin_save_performance((select id from public.performances where song_title = 'Song G'), '10000000-0000-0000-0000-000000000001', null,
  'Walk-in Duo', 'duet', 'Song G2', 'Artist', 'https://x.io/g2', 'other', 'edited', 'approved', '[{"user_id":null,"display_name":"Guest 1"}]');
insert into _results select 'admin edit applied', count(*) = 1 from public.performances where song_title = 'Song G2' and owner_display_name = 'Walk-in Duo';
insert into _results select 'admin saves are logged', count(*) = 2 from public.admin_activity_logs where action in ('performance.create', 'performance.update');
update public.profiles set display_name = 'Robert' where id = '00000000-0000-0000-0000-00000000000b';
insert into _results select 'admin profile edit audited', count(*) = 1 from public.admin_activity_logs where action = 'profiles.update';

-- delete Carol now: her vote stays (anonymous), name in participants anonymized
select public.admin_delete_user('00000000-0000-0000-0000-00000000000c');
insert into _results select 'profile removed', count(*) = 0 from public.profiles where id = '00000000-0000-0000-0000-00000000000c';
insert into _results select 'vote kept anonymously', count(*) = 1 from public.votes where voter_user_id is null and rating = 9;
insert into _results select 'score unchanged', vote_count = 1 and total_points = 9 from public.performance_scores where performance_id = '20000000-0000-0000-0000-00000000000b';
insert into _results select 'participant name anonymized', count(*) = 0 from public.performance_participants where display_name = 'Carol';
do $$ begin
  perform public.admin_delete_user('00000000-0000-0000-0000-00000000000a');
  insert into _results values ('admin cannot delete self', false);
exception when raise_exception then insert into _results values ('admin cannot delete self', true);
end $$;
reset role;

-- user cannot delete others
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000b"}', true);
do $$ begin
  perform public.admin_delete_user('00000000-0000-0000-0000-00000000000d');
  insert into _results values ('user cannot delete accounts', false);
exception when insufficient_privilege then insert into _results values ('user cannot delete accounts', true);
end $$;
reset role;

-- scheduled job: Dan requested 8 days ago -> deleted; Bob not requested -> kept
select set_config('request.jwt.claims', '', true);
insert into _results select 'scheduled job deletes due accounts', private.process_due_deletions() = 1;
insert into _results select 'dan gone, bob kept',
  not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000d')
  and exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-00000000000b');
insert into _results select 'cron job registered', count(*) = 1 from cron.job where jobname = 'process-account-deletions';

select name, ok from _results order by ok, name;
rollback;
