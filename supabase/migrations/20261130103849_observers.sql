-- Observateur : l'admin peut suivre un groupe dont il ne fait pas partie (ARCHITECTURE.md §4 bis).
--
-- Un profil observateur (members.is_observer, forcément admin) :
--   - est INVISIBLE pour les membres du groupe (ni candidat, ni dans la liste des membres,
--     ni photo, ni stats) ; seul lui-même le voit ;
--   - ne vote pas et ne peut pas être choisi (vote, binôme) ;
--   - ne pose pas de question (son nom apparaîtrait) ; il gère le groupe depuis /admin ;
--   - voit toutes les questions publiées et tous les votes SANS voter : exception voulue à la
--     règle « voter pour voir », réservée à l'observateur. question_summary.has_voted vaut
--     donc « peut voir les résultats » (a voté, ou observateur).
--
-- Création : admin_create_group(nom, p_observer => true).
--
-- Nouvelle erreur (clé stable) : observer_only (42501)

alter table public.members
  add column is_observer boolean not null default false,
  add constraint members_observer_is_admin check (not is_observer or is_admin);

-- ---------------------------------------------------------------------------
-- Helper
-- ---------------------------------------------------------------------------
create function private.is_observer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select m.is_observer from public.members m where m.id = private.current_member_id()),
    false
  )
$$;

grant execute on function private.is_observer() to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

-- Un observateur n'est visible que de lui-même et des admins du groupe.
drop policy members_select on public.members;

create policy members_select on public.members
  for select to authenticated
  using (
    group_id = (select private.current_group_id())
    and (not is_observer
         or user_id = (select auth.uid())
         or (select private.is_admin()))
  );

-- L'observateur voit tous les votes du groupe sans voter.
drop policy votes_select_after_voting on public.votes;

create policy votes_select_after_voting on public.votes
  for select to authenticated
  using (group_id = (select private.current_group_id())
         and ((select private.is_observer()) or private.has_voted(question_id)));

-- member_photos : sa politique passe par la RLS de members (sous-requête), donc la photo
-- d'un observateur est déjà invisible pour les membres.

-- ---------------------------------------------------------------------------
-- Un observateur ne vote pas et ne peut pas être choisi, quel que soit le chemin d'écriture.
-- ---------------------------------------------------------------------------
create or replace function private.validate_vote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind public.question_kind;
begin
  select q.kind into v_kind from public.questions q where q.id = new.question_id;

  if v_kind is null then
    raise exception 'question_not_found' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.members m where m.id = new.voter_id and m.is_observer) then
    raise exception 'observer_only' using errcode = '42501';
  end if;

  if (v_kind = 'single' and (new.target_a is null or new.target_b is not null or new.pair_id is not null))
     or (v_kind = 'pair_free' and (new.target_a is null or new.target_b is null or new.pair_id is not null
                                   or new.target_a >= new.target_b))
     or (v_kind = 'pair_fixed' and (new.pair_id is null or new.target_a is not null or new.target_b is not null
                                    or not exists (
                                      select 1 from public.question_pairs p
                                      where p.id = new.pair_id and p.question_id = new.question_id
                                    )))
     or exists (select 1 from public.members m
                 where m.id in (new.target_a, new.target_b) and m.is_observer)
  then
    raise exception 'invalid_vote' using errcode = '22023';
  end if;

  return new;
end;
$$;

create function private.validate_pair()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.members m
              where m.id in (new.member_a, new.member_b) and m.is_observer) then
    raise exception 'invalid_pairs' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke execute on function private.validate_pair() from public, anon, authenticated;

create trigger question_pairs_validate
  before insert or update on public.question_pairs
  for each row
  execute function private.validate_pair();

-- ---------------------------------------------------------------------------
-- RPC
-- ---------------------------------------------------------------------------

