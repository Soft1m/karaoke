-- Karaoke/minus tracks can have much longer intros than the original recording:
-- allow a lyrics offset of up to ±5 minutes (was ±10 s).
alter table public.lyrics drop constraint if exists lyrics_offset_ms_check;
alter table public.lyrics add constraint lyrics_offset_ms_check check (offset_ms between -300000 and 300000);

create or replace function public.set_lyrics_offset(p_performance_id uuid, p_offset_ms integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_admin() or (private.is_performance_member(p_performance_id) and private.is_active_user())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.lyrics set offset_ms = greatest(-300000, least(300000, p_offset_ms)) where performance_id = p_performance_id;
end;
$$;
