-- Leaderboard is admin-only: positions are no longer readable by regular users or anonymous visitors.
drop policy if exists leaderboard_select on public.leaderboard_positions;
create policy leaderboard_select on public.leaderboard_positions for select to authenticated
  using ((select private.is_admin()));
comment on table public.leaderboard_positions is 'Ranking by total points. Admin-only (RLS).';
