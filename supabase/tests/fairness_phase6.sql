-- Phase 6 tests: per-event vote lock + finalize recompute, queue slot freed on cancel/reject,
-- one attempt per member after performing. Runs in a transaction and rolls back.
-- Concurrency itself cannot be shown in one transaction; the lock is checked structurally.
begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@test.local',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000d', 'dan@test.local',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000e', 'eve@test.local',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000f', 'fay@test.local',   'authenticated', 'authenticated');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000a';
insert into public.events (id, name, status, voting_open) values ('10000000-0000-0000-0000-000000000006', 'Fair Night', 'registration_open', true);
-- bob finished, carol on stage, dan skipped, eve next, fay + a walk-in waiting
insert into public.performances (id, event_id, owner_user_id, owner_display_name, song_title, artist, track_url, application_status, queue_status) values
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000b', 'x', 'B song', 'A', 'https://x.io/b', 'approved', 'completed'),
  ('20000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000c', 'x', 'C song', 'A', 'https://x.io/c', 'approved', 'performing'),
  ('20000000-0000-0000-0000-00000000000d', '10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000d', 'x', 'D song', 'A', 'https://x.io/d', 'approved', 'skipped'),
  ('20000000-0000-0000-0000-00000000000e', '10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000e', 'x', 'E song', 'A', 'https://x.io/e', 'approved', 'next'),
  ('20000000-0000-0000-0000-00000000000f', '10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000f', 'x', 'F song', 'A', 'https://x.io/f', 'approved', 'waiting'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000006', null, 'Walk-in', 'W song', 'A', 'https://x.io/w', 'approved', 'waiting');

create temp table _results (name text, ok boolean) on commit drop;
grant all on _results to anon, authenticated;

create or replace function pg_temp.as_user(uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('role','authenticated','sub',uid)::text, true);
$$;
-- Runs a statement as the current role; returns 'ok' or the error text
create or replace function pg_temp.try(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'ok';
exception when others then
  return sqlerrm;
end $$;
grant execute on function pg_temp.as_user(text) to authenticated, anon;
grant execute on function pg_temp.try(text) to authenticated, anon;

-- ===================== 3. one attempt after performing =====================
-- bob (completed)
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into _results select '3: completed member cannot edit via RPC',
  pg_temp.try($q$select public.save_my_application('10000000-0000-0000-0000-000000000006', 'solo', 'New', 'A', 'https://x.io/n', 'other', null, '[]')$q$)
  like '%already performed%';
select pg_temp.try($q$update public.performances set song_title = 'Hacked' where id = '20000000-0000-0000-0000-00000000000b'$q$);
select pg_temp.try($q$update public.performances set application_status = 'cancelled' where id = '20000000-0000-0000-0000-00000000000b'$q$);
insert into _results select '3: completed member cannot edit or cancel via REST',
  song_title = 'B song' and application_status = 'approved' from public.performances where id = '20000000-0000-0000-0000-00000000000b';
reset role;

-- carol (performing)
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.try($q$update public.performances set application_status = 'cancelled' where id = '20000000-0000-0000-0000-00000000000c'$q$);
insert into _results select '3: performing member cannot cancel via REST',
  application_status = 'approved' and queue_status = 'performing' from public.performances where id = '20000000-0000-0000-0000-00000000000c';
insert into _results select '3: performing member cannot edit via RPC',
  pg_temp.try($q$select public.save_my_application('10000000-0000-0000-0000-000000000006', 'solo', 'New', 'A', 'https://x.io/n', 'other', null, '[]')$q$)
  like '%already performed%';
insert into _results select '3: karaoke tools still work on stage',
  pg_temp.try($q$select public.set_original_url('20000000-0000-0000-0000-00000000000c', 'https://x.io/orig')$q$) = 'ok';
reset role;

-- guard trigger alone (RLS bypassed as table owner, but an end-user JWT)
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into _results select '3: guard trigger blocks edits of a finished performance',
  pg_temp.try($q$update public.performances set song_title = 'Hacked' where id = '20000000-0000-0000-0000-00000000000b'$q$)
  like '%already performed%';
select set_config('request.jwt.claims', '', true);

-- dan (skipped): unchanged behaviour
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
insert into _results select '3: skipped member can still edit',
  pg_temp.try($q$select public.save_my_application('10000000-0000-0000-0000-000000000006', 'solo', 'D2', 'A', 'https://x.io/d2', 'other', null, '[]')$q$) = 'ok';
select pg_temp.try($q$update public.performances set application_status = 'cancelled' where id = '20000000-0000-0000-0000-00000000000d'$q$);
insert into _results select '3: skipped member can still cancel',
  application_status = 'cancelled' from public.performances where id = '20000000-0000-0000-0000-00000000000d';
reset role;

-- admin cancels bob's finished performance: still allowed
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
-- (a separate statement for the check: a subquery in the same statement would not see the update)
insert into _results select '3: admin can cancel a finished performance',
  pg_temp.try($q$update public.performances set application_status = 'cancelled' where id = '20000000-0000-0000-0000-00000000000b'$q$) = 'ok';
insert into _results select '3: admin cancel keeps the finished state',
  application_status = 'cancelled' and queue_status = 'completed' from public.performances where id = '20000000-0000-0000-0000-00000000000b';
reset role;

-- bob's finished song still counts: one more is allowed, a third is not
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into _results select '3: one more song after performing',
  pg_temp.try($q$select public.save_application(null, '10000000-0000-0000-0000-000000000006', 'solo', 'Again', 'A', 'https://x.io/a', 'other', 'n', '[]')$q$) = 'ok';
insert into _results select '3: no third song via RPC',
  pg_temp.try($q$select public.save_application(null, '10000000-0000-0000-0000-000000000006', 'solo', 'Third', 'A', 'https://x.io/t', 'other', null, '[]')$q$)
  like '%application limit%';
insert into _results select '3: no third song via REST',
  pg_temp.try($q$insert into public.performances (event_id, owner_user_id, owner_display_name, song_title, artist, track_url)
                 values ('10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000b', 'x', 'Third', 'A', 'https://x.io/t')$q$)
  like '%application limit%';
insert into _results select '3: the finished one cannot be edited',
  pg_temp.try($q$select public.save_application('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000006', 'solo', 'X', 'A', 'https://x.io/x', 'other', null, '[]')$q$)
  like '%can no longer be edited%';
insert into _results select '3: the second one can be edited, and only it changes',
  pg_temp.try($q$select public.save_application((select id from public.performances where owner_user_id = '00000000-0000-0000-0000-00000000000b' and song_title = 'Again'), '10000000-0000-0000-0000-000000000006', 'solo', 'Again 2', 'A', 'https://x.io/a', 'other', null, '[]')$q$) = 'ok';
insert into _results select '3: bob has his two songs', array_agg(song_title order by song_title) = array['Again 2', 'B song'] from public.performances
  where event_id = '10000000-0000-0000-0000-000000000006' and owner_user_id = '00000000-0000-0000-0000-00000000000b';
insert into _results select '3: someone else''s application cannot be edited',
  pg_temp.try($q$select public.save_application('20000000-0000-0000-0000-00000000000f', '10000000-0000-0000-0000-000000000006', 'solo', 'X', 'A', 'https://x.io/x', 'other', null, '[]')$q$)
  like '%can no longer be edited%';
reset role;

-- admin keeps full control: restores bob's application
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into _results select '3: admin can restore and edit',
  pg_temp.try($q$select public.admin_save_performance('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000b',
                 null, 'solo', 'B song', 'A', 'https://x.io/b', 'other', null, 'approved', '[]')$q$) = 'ok';
insert into _results select '3: admin restore applied',
  application_status = 'approved' and queue_status = 'completed' from public.performances where id = '20000000-0000-0000-0000-00000000000b';
reset role;

-- ===================== 2. cancelled / rejected never keeps a slot =====================
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select pg_temp.try($q$update public.performances set application_status = 'cancelled' where id = '20000000-0000-0000-0000-00000000000e'$q$);
insert into _results select '2: member cancel while next frees the slot',
  application_status = 'cancelled' and queue_status = 'waiting' from public.performances where id = '20000000-0000-0000-0000-00000000000e';
reset role;

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into _results select '2: advance_queue works after a cancelled "next"',
  pg_temp.try($q$select public.advance_queue('10000000-0000-0000-0000-000000000006')$q$) = 'ok';
insert into _results select '2: queue advanced (fay performing, walk-in next)',
  (select queue_status from public.performances where id = '20000000-0000-0000-0000-00000000000f') = 'performing'
  and (select queue_status from public.performances where id = '20000000-0000-0000-0000-000000000001') = 'next';
select pg_temp.try($q$update public.performances set application_status = 'rejected' where id = '20000000-0000-0000-0000-00000000000f'$q$);
insert into _results select '2: admin reject while performing moves back to waiting',
  application_status = 'rejected' and queue_status = 'waiting' from public.performances where id = '20000000-0000-0000-0000-00000000000f';
reset role;
insert into _results select '2: no cancelled/rejected row holds next/performing',
  count(*) = 0 from public.performances
  where application_status in ('cancelled', 'rejected') and queue_status in ('next', 'performing');

-- ===================== 1. votes: lock + finalize recompute =====================
insert into _results select '1: score paths take the per-event lock',
  count(*) = 9 and bool_and(pg_get_functiondef(p.oid) like '%lock_event_scores%')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname, p.proname) in (('private', 'recalculate_score'), ('private', 'refresh_leaderboard'), ('public', 'cast_vote'),
    ('public', 'set_voting_open'), ('public', 'admin_delete_vote'), ('public', 'reset_votes'), ('public', 'finalize_results'),
    ('public', 'unfinalize_results'), ('public', 'admin_remove_performance'));
insert into _results select '1: cast_vote reads the event FOR SHARE',
  pg_get_functiondef('public.cast_vote(uuid, integer)'::regprocedure) ilike '%for share%';

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
insert into _results select '1: dan votes bob', pg_temp.try($q$select public.cast_vote('20000000-0000-0000-0000-00000000000b', 8)$q$) = 'ok';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
insert into _results select '1: eve votes bob', pg_temp.try($q$select public.cast_vote('20000000-0000-0000-0000-00000000000b', 7)$q$) = 'ok';
reset role;
insert into _results select '1: score counted (2 votes, 15 points)', coalesce((select vote_count = 2 and total_points = 15
  from public.performance_scores where performance_id = '20000000-0000-0000-0000-00000000000b'), false);
insert into _results select '1: bob ranked first', coalesce((select position = 1
  from public.leaderboard_positions where performance_id = '20000000-0000-0000-0000-00000000000b'), false);

-- simulate a total lost by a race, then finalize
update public.performance_scores set vote_count = 1, total_points = 7 where performance_id = '20000000-0000-0000-0000-00000000000b';
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into _results select '1: finalize runs', pg_temp.try($q$select public.finalize_results('10000000-0000-0000-0000-000000000006')$q$) = 'ok';
insert into _results select '1: finalize recomputes scores from votes', coalesce((select vote_count = 2 and total_points = 15
  from public.event_results where performance_id = '20000000-0000-0000-0000-00000000000b'), false);
insert into _results select '1: finalize repairs performance_scores', coalesce((select vote_count = 2 and total_points = 15
  from public.performance_scores where performance_id = '20000000-0000-0000-0000-00000000000b'), false);
reset role;
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
insert into _results select '1: no votes after finalize',
  pg_temp.try($q$select public.cast_vote('20000000-0000-0000-0000-00000000000b', 9)$q$) like '%closed%';
reset role;

select name, ok from _results order by ok, name;
rollback;
