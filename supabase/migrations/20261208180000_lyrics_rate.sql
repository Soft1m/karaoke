-- Two-point sync: lyrics time = rate × track time + offset.
-- rate ≠ 1 fixes lyrics that drift steadily (a slightly faster/slower recording).
alter table public.lyrics add column if not exists rate numeric(6,4) not null default 1.0
  check (rate between 0.8 and 1.25);

create or replace function public.set_lyrics_timing(p_performance_id uuid, p_offset_ms integer, p_rate numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_admin() or (private.is_performance_member(p_performance_id) and private.is_active_user())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.lyrics
  set offset_ms = greatest(-300000, least(300000, p_offset_ms)),
      rate = greatest(0.8, least(1.25, coalesce(p_rate, 1.0)))
  where performance_id = p_performance_id;
end;
$$;
revoke execute on function public.set_lyrics_timing(uuid, integer, numeric) from public, anon;
grant  execute on function public.set_lyrics_timing(uuid, integer, numeric) to authenticated;
