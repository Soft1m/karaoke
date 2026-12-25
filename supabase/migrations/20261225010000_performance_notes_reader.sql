-- Organizer notes are private: only the applicant and admins may read them. This function is the reading path;
-- the next migration takes the column away from direct reads.
create or replace function public.performance_notes(p_ids uuid[])
returns table (performance_id uuid, notes text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.additional_notes
  from public.performances p
  where p.id = any (p_ids)
    and p.additional_notes is not null
    and (p.owner_user_id = (select auth.uid()) or private.is_admin());
$$;
revoke execute on function public.performance_notes(uuid[]) from public, anon;
grant execute on function public.performance_notes(uuid[]) to authenticated;
