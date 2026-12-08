-- Karaoke Mode sources (agreed 2026-12-08):
--  1) synced lyrics imported automatically from LRCLIB (crowd-sourced, unlicensed — accepted by the organizers)
--  2) fallback: the YouTube video already shows lyrics → play it large, no overlay
alter table public.lyrics drop constraint if exists lyrics_source_type_check;
alter table public.lyrics add constraint lyrics_source_type_check
  check (source_type in ('participant', 'admin', 'lrc_import', 'licensed', 'lrclib'));
alter table public.lyrics add column if not exists external_id text;
alter table public.lyrics add column if not exists source_title text;

alter table public.performances add column if not exists video_has_lyrics boolean not null default false;

-- Members/admins can nudge timing without re-saving all lines
create or replace function public.set_lyrics_offset(p_performance_id uuid, p_offset_ms integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_admin() or (private.is_performance_member(p_performance_id) and private.is_active_user())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.lyrics set offset_ms = greatest(-10000, least(10000, p_offset_ms)) where performance_id = p_performance_id;
end;
$$;

-- Members/admins toggle "video already has lyrics"
create or replace function public.set_video_has_lyrics(p_performance_id uuid, p_value boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_admin() or (private.is_performance_member(p_performance_id) and private.is_active_user())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform set_config('app.bypass_guard', 'on', true);
  update public.performances set video_has_lyrics = p_value where id = p_performance_id;
  perform set_config('app.bypass_guard', 'off', true);
end;
$$;

-- Record where imported lyrics came from (called right after save_lyrics)
create or replace function public.set_lyrics_source(p_performance_id uuid, p_source_type text, p_external_id text, p_source_title text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_admin() or (private.is_performance_member(p_performance_id) and private.is_active_user())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.lyrics
  set source_type = p_source_type, external_id = left(p_external_id, 64), source_title = left(p_source_title, 300)
  where performance_id = p_performance_id;
end;
$$;

revoke execute on function public.set_lyrics_offset(uuid, integer) from public, anon;
revoke execute on function public.set_video_has_lyrics(uuid, boolean) from public, anon;
revoke execute on function public.set_lyrics_source(uuid, text, text, text) from public, anon;
grant  execute on function public.set_lyrics_offset(uuid, integer) to authenticated;
grant  execute on function public.set_video_has_lyrics(uuid, boolean) to authenticated;
grant  execute on function public.set_lyrics_source(uuid, text, text, text) to authenticated;
