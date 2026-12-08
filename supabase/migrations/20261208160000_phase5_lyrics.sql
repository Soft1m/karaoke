-- =============================================================================
-- Phase 5: Karaoke Mode — lyrics storage (PRD 11.7)
--  * lyrics / lyrics_lines / lyrics_words, timings in milliseconds
--  * readable by the performance's members (owner + registered co-performers) and admins
--  * written only through save_lyrics / delete_lyrics (atomic, validated)
-- Lyrics are user/admin supplied; nothing is scraped. See PRD 9.5.
-- =============================================================================

create table public.lyrics (
  id                     uuid primary key default gen_random_uuid(),
  performance_id         uuid not null unique references public.performances (id) on delete cascade,
  source_type            text not null default 'participant' check (source_type in ('participant', 'admin', 'lrc_import', 'licensed')),
  lyrics_status          public.lyrics_status not null default 'draft',
  synchronization_level  text not null default 'none' check (synchronization_level in ('none', 'line', 'word')),
  offset_ms              integer not null default 0 check (offset_ms between -10000 and 10000),
  updated_by             uuid references public.profiles (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create table public.lyrics_lines (
  id             uuid primary key default gen_random_uuid(),
  lyrics_id      uuid not null references public.lyrics (id) on delete cascade,
  line_text      text not null check (char_length(line_text) between 1 and 300),
  start_time_ms  integer check (start_time_ms >= 0),
  end_time_ms    integer check (end_time_ms >= 0),
  display_order  integer not null,
  unique (lyrics_id, display_order)
);

create table public.lyrics_words (
  id             uuid primary key default gen_random_uuid(),
  line_id        uuid not null references public.lyrics_lines (id) on delete cascade,
  word_text      text not null check (char_length(word_text) between 1 and 100),
  start_time_ms  integer not null check (start_time_ms >= 0),
  end_time_ms    integer check (end_time_ms >= 0),
  display_order  integer not null,
  unique (line_id, display_order)
);
create index lyrics_words_line_idx on public.lyrics_words (line_id);

create trigger lyrics_updated_at before update on public.lyrics for each row execute function private.set_updated_at();

alter table public.lyrics       enable row level security;
alter table public.lyrics_lines enable row level security;
alter table public.lyrics_words enable row level security;

create policy lyrics_select on public.lyrics for select to authenticated
  using (private.is_performance_member(performance_id) or (select private.is_admin()));
create policy lyrics_lines_select on public.lyrics_lines for select to authenticated
  using (exists (select 1 from public.lyrics l where l.id = lyrics_id));
create policy lyrics_words_select on public.lyrics_words for select to authenticated
  using (exists (select 1 from public.lyrics_lines ln where ln.id = line_id));

-- ---------------------------------------------------------------------------
-- p_lines: [{"text": "...", "start_ms": 1234|null, "words": [{"text": "...", "start_ms": 1234}, …]}, …]
-- ---------------------------------------------------------------------------
create or replace function public.save_lyrics(
  p_performance_id uuid,
  p_lines          jsonb,
  p_offset_ms      integer default 0,
  p_status         public.lyrics_status default 'draft',
  p_source_type    text default 'participant'
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_admin     boolean := private.is_admin();
  v_member    boolean := private.is_performance_member(p_performance_id);
  v_perf      public.performances%rowtype;
  v_lyrics_id uuid;
  v_count     integer := coalesce(jsonb_array_length(p_lines), 0);
  v_line      jsonb;
  v_word      jsonb;
  v_line_id   uuid;
  v_i         integer := 0;
  v_j         integer;
  v_timed     integer := 0;
  v_worded    integer := 0;
  v_level     text;
  v_status    public.lyrics_status := p_status;
begin
  if not (v_admin or (v_member and private.is_active_user())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into v_perf from public.performances where id = p_performance_id;
  if not found or v_perf.application_status in ('cancelled', 'rejected') then
    raise exception 'performance not available' using errcode = 'P0001';
  end if;
  if v_count = 0 or v_count > 400 then
    raise exception 'lyrics must have 1 to 400 lines' using errcode = 'P0001';
  end if;
  if not v_admin and v_status = 'verified' then
    v_status := 'ready'; -- only admins can mark lyrics as verified
  end if;
  if v_status not in ('draft', 'ready', 'verified') then
    v_status := 'draft';
  end if;

  insert into public.lyrics (performance_id, source_type, offset_ms, updated_by)
  values (p_performance_id, case when v_admin and not v_member then 'admin' else coalesce(p_source_type, 'participant') end,
          coalesce(p_offset_ms, 0), (select auth.uid()))
  on conflict (performance_id) do update
    set offset_ms = excluded.offset_ms, updated_by = excluded.updated_by, source_type = excluded.source_type
  returning id into v_lyrics_id;

  delete from public.lyrics_lines where lyrics_id = v_lyrics_id;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_i := v_i + 1;
    insert into public.lyrics_lines (lyrics_id, line_text, start_time_ms, end_time_ms, display_order)
    values (v_lyrics_id, left(btrim(v_line->>'text'), 300), nullif(v_line->>'start_ms', '')::integer,
            nullif(v_line->>'end_ms', '')::integer, v_i)
    returning id into v_line_id;
    if (v_line->>'start_ms') is not null then
      v_timed := v_timed + 1;
    end if;
    v_j := 0;
    if jsonb_typeof(v_line->'words') = 'array' and jsonb_array_length(v_line->'words') > 0 then
      v_worded := v_worded + 1;
      for v_word in select * from jsonb_array_elements(v_line->'words') loop
        v_j := v_j + 1;
        exit when v_j > 60;
        insert into public.lyrics_words (line_id, word_text, start_time_ms, end_time_ms, display_order)
        values (v_line_id, left(v_word->>'text', 100), (v_word->>'start_ms')::integer, nullif(v_word->>'end_ms', '')::integer, v_j);
      end loop;
    end if;
  end loop;

  v_level := case when v_timed < v_count then 'none' when v_worded = v_count then 'word' else 'line' end;
  if v_level = 'none' and v_status in ('ready', 'verified') then
    v_status := 'draft'; -- cannot be ready without timings
  end if;
  update public.lyrics set synchronization_level = v_level, lyrics_status = v_status where id = v_lyrics_id;

  perform set_config('app.bypass_guard', 'on', true);
  update public.performances set lyrics_status = v_status where id = p_performance_id;
  perform set_config('app.bypass_guard', 'off', true);

  if v_admin and not v_member then
    perform private.log_admin_action('lyrics.save', 'performance', p_performance_id::text,
      jsonb_build_object('lines', v_count, 'sync', v_level, 'status', v_status));
  end if;
end;
$$;

create or replace function public.delete_lyrics(p_performance_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_admin boolean := private.is_admin();
begin
  if not (v_admin or (private.is_performance_member(p_performance_id) and private.is_active_user())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.lyrics where performance_id = p_performance_id;
  perform set_config('app.bypass_guard', 'on', true);
  update public.performances set lyrics_status = 'not_available' where id = p_performance_id;
  perform set_config('app.bypass_guard', 'off', true);
  if v_admin and not private.is_performance_member(p_performance_id) then
    perform private.log_admin_action('lyrics.delete', 'performance', p_performance_id::text, '{}'::jsonb);
  end if;
end;
$$;

revoke execute on function public.save_lyrics(uuid, jsonb, integer, public.lyrics_status, text) from public, anon;
revoke execute on function public.delete_lyrics(uuid) from public, anon;
grant  execute on function public.save_lyrics(uuid, jsonb, integer, public.lyrics_status, text) to authenticated;
grant  execute on function public.delete_lyrics(uuid) to authenticated;
