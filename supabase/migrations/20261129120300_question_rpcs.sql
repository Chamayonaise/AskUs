-- Phase 2 : RPC autour des questions (ARCHITECTURE.md §5.4 et §6).
--
-- Erreurs renvoyées au front (message = clé stable, à traduire côté client) :
--   not_a_member, invalid_text, invalid_date, date_taken, invalid_pairs, invalid_range

-- ---------------------------------------------------------------------------
-- Résumé d'une question publiée, commun à get_today_question et get_history.
-- ---------------------------------------------------------------------------
create type public.question_summary as (
  id                uuid,
  text              text,
  kind              public.question_kind,
  scheduled_date    date,
  is_fallback       boolean,
  author_id         uuid,
  author_name       text,
  author_avatar_url text,
  has_voted         boolean,
  voter_count       integer
);

-- ---------------------------------------------------------------------------
-- create_question
--   p_pairs (pair_fixed uniquement) : [{"member_a": uuid, "member_b": uuid}, ...]
--   entre 2 et 20 binômes, ordre des deux membres indifférent.
-- ---------------------------------------------------------------------------
create function public.create_question(
  p_text text,
  p_kind public.question_kind,
  p_scheduled_date date,
  p_pairs jsonb default null
)
returns public.questions
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member     uuid := private.current_member_id();
  v_question   public.questions;
  v_pair       jsonb;
  v_a          uuid;
  v_b          uuid;
  v_constraint text;
begin
  if v_member is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  if p_scheduled_date is null or p_scheduled_date <= private.today_paris() then
    raise exception 'invalid_date' using errcode = '22023';
  end if;

  if p_kind = 'pair_fixed' then
    if p_pairs is null
       or jsonb_typeof(p_pairs) <> 'array'
       or jsonb_array_length(p_pairs) not between 2 and 20 then
      raise exception 'invalid_pairs' using errcode = '22023';
    end if;
  elsif p_pairs is not null and p_pairs <> '[]'::jsonb and p_pairs <> 'null'::jsonb then
    raise exception 'invalid_pairs' using errcode = '22023';
  end if;

  begin
    insert into public.questions (text, kind, author_id, scheduled_date)
    values (btrim(p_text), p_kind, v_member, p_scheduled_date)
    returning * into v_question;

    if p_kind = 'pair_fixed' then
      for v_pair in select value from jsonb_array_elements(p_pairs) loop
        v_a := (v_pair ->> 'member_a')::uuid;
        v_b := (v_pair ->> 'member_b')::uuid;

        if v_a is null or v_b is null or v_a = v_b then
          raise exception 'invalid_pairs' using errcode = '22023';
        end if;

        insert into public.question_pairs (question_id, member_a, member_b)
        values (v_question.id, least(v_a, v_b), greatest(v_a, v_b));
      end loop;
    end if;
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'questions_scheduled_date_key' then
        raise exception 'date_taken' using errcode = '23505';
      end if;
      raise exception 'invalid_pairs' using errcode = '22023';
    when check_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'questions_text_length' then
        raise exception 'invalid_text' using errcode = '22023';
      end if;
      raise exception 'invalid_pairs' using errcode = '22023';
    when not_null_violation then
      raise exception 'invalid_text' using errcode = '22023';
    when foreign_key_violation or invalid_text_representation or wrong_object_type then
      raise exception 'invalid_pairs' using errcode = '22023';
  end;

  return v_question;
end;
$$;

grant execute on function public.create_question(text, public.question_kind, date, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- taken_dates : dates déjà prises (sans aucun contenu), pour griser le calendrier.
-- ---------------------------------------------------------------------------
create function public.taken_dates(p_from date, p_to date)
returns setof date
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.current_member_id() is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'invalid_range' using errcode = '22023';
  end if;

  return query
    select q.scheduled_date
    from public.questions q
    where q.scheduled_date between p_from and p_to
    order by q.scheduled_date;
end;
$$;

grant execute on function public.taken_dates(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- assign_daily_question : garantit une question pour aujourd'hui (idempotente).
-- Tire une question de la banque de secours si personne n'en a programmé.
-- Appelée par get_today_question (filet de sécurité) et par le cron (phase 7).
-- Renvoie l'id de la question du jour, ou NULL si la banque est vide.
-- ---------------------------------------------------------------------------
create function private.assign_daily_question()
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

  update public.questions q
     set scheduled_date = v_today
   where q.id = (
     select f.id
     from public.questions f
     where f.is_fallback and f.scheduled_date is null
     order by pg_catalog.random()
     limit 1
   )
  returning q.id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- get_today_question : la question du jour (0 ou 1 ligne).
-- ---------------------------------------------------------------------------
create function public.get_today_question()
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

  return query
    select q.id, q.text, q.kind, q.scheduled_date, q.is_fallback,
           q.author_id, a.display_name, a.avatar_url,
           exists (select 1 from public.votes v where v.question_id = q.id and v.voter_id = v_member),
           (select count(*)::integer from public.votes v where v.question_id = q.id)
    from public.questions q
    left join public.members a on a.id = q.author_id
    where q.id = v_id;
end;
$$;

grant execute on function public.get_today_question() to authenticated;

-- ---------------------------------------------------------------------------
-- get_history : questions des jours passés (hors aujourd'hui), de la plus récente
-- à la plus ancienne. Pagination par curseur : p_before = date de la dernière reçue.
-- ---------------------------------------------------------------------------
create function public.get_history(p_limit integer default 20, p_before date default null)
returns setof public.question_summary
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
  v_today  date := private.today_paris();
begin
  if v_member is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  return query
    select q.id, q.text, q.kind, q.scheduled_date, q.is_fallback,
           q.author_id, a.display_name, a.avatar_url,
           exists (select 1 from public.votes v where v.question_id = q.id and v.voter_id = v_member),
           (select count(*)::integer from public.votes v where v.question_id = q.id)
    from public.questions q
    left join public.members a on a.id = q.author_id
    where q.scheduled_date < least(coalesce(p_before, v_today), v_today)
    order by q.scheduled_date desc
    limit least(greatest(coalesce(p_limit, 20), 1), 100);
end;
$$;

grant execute on function public.get_history(integer, date) to authenticated;
