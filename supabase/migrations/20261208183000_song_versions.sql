-- Karaoke Mode v2 (agreed 2026-12-08): a song has up to two versions
--   original_url — official audio of the exact release the synced lyrics were timed for
--                  ("with the singer's voice": lyrics always match)
--   track_url    — the minus / karaoke video (often with lyrics on screen)
alter table public.performances add column if not exists original_url text
  check (original_url is null or (original_url ~* '^https?://' and char_length(original_url) <= 1000));

create or replace function public.set_original_url(p_performance_id uuid, p_url text)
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
  if not found or v_perf.application_status in ('cancelled', 'rejected') then
    raise exception 'performance not editable' using errcode = 'P0001';
  end if;
  if p_url is not null and (p_url !~* '^https?://' or char_length(p_url) > 1000) then
    raise exception 'invalid url' using errcode = 'P0001';
  end if;
  perform set_config('app.bypass_guard', 'on', true);
  update public.performances set original_url = p_url where id = p_performance_id;
  perform set_config('app.bypass_guard', 'off', true);
end;
$$;
revoke execute on function public.set_original_url(uuid, text) from public, anon;
grant  execute on function public.set_original_url(uuid, text) to authenticated;
