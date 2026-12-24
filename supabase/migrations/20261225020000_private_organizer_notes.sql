-- Apply only once the site reads notes through performance_notes(): older code selects the column directly.
-- A new column on performances must be added to this grant, or the site can't read it.
revoke select on public.performances from anon, authenticated;
grant select (
  id, event_id, owner_user_id, owner_display_name, song_title, artist, track_url, source_platform, performance_type,
  application_status, queue_status, queue_position, lyrics_status, created_at, updated_at, video_has_lyrics, original_url
) on public.performances to anon, authenticated;