-- has_voted = « peut voir les résultats » : a voté, ou observateur.
create or replace function private.question_summaries(p_question_ids uuid[], p_member_id uuid)
returns setof public.question_summary
language sql
stable
security definer
set search_path = ''
as $$
  select q.id, q.text, q.kind, q.scheduled_date, q.is_fallback,
         q.author_id, a.display_name, a.avatar_url,
         me.is_observer
           or exists (select 1 from public.votes v where v.question_id = q.id and v.voter_id = p_member_id),
         (select count(*)::integer from public.votes v where v.question_id = q.id)
  from public.questions q
  -- Garde-fou : uniquement des questions du groupe du membre…
  join public.members me on me.id = p_member_id and me.group_id = q.group_id
  left join public.members a on a.id = q.author_id
  where q.id = any (p_question_ids)
    -- … et publiées.
    and q.scheduled_date <= private.today_paris()
$$;

create or replace function public.cast_vote(
  p_question_id uuid,
  p_target_a uuid default null,
  p_target_b uuid default null,
  p_pair_id uuid default null
)
returns public.votes
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member   uuid := private.current_member_id();
  v_group    uuid := private.current_group_id();
  v_question public.questions;
  v_a        uuid := p_target_a;
  v_b        uuid := p_target_b;
  v_vote     public.votes;
begin
  if v_member is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  if private.is_observer() then
    raise exception 'observer_only' using errcode = '42501';
  end if;

  select * into v_question
    from public.questions q
   where q.id = p_question_id and q.group_id = v_group;

  -- Question inexistante, d'un autre groupe ou pas encore publiée : même erreur.
  if not found or v_question.scheduled_date > private.today_paris() then
    raise exception 'question_not_found' using errcode = 'P0002';
  end if;

  -- Binôme libre : forme canonique (A + B et B + A sont le même binôme).
  if v_question.kind = 'pair_free' and v_a is not null and v_b is not null and v_a > v_b then
    v_a := p_target_b;
    v_b := p_target_a;
  end if;

  begin
    -- Les clés étrangères composites refusent toute cible d'un autre groupe,
    -- le trigger votes_validate toute cible observatrice.
    insert into public.votes (group_id, question_id, voter_id, target_a, target_b, pair_id)
    values (v_group, p_question_id, v_member, v_a, v_b, p_pair_id)
    returning * into v_vote;
  exception
    when unique_violation then
      raise exception 'already_voted' using errcode = '23505';
    when foreign_key_violation or check_violation then
      raise exception 'invalid_vote' using errcode = '22023';
  end;

  return v_vote;
end;
$$;

