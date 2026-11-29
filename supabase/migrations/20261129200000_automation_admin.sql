-- Phase 7 : automatisation (pg_cron) et administration.
--
-- 1. pg_cron : un job toutes les heures (UTC) appelle private.hourly_tick(), qui raisonne en
--    heure de Paris (gère seul les changements d'heure, voir ARCHITECTURE.md §6).
-- 2. RPC d'administration (admin uniquement, erreur `not_admin` sinon) : tableau de bord,
--    invitations, banque de secours.
-- 3. Un admin ne peut pas se supprimer lui-même (il perdrait l'accès à l'administration).
--
-- Erreurs (clés stables) : not_admin, invalid_text, invalid_kind, invalid_max_members,
-- fallback_not_found

-- ---------------------------------------------------------------------------
-- pg_cron (méthode documentée par Supabase)
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

-- ---------------------------------------------------------------------------
-- hourly_tick : appelée par pg_cron au début de chaque heure.
-- p_now n'existe que pour les tests (simuler une heure de Paris donnée).
-- ---------------------------------------------------------------------------
create function private.hourly_tick(p_now timestamptz default pg_catalog.now())
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_hour integer := extract(hour from p_now at time zone 'Europe/Paris')::integer;
begin
  -- Toutes les heures, pas seulement à minuit : assign_daily_question est idempotente,
  -- donc si l'exécution de minuit échoue, celle de 1 h rattrape.
  perform private.assign_daily_question();

  -- 3 h : purge de l'historique des exécutions (pg_cron ne le fait jamais seul).
  if v_hour = 3 then
    delete from cron.job_run_details d
     where d.end_time < p_now - interval '30 days';
  end if;

  -- 9 h : notification quotidienne (phase 8).
end;
$$;

revoke execute on function private.hourly_tick(timestamptz) from public, anon, authenticated;

-- cron.schedule remplace un job existant du même nom : rejouable sans doublon.
select cron.schedule('hourly-tick', '0 * * * *', 'select private.hourly_tick()');

-- ---------------------------------------------------------------------------
-- Garde commune des RPC d'administration.
-- ---------------------------------------------------------------------------
create function private.require_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function private.require_admin() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- admin_overview : tableau de bord (une ligne). Jamais le contenu des questions futures.
-- ---------------------------------------------------------------------------
create function public.admin_overview()
returns table (
  member_count       integer,
  linked_count       integer,
  invite_code        text,
  invite_max_members integer,
  fallback_remaining integer,
  fallback_used      integer,
  upcoming_count     integer,
  next_free_day      date,
  last_tick_at       timestamptz,
  last_tick_status   text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.today_paris();
begin
  perform private.require_admin();

  return query
    select
      (select count(*)::integer from public.members),
      (select count(*)::integer from public.members m where m.user_id is not null),
      s.invite_code,
      s.invite_max_members,
      (select count(*)::integer from public.questions q where q.is_fallback and q.scheduled_date is null),
      (select count(*)::integer from public.questions q where q.is_fallback and q.scheduled_date is not null),
      (select count(*)::integer from public.questions q where q.scheduled_date > v_today),
      (select min(v_today + i)
         from pg_catalog.generate_series(1, 366) i
        where not exists (select 1 from public.questions q where q.scheduled_date = v_today + i)),
      r.end_time,
      r.status
    from private.settings s
    left join lateral (
      select d.end_time, d.status
      from cron.job_run_details d
      join cron.job j on j.jobid = d.jobid
      where j.jobname = 'hourly-tick'
      order by d.start_time desc
      limit 1
    ) r on true;
end;
$$;

grant execute on function public.admin_overview() to authenticated;

-- ---------------------------------------------------------------------------
-- Invitations depuis l'app (mêmes effets que les commandes du SQL Editor).
-- ---------------------------------------------------------------------------

-- Via l'API, PostgREST charge `safeupdate`, qui refuse tout UPDATE sans WHERE
-- (« UPDATE requires a WHERE clause ») : on cible explicitement la ligne unique.
-- Invisible tant que ces fonctions n'étaient appelées que depuis le SQL Editor.
create or replace function private.open_invitations(p_max_members integer default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text := upper(encode(extensions.gen_random_bytes(6), 'hex'));
begin
  update private.settings s
     set invite_code = v_code,
         invite_max_members = p_max_members
   where s.id;
  return v_code;
end;
$$;

create or replace function private.close_invitations()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  update private.settings s
     set invite_code = null,
         invite_max_members = null
   where s.id;

  delete from auth.users u
   where not exists (select 1 from public.members m where m.user_id = u.id);
  get diagnostics v_deleted = row_count;

  return v_deleted;
end;
$$;

create function public.admin_open_invitations(p_max_members integer default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();

  if p_max_members is not null and (p_max_members < 1 or p_max_members > 100) then
    raise exception 'invalid_max_members' using errcode = '22023';
  end if;

  return private.open_invitations(p_max_members);
end;
$$;

create function public.admin_close_invitations()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return private.close_invitations();
end;
$$;

grant execute on function public.admin_open_invitations(integer) to authenticated;
grant execute on function public.admin_close_invitations() to authenticated;

-- ---------------------------------------------------------------------------
-- Banque de secours. La lecture passe par la RLS de questions (l'admin voit la banque).
-- ---------------------------------------------------------------------------

-- Ajout en masse. Tout le lot est refusé si un texte est invalide ; les doublons
-- (déjà dans la banque, ou répétés dans le lot, casse et espaces ignorés) sont ignorés.
-- Renvoie le nombre de questions réellement ajoutées.
create function public.admin_add_fallback_questions(
  p_texts text[],
  p_kind  public.question_kind default 'single'
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.require_admin();

  if p_kind is null or p_kind = 'pair_fixed' then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;

  if p_texts is null
     or pg_catalog.cardinality(p_texts) not between 1 and 500
     or exists (
       select 1 from pg_catalog.unnest(p_texts) t
       where t is null or pg_catalog.char_length(pg_catalog.btrim(t)) not between 5 and 280
     ) then
    raise exception 'invalid_text' using errcode = '22023';
  end if;

  insert into public.questions (text, kind, is_fallback)
  select distinct on (pg_catalog.lower(pg_catalog.btrim(u.t))) pg_catalog.btrim(u.t), p_kind, true
  from pg_catalog.unnest(p_texts) with ordinality as u(t, n)
  where not exists (
    select 1 from public.questions q
    where q.is_fallback
      and pg_catalog.lower(pg_catalog.btrim(q.text)) = pg_catalog.lower(pg_catalog.btrim(u.t))
  )
  order by pg_catalog.lower(pg_catalog.btrim(u.t)), u.n;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Correction / suppression : uniquement une question de secours jamais utilisée.
create function public.admin_update_fallback(p_id uuid, p_text text)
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
   where q.id = p_id and q.is_fallback and q.scheduled_date is null;

  if not found then
    raise exception 'fallback_not_found' using errcode = 'P0002';
  end if;
end;
$$;

create function public.admin_delete_fallback(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();

  delete from public.questions q
   where q.id = p_id and q.is_fallback and q.scheduled_date is null;

  if not found then
    raise exception 'fallback_not_found' using errcode = 'P0002';
  end if;
end;
$$;

grant execute on function public.admin_add_fallback_questions(text[], public.question_kind) to authenticated;
grant execute on function public.admin_update_fallback(uuid, text) to authenticated;
grant execute on function public.admin_delete_fallback(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Membres : un admin ne peut pas supprimer son propre profil.
-- ---------------------------------------------------------------------------
drop policy members_delete_admin on public.members;

create policy members_delete_admin on public.members
  for delete to authenticated
  using ((select private.is_admin()) and id <> (select private.current_member_id()));
