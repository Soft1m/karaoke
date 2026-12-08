-- Seed data for LOCAL development only (supabase db reset). Do not run on production.
-- Creates three users (profiles are created by the auth trigger), one admin and a demo event.

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'anna@example.test',  'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000000c1', 'max@example.test',   'authenticated', 'authenticated', now())
on conflict (id) do nothing;

update public.profiles set display_name = 'Admin', role = 'admin' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set display_name = 'Anna', discord_nickname = 'anna#0001' where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set display_name = 'Max', twitch_nickname = 'maxsings' where id = '00000000-0000-0000-0000-0000000000c1';
update public.profile_contacts set contact_information = '@anna_tg', is_public = true where user_id = '00000000-0000-0000-0000-0000000000b1';

insert into public.events (id, name, description, starts_at, status, auto_approve)
values (
  '10000000-0000-0000-0000-0000000000e1',
  'Friday Karaoke Night',
  'Our monthly community karaoke in the Discord voice channel.',
  now() + interval '3 days',
  'registration_open',
  true
) on conflict (id) do nothing;

insert into public.performances (event_id, owner_user_id, owner_display_name, song_title, artist, track_url, source_platform, performance_type, application_status)
values
  ('10000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000b1', 'Anna', 'Dancing Queen', 'ABBA', 'https://www.youtube.com/watch?v=xFrGuyw1V8s', 'youtube', 'solo', 'approved'),
  ('10000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'Max', 'Bohemian Rhapsody', 'Queen', 'https://www.youtube.com/watch?v=fJ9rUzIMcZQ', 'youtube', 'duet', 'approved');

insert into public.performance_participants (performance_id, user_id, display_name)
select id, null, 'Guest Singer' from public.performances where song_title = 'Bohemian Rhapsody';
