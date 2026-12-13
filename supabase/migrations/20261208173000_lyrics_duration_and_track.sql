-- Match lyrics to the exact recording: remember the duration of the version the
-- lyrics were timed for, and let performers swap their YouTube track from the
-- karaoke screen to find a version that matches.
alter table public.lyrics add column if not exists source_duration_ms integer check (source_duration_ms >= 0);

create or replace function public.set_lyrics_source(
  p_performance_id uuid, p_source_type text, p_external_id text, p_source_title text, p_source_duration_ms integer default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_admin() or (private.is_performance_member(p_performance_id) and private.is_active_user())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.lyrics
  set source_type = p_source_type, external_id = left(p_external_id, 64), source_title = left(p_source_title, 300),
      source_duration_ms = p_source_duration_ms
  where performance_id = p_performance_id;
end;
$$;
drop function if exists public.set_lyrics_source(uuid, text, text, text);
revoke execute on function public.set_lyrics_source(uuid, text, text, text, integer) from public, anon;
grant  execute on function public.set_lyrics_source(uuid, text, text, text, integer) to authenticated;

-- Performers may change their track link until the performance is finished
-- (karaoke-screen use; logged when an admin does it for someone else).
create or replace function public.set_track_url(p_performance_id uuid, p_track_url text, p_source_platform text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_admin  boolean := private.is_admin();
  v_member boolean := private.is_performance_member(p_performance_id);
  v_perf   public.performances%rowtype;
begin
  if not (v_admin or (v_member and private.is_active_user())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into v_perf from public.performances where id = p_performance_id;
  if not found or v_perf.application_status in ('cancelled', 'rejected') or (not v_admin and v_perf.queue_status in ('completed', 'skipped')) then
    raise exception 'performance not editable' using errcode = 'P0001';
  end if;
  if p_track_url !~* '^https?://' or char_length(p_track_url) > 1000 then
    raise exception 'invalid url' using errcode = 'P0001';
  end if;
  perform set_config('app.bypass_guard', 'on', true);
  update public.performances set track_url = p_track_url, source_platform = coalesce(p_source_platform, 'other') where id = p_performance_id;
  perform set_config('app.bypass_guard', 'off', true);
  if v_admin and not v_member then
    perform private.log_admin_action('performance.track_url', 'performance', p_performance_id::text,
      jsonb_build_object('from', v_perf.track_url, 'to', p_track_url));
  end if;
end;
$$;
revoke execute on function public.set_track_url(uuid, text, text) from public, anon;
grant  execute on function public.set_track_url(uuid, text, text) to authenticated;
