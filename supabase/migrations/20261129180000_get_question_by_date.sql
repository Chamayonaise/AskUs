-- Phase 5 : historique et page /q/:date.
--
-- 1. private.question_summaries() : construction du résumé (auteur, has_voted, nombre de
--    votants) partagée par toutes les RPC qui renvoient des questions publiées.
-- 2. get_today_question / get_history réécrites dessus (comportement inchangé).
-- 3. get_question(p_date) : la question publiée d'un jour donné (passé ou aujourd'hui).
--    Jamais de question future, même pour son auteur ; n'assigne jamais de question de secours.

create function private.question_summaries(p_question_ids uuid[], p_member_id uuid)
returns setof public.question_summary
language sql
stable
security definer
set search_path = ''
as $$
  select q.id, q.text, q.kind, q.scheduled_date, q.is_fallback,
         q.author_id, a.display_name, a.avatar_url,
         exists (select 1 from public.votes v where v.question_id = q.id and v.voter_id = p_member_id),
         (select count(*)::integer from public.votes v where v.question_id = q.id)
  from public.questions q
  left join public.members a on a.id = q.author_id
  where q.id = any (p_question_ids)
    -- Garde-fou : uniquement des questions publiées.
    and q.scheduled_date <= private.today_paris()
$$;

revoke execute on function private.question_summaries(uuid[], uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
create or replace function public.get_today_question()
returns setof public.question_summary
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
  v_id     uuid;
begin
  if v_member is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  v_id := private.assign_daily_question();
  if v_id is null then
    return;
  end if;

  return query select * from private.question_summaries(array[v_id], v_member);
end;
$$;

-- ---------------------------------------------------------------------------
create or replace function public.get_history(p_limit integer default 20, p_before date default null)
returns setof public.question_summary
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
  v_today  date := private.today_paris();
  v_ids    uuid[];
begin
  if v_member is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  select array_agg(page.id) into v_ids
  from (
    select q.id
    from public.questions q
    where q.scheduled_date < least(coalesce(p_before, v_today), v_today)
    order by q.scheduled_date desc
    limit least(greatest(coalesce(p_limit, 20), 1), 100)
  ) page;

  return query
    select * from private.question_summaries(coalesce(v_ids, '{}'), v_member) s
    order by s.scheduled_date desc;
end;
$$;

-- ---------------------------------------------------------------------------
create function public.get_question(p_date date)
returns setof public.question_summary
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
  v_id     uuid;
begin
  if v_member is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  select q.id into v_id
  from public.questions q
  where q.scheduled_date = p_date
    and q.scheduled_date <= private.today_paris();

  if v_id is null then
    return;
  end if;

  return query select * from private.question_summaries(array[v_id], v_member);
end;
$$;

grant execute on function public.get_question(date) to authenticated;