create or replace function public.create_question(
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
  v_group      uuid := private.current_group_id();
  v_question   public.questions;
  v_pair       jsonb;
  v_a          uuid;
  v_b          uuid;
  v_constraint text;
begin
  if v_member is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  -- Son nom apparaîtrait comme auteur : un observateur ne pose pas de question.
  if private.is_observer() then
    raise exception 'observer_only' using errcode = '42501';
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
    insert into public.questions (group_id, text, kind, author_id, scheduled_date)
    values (v_group, btrim(p_text), p_kind, v_member, p_scheduled_date)
    returning * into v_question;

    if p_kind = 'pair_fixed' then
      for v_pair in select value from jsonb_array_elements(p_pairs) loop
        v_a := (v_pair ->> 'member_a')::uuid;
        v_b := (v_pair ->> 'member_b')::uuid;

        if v_a is null or v_b is null or v_a = v_b then
          raise exception 'invalid_pairs' using errcode = '22023';
        end if;

        -- Membre d'un autre groupe : refusé par les clés étrangères composites ;
        -- observateur : refusé par le trigger question_pairs_validate.
        insert into public.question_pairs (group_id, question_id, member_a, member_b)
        values (v_group, v_question.id, least(v_a, v_b), greatest(v_a, v_b));
      end loop;
    end if;
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'questions_group_date_key' then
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

-- Tableau de bord : l'observateur ne compte pas parmi les membres.
create or replace function public.admin_overview()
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
  v_group uuid := private.current_group_id();
begin
  perform private.require_admin();

  return query
    select
      (select count(*)::integer from public.members m where m.group_id = v_group and not m.is_observer),
      (select count(*)::integer from public.members m
        where m.group_id = v_group and not m.is_observer and m.user_id is not null),
      i.code,
      i.max_members,
      (select count(*)::integer from private.fallback_remaining(v_group)),
      (select count(*)::integer from public.questions q where q.group_id = v_group and q.is_fallback),
      (select count(*)::integer from public.questions q where q.group_id = v_group and q.scheduled_date > v_today),
      (select min(v_today + n)
         from pg_catalog.generate_series(1, 366) n
        where not exists (select 1 from public.questions q
                           where q.group_id = v_group and q.scheduled_date = v_today + n)),
      r.end_time,
      r.status
    from (select 1) one
    left join private.group_invitations i on i.group_id = v_group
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

-- Limite d'invitation : l'observateur ne prend pas de place.
create or replace function public.join_with_invite(p_code text, p_member_id uuid default null)
returns public.members
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_member public.members;
  v_invite private.group_invitations;
  v_user   auth.users;
  v_name   text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  -- Verrou : sérialise les arrivées simultanées dans un groupe (limite de membres,
  -- profil revendiqué deux fois).
  select * into v_invite
    from private.group_invitations i
   where i.code = upper(btrim(coalesce(p_code, '')))
   for update;

  if not found then
    select * into v_member from public.members m where m.id = private.current_member_id();
    if found then
      return v_member;
    end if;
    if not private.invitations_open() then
      raise exception 'invite_closed' using errcode = '42501';
    end if;
    raise exception 'invalid_invite' using errcode = '22023';
  end if;

  select * into v_member from public.members m
   where m.user_id = v_uid and m.group_id = v_invite.group_id;
  if found then
    perform private.set_active_group(v_uid, v_invite.group_id);
    return v_member;
  end if;

  select * into v_user from auth.users u where u.id = v_uid;

  if p_member_id is not null then
    -- Le trigger members_link_user relie le compte (par email) et reprend l'avatar Google.
    -- Revendiquer ne change pas le nombre de membres : pas de contrôle de limite.
    update public.members m
       set email = v_user.email
     where m.id = p_member_id
       and m.group_id = v_invite.group_id
       and m.user_id is null
       and m.email is null
    returning * into v_member;

    if not found then
      raise exception 'placeholder_taken' using errcode = '23505';
    end if;

    perform private.set_active_group(v_uid, v_invite.group_id);
    return v_member;
  end if;

  if v_invite.max_members is not null
     and (select count(*) from public.members m
           where m.group_id = v_invite.group_id and not m.is_observer)
         >= v_invite.max_members then
    raise exception 'group_full' using errcode = '53400';
  end if;

  v_name := left(btrim(coalesce(
    nullif(btrim(v_user.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(v_user.raw_user_meta_data ->> 'name'), ''),
    split_part(v_user.email, '@', 1)
  )), 40);

  insert into public.members (group_id, email, display_name)
  values (v_invite.group_id, v_user.email, v_name)
  returning * into v_member;

  perform private.set_active_group(v_uid, v_invite.group_id);
  return v_member;
end;
$$;

-- Création de groupe : p_observer = l'admin suit le groupe sans en faire partie.
drop function public.admin_create_group(text);

create function public.admin_create_group(p_name text, p_observer boolean default false)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_me     public.members;
  v_group  uuid;
  v_member uuid;
begin
  perform private.require_admin();

  if p_name is null or pg_catalog.char_length(pg_catalog.btrim(p_name)) not between 1 and 40 then
    raise exception 'invalid_group_name' using errcode = '22023';
  end if;

  select * into v_me from public.members m where m.id = private.current_member_id();

  insert into private.groups (name) values (pg_catalog.btrim(p_name)) returning id into v_group;

  -- Le trigger members_link_user relie le profil au compte (par email).
  insert into public.members (group_id, email, display_name, avatar_url, is_admin, is_observer)
  values (v_group, v_me.email, v_me.display_name, v_me.avatar_url, true, coalesce(p_observer, false))
  returning id into v_member;

  insert into public.member_photos (member_id, photo)
  select v_member, p.photo from public.member_photos p where p.member_id = v_me.id;

  perform private.set_active_group(auth.uid(), v_group);
  return v_group;
end;
$$;

grant execute on function public.admin_create_group(text, boolean) to authenticated;
