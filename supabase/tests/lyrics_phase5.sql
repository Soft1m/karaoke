-- Phase 5 tests: lyrics access and saving. Runs in a transaction and rolls back.
begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@test.local',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000d', 'dan@test.local',   'authenticated', 'authenticated');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-00000000000a';
insert into public.events (id, name, status) values ('10000000-0000-0000-0000-000000000001', 'Lyrics Night', 'live');
insert into public.performances (id, event_id, owner_user_id, owner_display_name, song_title, artist, track_url, performance_type, application_status) values
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'x', 'S', 'A', 'https://youtu.be/x', 'duet', 'approved');
insert into public.performance_participants (performance_id, user_id, display_name) values
  ('20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c', 'Carol');

create temp table _results (name text, ok boolean) on commit drop;
grant all on _results to anon, authenticated;

-- owner saves synced lyrics (placeholder text, not a real song)
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000b"}', true);
select public.save_lyrics('20000000-0000-0000-0000-00000000000b',
  '[{"text":"Line one","start_ms":1000,"end_ms":2000},{"text":"Line two","start_ms":2000,"words":[{"text":"Line ","start_ms":2000},{"text":"two","start_ms":2500}]}]',
  0, 'verified', 'lrclib');
insert into _results select 'owner saved, verified downgraded to ready', lyrics_status = 'ready' and synchronization_level = 'line'
  from public.lyrics where performance_id = '20000000-0000-0000-0000-00000000000b';
insert into _results select 'performance lyrics_status synced', lyrics_status = 'ready'
  from public.performances where id = '20000000-0000-0000-0000-00000000000b';
insert into _results select 'lines and words stored', (select count(*) from public.lyrics_lines) = 2 and (select count(*) from public.lyrics_words) = 2;
select public.set_lyrics_offset('20000000-0000-0000-0000-00000000000b', 750);
select public.set_video_has_lyrics('20000000-0000-0000-0000-00000000000b', true);
insert into _results select 'offset saved', offset_ms = 750 from public.lyrics;
insert into _results select 'video flag saved', video_has_lyrics from public.performances where id = '20000000-0000-0000-0000-00000000000b';
reset role;

-- co-performer can read; outsider cannot read or write; anon cannot read
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000c"}', true);
insert into _results select 'co-performer reads lines', count(*) = 2 from public.lyrics_lines;
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000d"}', true);
insert into _results select 'outsider cannot read', count(*) = 0 from public.lyrics_lines;
do $$ begin
  perform public.save_lyrics('20000000-0000-0000-0000-00000000000b', '[{"text":"hack"}]', 0, 'draft', 'participant');
  insert into _results values ('outsider cannot write', false);
exception when insufficient_privilege then insert into _results values ('outsider cannot write', true);
end $$;
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
insert into _results select 'anon cannot read', count(*) = 0 from public.lyrics;
reset role;

-- untimed text can't be "ready"; admin can verify
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000b"}', true);
select public.save_lyrics('20000000-0000-0000-0000-00000000000b', '[{"text":"No timing"}]', 0, 'ready', 'participant');
insert into _results select 'untimed stays draft', lyrics_status = 'draft' and synchronization_level = 'none' from public.lyrics;
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-00000000000a"}', true);
select public.save_lyrics('20000000-0000-0000-0000-00000000000b', '[{"text":"Timed","start_ms":0}]', 0, 'verified', 'admin');
insert into _results select 'admin can verify', lyrics_status = 'verified' from public.lyrics;
insert into _results select 'admin lyrics edit logged', count(*) = 1 from public.admin_activity_logs where action = 'lyrics.save';
reset role;

select name, ok from _results order by ok, name;
rollback;
