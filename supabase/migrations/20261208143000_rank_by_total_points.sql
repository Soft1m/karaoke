-- Ranking change (agreed 2026-12-08): rank by TOTAL points, highest first.
-- Exact ties share a position (rank()); organizers resolve ties internally.
create or replace function private.refresh_leaderboard(p_event_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_event_id is null or not exists (select 1 from public.events where id = p_event_id) then
    return;
  end if;
  delete from public.leaderboard_positions where event_id = p_event_id;
  insert into public.leaderboard_positions (performance_id, event_id, position)
  select s.performance_id, s.event_id,
         rank() over (order by s.total_points desc)
  from public.performance_scores s
  join public.performances p on p.id = s.performance_id
  where s.event_id = p_event_id and s.vote_count > 0 and p.application_status = 'approved';
end;
$$;
revoke execute on function private.refresh_leaderboard(uuid) from public, anon, authenticated;

-- Re-rank existing events with the new rule
select private.refresh_leaderboard(id) from public.events;
