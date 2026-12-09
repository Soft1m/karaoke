-- Phase 3 tests: voting rules, scores, public positions, finalization. Rolls back.
begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@test.local',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000d', 'dan@test.local',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000e', 'eve@test.local',   'authenticated', 'authenticated');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000a';
insert into public.events (id, name, status) values ('10000000-0000-0000-0000-000000000001', 'Vote Night', 'live');
insert into public.performances (id, event_id, owner_user_id, owner_display_name, song_title, artist, track_url, performance_type, application_status, queue_status) values
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'x', 'B song', 'A', 'https://x.io/b', 'solo', 'approved', 'completed'),
  ('20000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'x', 'C song', 'A', 'https://x.io/c', 'duet', 'approved', 'completed'),
  ('20000000-0000-0000-0000-00000000000e', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000e', 'x', 'E song', 'A', 'https://x.io/e', 'solo', 'approved', 'waiting');
insert into public.performance_participants (performance_id, user_id, display_name)
values ('20000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000d', 'Dan');

create temp table _results (name text, ok boolean) on commit drop;
grant all on _results to anon, authenticated;

create or replace function pg_temp.as_user(uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('role','authenticated','sub',uid)::text, true);
$$;
create or replace function pg_temp.try_vote(perf text, r int) returns text language plpgsql as $$
begin
  perform public.cast_vote(perf::uuid, r);
  return 'ok';
exception when others then
  return sqlerrm;
end $$;
grant execute on function pg_temp.try_vote(text, int) to authenticated, anon;
grant execute on function pg_temp.as_user(text) to authenticated, anon;

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
insert into _results select 'voting closed blocks votes', pg_temp.try_vote('20000000-0000-0000-0000-00000000000b', 8) like '%closed%';
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select public.set_voting_open('10000000-0000-0000-0000-000000000001', true);
reset role;

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
insert into _results select 'dan votes bob', pg_temp.try_vote('20000000-0000-0000-0000-00000000000b', 8) = 'ok';
insert into _results select 'co-performer cannot vote own duet', pg_temp.try_vote('20000000-0000-0000-0000-00000000000c', 10) like '%own performance%';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into _results select 'owner cannot vote own', pg_temp.try_vote('20000000-0000-0000-0000-00000000000b', 10) like '%own performance%';
insert into _results select 'bob votes carol', pg_temp.try_vote('20000000-0000-0000-0000-00000000000c', 10) = 'ok';
insert into _results select 'not completed cannot be rated', pg_temp.try_vote('20000000-0000-0000-0000-00000000000e', 9) like '%completed%';
insert into _results select 'rating out of range', pg_temp.try_vote('20000000-0000-0000-0000-00000000000c', 11) like '%range%';
insert into _results select 'bob sees only own votes', count(*) = 1 from public.votes;
insert into _results select 'scores hidden from users', count(*) = 0 from public.performance_scores;
do $$ begin
  insert into public.votes (performance_id, voter_user_id, rating) values ('20000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000b', 1);
  insert into _results values ('direct vote insert blocked', false);
exception when others then insert into _results values ('direct vote insert blocked', true);
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
insert into _results select 'eve votes carol', pg_temp.try_vote('20000000-0000-0000-0000-00000000000c', 6) = 'ok';
insert into _results select 'eve votes bob', pg_temp.try_vote('20000000-0000-0000-0000-00000000000b', 8) = 'ok';
reset role;

insert into _results select 'tie shares position 1 (16 points each)',
  (select count(*) from public.leaderboard_positions where position = 1) = 2;

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into _results select 'vote can be changed', pg_temp.try_vote('20000000-0000-0000-0000-00000000000c', 4) = 'ok';
reset role;
insert into _results select 'one vote row per user after change', count(*) = 4 from public.votes;
insert into _results select 'scores recalculated (carol avg 5.00)', average_rating = 5.00 and vote_count = 2 and total_points = 10
  from public.performance_scores where performance_id = '20000000-0000-0000-0000-00000000000c';
insert into _results select 'bob now first, carol second',
  (select position from public.leaderboard_positions where performance_id = '20000000-0000-0000-0000-00000000000b') = 1
  and (select position from public.leaderboard_positions where performance_id = '20000000-0000-0000-0000-00000000000c') = 2;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
insert into _results select 'anon cannot see positions', count(*) = 0 from public.leaderboard_positions;
insert into _results select 'anon cannot see scores', count(*) = 0 from public.performance_scores;
insert into _results select 'anon cannot vote', pg_temp.try_vote('20000000-0000-0000-0000-00000000000b', 5) like '%permission denied%';
reset role;

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into _results select 'member cannot see positions', count(*) = 0 from public.leaderboard_positions;
reset role;

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into _results select 'admin sees positions', count(*) = 2 from public.leaderboard_positions where event_id = '10000000-0000-0000-0000-000000000001';
insert into _results select 'admin sees all votes', count(*) = 4 from public.votes;
select public.admin_delete_vote((select id from public.votes where voter_user_id = '00000000-0000-0000-0000-00000000000e' and performance_id = '20000000-0000-0000-0000-00000000000b'));
insert into _results select 'admin vote delete recalculates', vote_count = 1 from public.performance_scores where performance_id = '20000000-0000-0000-0000-00000000000b';
-- bob: one vote of 8 (avg 8.00, total 8); carol: 4 + 6 (avg 5.00, total 10) -> total points decides
insert into _results select 'ranked by total points: carol (10) above bob (8)',
  (select position from public.leaderboard_positions where performance_id = '20000000-0000-0000-0000-00000000000c') = 1
  and (select position from public.leaderboard_positions where performance_id = '20000000-0000-0000-0000-00000000000b') = 2;
select public.finalize_results('10000000-0000-0000-0000-000000000001');
insert into _results select 'finalize snapshots results', count(*) = 2 from public.event_results;
insert into _results select 'finalize closes voting', not voting_open and results_finalized_at is not null from public.events where id = '10000000-0000-0000-0000-000000000001';
do $$ begin
  perform public.reset_votes('10000000-0000-0000-0000-000000000001');
  insert into _results values ('reset blocked after finalize', false);
exception when raise_exception then insert into _results values ('reset blocked after finalize', true);
end $$;
insert into _results select 'voting actions logged', count(*) >= 3 from public.admin_activity_logs where action in ('voting.open', 'vote.delete', 'results.finalize');
reset role;

set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
insert into _results select 'no votes after finalize', pg_temp.try_vote('20000000-0000-0000-0000-00000000000c', 9) like '%closed%';
reset role;

select name, ok from _results order by ok, name;
rollback;
