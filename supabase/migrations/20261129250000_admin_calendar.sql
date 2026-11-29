-- Calendrier de l'admin : voir (et corriger) les questions des jours à venir, y compris celles
-- de la banque de secours (« Question de ChatGPT »).
--
-- Exception voulue à la règle « une question future n'est visible que par son auteur » :
-- l'ADMIN la voit, uniquement via la RPC admin_calendar (la RLS ne change pas).
--
-- Les questions de secours étaient tirées au hasard le jour même. Elles sont désormais
-- PRÉVUES à l'avance (private.fallback_plan, 30 jours) pour que l'admin les voie :
--   - un jour sans question de membre reçoit une question de la banque réservée ;
--   - si un membre programme ce jour-là, sa question l'emporte et la réservation saute ;
--   - assign_daily_question utilise la réservation du jour, sinon tire au hasard.
--
-- Erreurs : question_not_found, invalid_text, invalid_date, invalid_range (+ not_admin)

create table private.fallback_plan (
  day         date primary key,
  question_id uuid not null unique references public.questions (id) on delete cascade
);

alter table private.fallback_plan enable row level security;
revoke all on table private.fallback_plan from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- assign_daily_question : utilise la question prévue pour aujourd'hui s'il y en a une.
-- ---------------------------------------------------------------------------
create or replace function private.assign_daily_question()
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := private.today_paris();
  v_id    uuid;
begin
  select q.id into v_id from public.questions q where q.scheduled_date = v_today;
  if found then
    return v_id;
  end if;

  -- Sérialise les appels concurrents, puis revérifie (READ COMMITTED : la requête
  -- suivante voit ce qu'un appel concurrent vient de valider).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('askus.assign_daily_question'));

  select q.id into v_id from public.questions q where q.scheduled_date = v_today;
  if found then
    return v_id;
  end if;

  -- 1. La question prévue pour aujourd'hui (si elle est toujours dans la banque).
  select p.question_id into v_id
  from private.fallback_plan p
  join public.questions q on q.id = p.question_id
  where p.day = v_today and q.is_fallback and q.scheduled_date is null;

  -- 2. Sinon, au hasard parmi celles qui ne sont pas réservées pour un autre jour.
  if v_id is null then
    select f.id into v_id
    from public.questions f
    where f.is_fallback and f.scheduled_date is null
      and not exists (select 1 from private.fallback_plan p where p.question_id = f.id)
    order by pg_catalog.random()
    limit 1;
  end if;

  -- 3. En dernier recours, n'importe quelle question de la banque (même réservée).
  if v_id is null then
    select f.id into v_id
    from public.questions f
    where f.is_fallback and f.scheduled_date is null
    order by pg_catalog.random()
    limit 1;
  end if;

  if v_id is null then
    return null; -- banque vide
  end if;

  update public.questions q set scheduled_date = v_today where q.id = v_id;
  delete from private.fallback_plan p where p.day <= v_today or p.question_id = v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- ensure_fallback_plan : réserve une question de la banque pour chaque jour sans question,
-- d'aujourd'hui à aujourd'hui + p_days, et libère les réservations devenues inutiles.
-- ---------------------------------------------------------------------------
create function private.ensure_fallback_plan(p_days integer)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := private.today_paris();
  v_day   date;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('askus.assign_daily_question'));

  -- Jour passé, jour pris par un membre, ou question déjà utilisée : la réservation saute.
  delete from private.fallback_plan p
   where p.day < v_today
      or exists (select 1 from public.questions q where q.scheduled_date = p.day)
      or exists (select 1 from public.questions q
                 where q.id = p.question_id and q.scheduled_date is not null);

  for v_day in
    select v_today + i from pg_catalog.generate_series(0, p_days) i
  loop
    if not exists (select 1 from public.questions q where q.scheduled_date = v_day)
       and not exists (select 1 from private.fallback_plan p where p.day = v_day) then
      insert into private.fallback_plan (day, question_id)
      select v_day, f.id
      from public.questions f
      where f.is_fallback and f.scheduled_date is null
        and not exists (select 1 from private.fallback_plan p where p.question_id = f.id)
      order by pg_catalog.random()
      limit 1;
    end if;
  end loop;
end;
$$;

revoke execute on function private.ensure_fallback_plan(integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- admin_calendar : une ligne par jour, d'aujourd'hui à aujourd'hui + p_days.
-- planned = question de la banque réservée pour ce jour, pas encore publiée.
-- ---------------------------------------------------------------------------
create function public.admin_calendar(p_days integer default 30)
returns table (
  day          date,
  question_id  uuid,
  text         text,
  kind         public.question_kind,
  is_fallback  boolean,
  planned      boolean,
  author_id    uuid,
  author_name  text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := private.today_paris();
begin
  perform private.require_admin();

  if p_days is null or p_days not between 1 and 90 then
    raise exception 'invalid_range' using errcode = '22023';
  end if;

  perform private.ensure_fallback_plan(p_days);

  return query
    select d.day, q.id, q.text, q.kind, q.is_fallback, q.scheduled_date is null, q.author_id, a.display_name
    from (select v_today + i as day from pg_catalog.generate_series(0, p_days) i) d
    left join lateral (
      select coalesce(
        (select s.id from public.questions s where s.scheduled_date = d.day),
        (select p.question_id from private.fallback_plan p where p.day = d.day)
      ) as id
    ) pick on true
    left join public.questions q on q.id = pick.id
    left join public.members a on a.id = q.author_id
    order by d.day;
end;
$$;

grant execute on function public.admin_calendar(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- admin_update_question : corrige le texte d'une question de membre pas encore publiée.
-- (Les questions de la banque se corrigent avec admin_update_fallback.)
-- ---------------------------------------------------------------------------
create function public.admin_update_question(p_id uuid, p_text text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();

  if p_text is null or pg_catalog.char_length(pg_catalog.btrim(p_text)) not between 5 and 280 then
    raise exception 'invalid_text' using errcode = '22023';
  end if;

  update public.questions q
     set text = pg_catalog.btrim(p_text)
   where q.id = p_id and not q.is_fallback and q.scheduled_date > private.today_paris();

  if not found then
    raise exception 'question_not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_reroll_fallback : réserve une autre question de la banque pour ce jour.
-- ---------------------------------------------------------------------------
create function public.admin_reroll_fallback(p_day date)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_admin();

  if p_day is null or p_day < private.today_paris()
     or exists (select 1 from public.questions q where q.scheduled_date = p_day) then
    raise exception 'invalid_date' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('askus.assign_daily_question'));

  select f.id into v_id
  from public.questions f
  where f.is_fallback and f.scheduled_date is null
    and not exists (select 1 from private.fallback_plan p where p.question_id = f.id)
  order by pg_catalog.random()
  limit 1;

  if v_id is null then
    raise exception 'question_not_found' using errcode = 'P0002'; -- banque épuisée
  end if;

  insert into private.fallback_plan as p (day, question_id)
  values (p_day, v_id)
  on conflict (day) do update set question_id = excluded.question_id;

  return v_id;
end;
$$;

grant execute on function public.admin_update_question(uuid, text) to authenticated;
grant execute on function public.admin_reroll_fallback(date) to authenticated;
