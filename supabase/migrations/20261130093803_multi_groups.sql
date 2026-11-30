-- Plusieurs groupes d'amis dans la même app (ARCHITECTURE.md §4 bis).
--
-- Principe :
--   - private.groups : un groupe d'amis. Le groupe existant devient « 3e1i ».
--   - Un compte Google a un profil (public.members) par groupe dont il fait partie.
--   - Groupe ACTIF d'un compte : private.active_group (changé par switch_group), à défaut
--     son groupe le plus ancien. private.current_member_id() = son profil dans ce groupe.
--   - Toutes les données portent un group_id. Les clés étrangères composites (group_id, …)
--     rendent impossible un vote, un binôme ou une question qui mélange deux groupes.
--   - Banque de secours COMMUNE (private.fallback_bank) : chaque groupe y tire ses questions
--     de son côté, au hasard ; la question tirée est copiée dans public.questions.
--   - Une seule notification par jour et par appareil (inchangé).
--
-- Rétrocompatible avec le front précédent tant qu'il n'existe qu'un groupe : mêmes RPC,
-- même lecture de members par user_id (la RLS ne renvoie que le profil du groupe actif).
--
-- Nouvelles erreurs (clés stables) : group_not_found, invalid_group_name

-- ---------------------------------------------------------------------------
-- 0. Comptages avant migration (vérifiés à la fin : toute différence annule tout).
-- ---------------------------------------------------------------------------
create temp table multi_groups_before as
select
  (select count(*) from public.members)                                     as members,
  (select count(*) from public.questions where scheduled_date is not null)  as published,
  (select count(*) from public.questions where is_fallback)                 as bank,
  (select count(*) from public.votes)                                       as votes,
  (select count(*) from public.question_pairs)                              as pairs,
  (select count(*) from public.member_photos)                               as photos,
  (select count(*) from public.push_subscriptions)                          as subscriptions,
  (select count(*) from private.fallback_plan)                              as plan,
  (select count(*) from private.settings where invite_code is not null)     as invitations;

-- ---------------------------------------------------------------------------
-- 1. Groupes et groupe actif
-- ---------------------------------------------------------------------------
create table private.groups (
  id         uuid primary key default gen_random_uuid(),
  name       text not null
               constraint groups_name_length check (char_length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);

alter table private.groups enable row level security;
revoke all on table private.groups from public, anon, authenticated;

insert into private.groups (name) values ('3e1i');

create table private.active_group (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  group_id   uuid not null references private.groups (id) on delete cascade,
  updated_at timestamptz not null default now()
);

create index active_group_group_id_idx on private.active_group (group_id);

alter table private.active_group enable row level security;
revoke all on table private.active_group from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. members : un profil par groupe
-- ---------------------------------------------------------------------------
alter table public.members add column group_id uuid references private.groups (id);

update public.members m
   set group_id = (select g.id from private.groups g)
 where m.group_id is null;

alter table public.members alter column group_id set not null;

alter table public.members
  drop constraint members_email_key,
  drop constraint members_user_id_key;

alter table public.members
  add constraint members_group_email_key unique (group_id, email),
  add constraint members_group_user_key unique (group_id, user_id),
  add constraint members_group_id_key unique (group_id, id);

create index members_user_id_idx on public.members (user_id);

-- ---------------------------------------------------------------------------
-- 3. Banque de secours commune
-- Les questions de secours existantes (utilisées ou non) y sont copiées AVEC LEUR id :
-- une question déjà publiée garde sa ligne (et ses votes) et pointe vers son entrée.
-- ---------------------------------------------------------------------------
create table private.fallback_bank (
  id         uuid primary key default gen_random_uuid(),
  text       text not null
               constraint fallback_bank_text_length check (char_length(btrim(text)) between 5 and 280),
  kind       public.question_kind not null default 'single'
               constraint fallback_bank_not_pair_fixed check (kind <> 'pair_fixed'),
  created_at timestamptz not null default now()
);

alter table private.fallback_bank enable row level security;
revoke all on table private.fallback_bank from public, anon, authenticated;

insert into private.fallback_bank (id, text, kind, created_at)
select q.id, q.text, q.kind, q.created_at
from public.questions q
where q.is_fallback;

-- Réservations : une question de la banque, pour un groupe et un jour.
alter table private.fallback_plan drop constraint fallback_plan_question_id_fkey;
alter table private.fallback_plan rename column question_id to fallback_id;
alter table private.fallback_plan add column group_id uuid references private.groups (id) on delete cascade;

update private.fallback_plan p
   set group_id = (select g.id from private.groups g)
 where p.group_id is null;

alter table private.fallback_plan alter column group_id set not null;

alter table private.fallback_plan
  drop constraint fallback_plan_pkey,
  drop constraint fallback_plan_question_id_key;

alter table private.fallback_plan
  add constraint fallback_plan_pkey primary key (group_id, day),
  add constraint fallback_plan_group_fallback_key unique (group_id, fallback_id),
  add constraint fallback_plan_fallback_id_fkey
    foreign key (fallback_id) references private.fallback_bank (id) on delete cascade;

create index fallback_plan_fallback_id_idx on private.fallback_plan (fallback_id);

-- ---------------------------------------------------------------------------
-- 4. questions
-- ---------------------------------------------------------------------------
alter table public.questions
  add column group_id uuid,
  add column fallback_id uuid;

update public.questions q
   set fallback_id = q.id
 where q.is_fallback and q.fallback_id is null;

-- Les questions de secours jamais tirées ne vivent plus que dans la banque.
delete from public.questions q
 where q.is_fallback and q.scheduled_date is null;

update public.questions q
   set group_id = (select g.id from private.groups g)
 where q.group_id is null;

alter table public.questions
  alter column group_id set not null,
  alter column scheduled_date set not null;

alter table public.questions
  drop constraint questions_scheduled_date_key,
  drop constraint questions_author_id_fkey;

alter table public.questions
  add constraint questions_group_fkey foreign key (group_id) references private.groups (id),
  add constraint questions_group_date_key unique (group_id, scheduled_date),
  add constraint questions_group_id_key unique (group_id, id),
  add constraint questions_group_fallback_key unique (group_id, fallback_id),
  -- Restrict : l'historique est immuable, un auteur ne peut pas être supprimé.
  add constraint questions_author_fkey
    foreign key (group_id, author_id) references public.members (group_id, id) on delete restrict,
  add constraint questions_fallback_fkey
    foreign key (fallback_id) references private.fallback_bank (id) on delete set null,
  add constraint questions_fallback_link check (fallback_id is null or is_fallback);

create index questions_fallback_id_idx on public.questions (fallback_id);

-- ---------------------------------------------------------------------------
-- 5. question_pairs : le binôme, ses deux membres et la question sont du même groupe.
-- ---------------------------------------------------------------------------
alter table public.question_pairs add column group_id uuid;

update public.question_pairs p
   set group_id = q.group_id
  from public.questions q
 where q.id = p.question_id and p.group_id is null;

alter table public.question_pairs alter column group_id set not null;

alter table public.question_pairs
  drop constraint question_pairs_question_id_fkey,
  drop constraint question_pairs_member_a_fkey,
  drop constraint question_pairs_member_b_fkey;

alter table public.question_pairs
  add constraint question_pairs_group_id_key unique (group_id, id),
  add constraint question_pairs_question_fkey
    foreign key (group_id, question_id) references public.questions (group_id, id) on delete cascade,
  add constraint question_pairs_member_a_fkey
    foreign key (group_id, member_a) references public.members (group_id, id),
  add constraint question_pairs_member_b_fkey
    foreign key (group_id, member_b) references public.members (group_id, id);

-- ---------------------------------------------------------------------------
-- 6. votes : votant, cibles, binôme et question sont du même groupe.
-- ---------------------------------------------------------------------------
alter table public.votes add column group_id uuid;

update public.votes v
   set group_id = q.group_id
  from public.questions q
 where q.id = v.question_id and v.group_id is null;

alter table public.votes alter column group_id set not null;

alter table public.votes
  drop constraint votes_question_id_fkey,
  drop constraint votes_voter_id_fkey,
  drop constraint votes_target_a_fkey,
  drop constraint votes_target_b_fkey,
  drop constraint votes_pair_id_fkey;

alter table public.votes
  add constraint votes_question_fkey
    foreign key (group_id, question_id) references public.questions (group_id, id) on delete cascade,
  add constraint votes_voter_fkey
    foreign key (group_id, voter_id) references public.members (group_id, id) on delete cascade,
  add constraint votes_target_a_fkey
    foreign key (group_id, target_a) references public.members (group_id, id),
  add constraint votes_target_b_fkey
    foreign key (group_id, target_b) references public.members (group_id, id),
  add constraint votes_pair_fkey
    foreign key (group_id, pair_id) references public.question_pairs (group_id, id);

-- Index couvrant les clés étrangères composites (remplacent les index sur une colonne).
drop index public.questions_author_id_idx;
drop index public.question_pairs_member_a_idx;
drop index public.question_pairs_member_b_idx;
drop index public.votes_voter_id_idx;
drop index public.votes_target_a_idx;
drop index public.votes_target_b_idx;
drop index public.votes_pair_id_idx;

create index questions_group_author_idx on public.questions (group_id, author_id);
create index question_pairs_group_question_idx on public.question_pairs (group_id, question_id);
create index question_pairs_group_member_a_idx on public.question_pairs (group_id, member_a);
create index question_pairs_group_member_b_idx on public.question_pairs (group_id, member_b);
create index votes_group_question_idx on public.votes (group_id, question_id);
create index votes_group_voter_idx on public.votes (group_id, voter_id);
create index votes_group_target_a_idx on public.votes (group_id, target_a);
create index votes_group_target_b_idx on public.votes (group_id, target_b);
create index votes_group_pair_idx on public.votes (group_id, pair_id);

-- ---------------------------------------------------------------------------
-- 7. Invitations par groupe (le code désigne le groupe).
-- Une invitation ouverte au moment de la migration reste valable, pour « 3e1i ».
-- ---------------------------------------------------------------------------
create table private.group_invitations (
  group_id    uuid primary key references private.groups (id) on delete cascade,
  code        text not null
                constraint group_invitations_code_key unique
                constraint group_invitations_code_length check (char_length(code) >= 10),
  max_members integer
                constraint group_invitations_max_members_positive check (max_members is null or max_members > 0),
  created_at  timestamptz not null default now()
);

alter table private.group_invitations enable row level security;
revoke all on table private.group_invitations from public, anon, authenticated;

insert into private.group_invitations (group_id, code, max_members)
select g.id, s.invite_code, s.invite_max_members
from private.settings s
cross join private.groups g
where s.invite_code is not null;

alter table private.settings
  drop column invite_code,
  drop column invite_max_members;

-- ---------------------------------------------------------------------------
-- 8. Helpers
-- ---------------------------------------------------------------------------

-- Groupe actif du compte connecté : celui choisi (s'il en fait encore partie), sinon son
-- groupe le plus ancien. NULL s'il n'est membre d'aucun groupe.
create function private.current_group_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select a.group_id
       from private.active_group a
      where a.user_id = auth.uid()
        and exists (select 1 from public.members m
                     where m.user_id = a.user_id and m.group_id = a.group_id)),
    (select m.group_id
       from public.members m
       join private.groups g on g.id = m.group_id
      where m.user_id = auth.uid()
      order by g.created_at, g.id
      limit 1)
  )
$$;

-- Profil du compte connecté DANS LE GROUPE ACTIF.
create or replace function private.current_member_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id
    from public.members m
   where m.user_id = auth.uid()
     and m.group_id = private.current_group_id()
$$;

-- Admin du groupe actif.
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select m.is_admin from public.members m
      where m.user_id = auth.uid() and m.group_id = private.current_group_id()),
    false
  )
$$;

-- Tous les profils du compte connecté (tous groupes) : ses abonnements push.
create function private.my_member_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(pg_catalog.array_agg(m.id), '{}')
    from public.members m
   where m.user_id = auth.uid()
$$;

create function private.set_active_group(p_user_id uuid, p_group_id uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into private.active_group as a (user_id, group_id)
  values (p_user_id, p_group_id)
  on conflict (user_id) do update
    set group_id = excluded.group_id,
        updated_at = pg_catalog.now()
$$;

-- Sérialise les tirages et réservations de la banque de secours, groupe par groupe.
create function private.lock_group_fallback(p_group_id uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('askus.fallback'),
    pg_catalog.hashtext(p_group_id::text)
  )
$$;

grant execute on function private.current_group_id() to authenticated;
grant execute on function private.my_member_ids() to authenticated;
revoke execute on function private.set_active_group(uuid, uuid) from public, anon, authenticated;
revoke execute on function private.lock_group_fallback(uuid) from public, anon, authenticated;

-- Un membre ajouté depuis l'API (/admin) l'est dans le groupe actif de l'admin.
alter table public.members alter column group_id set default private.current_group_id();

-- ---------------------------------------------------------------------------
-- 9. Politiques RLS : chaque table filtre explicitement sur le groupe actif.
-- ---------------------------------------------------------------------------

-- members
drop policy members_select on public.members;
drop policy members_insert_admin on public.members;
drop policy members_update_self_or_admin on public.members;
drop policy members_delete_admin on public.members;

create policy members_select on public.members
  for select to authenticated
  using (group_id = (select private.current_group_id()));

create policy members_insert_admin on public.members
  for insert to authenticated
  with check ((select private.is_admin()) and group_id = (select private.current_group_id()));

create policy members_update_self_or_admin on public.members
  for update to authenticated
  using (group_id = (select private.current_group_id())
         and (user_id = (select auth.uid()) or (select private.is_admin())))
  with check (group_id = (select private.current_group_id())
              and (user_id = (select auth.uid()) or (select private.is_admin())));

create policy members_delete_admin on public.members
  for delete to authenticated
  using ((select private.is_admin())
         and group_id = (select private.current_group_id())
         and id <> (select private.current_member_id()));

-- questions
drop policy questions_select on public.questions;
drop policy questions_update_own_future on public.questions;
drop policy questions_delete_own_future on public.questions;

create policy questions_select on public.questions
  for select to authenticated
  using (
    group_id = (select private.current_group_id())
    and (
      scheduled_date <= (select private.today_paris())
      or author_id = (select private.current_member_id())
    )
  );

create policy questions_update_own_future on public.questions
  for update to authenticated
  using (group_id = (select private.current_group_id())
         and author_id = (select private.current_member_id())
         and scheduled_date > (select private.today_paris()))
  with check (group_id = (select private.current_group_id())
              and author_id = (select private.current_member_id())
              and scheduled_date > (select private.today_paris()));

create policy questions_delete_own_future on public.questions
  for delete to authenticated
  using (group_id = (select private.current_group_id())
         and author_id = (select private.current_member_id())
         and scheduled_date > (select private.today_paris()));

-- question_pairs
drop policy question_pairs_select on public.question_pairs;

create policy question_pairs_select on public.question_pairs
  for select to authenticated
  using (group_id = (select private.current_group_id())
         and exists (select 1 from public.questions q where q.id = question_pairs.question_id));

-- votes
drop policy votes_select_after_voting on public.votes;

create policy votes_select_after_voting on public.votes
  for select to authenticated
  using (group_id = (select private.current_group_id()) and private.has_voted(question_id));

-- push_subscriptions : les abonnements de tous mes profils (un appareil reste à moi
-- quel que soit le groupe actif) ; on s'abonne pour le profil du groupe actif.
drop policy push_subscriptions_select_own on public.push_subscriptions;
drop policy push_subscriptions_delete_own on public.push_subscriptions;

create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated
  using (member_id = any ((select private.my_member_ids())::uuid[]));

create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated
  using (member_id = any ((select private.my_member_ids())::uuid[]));

-- member_photos
drop policy member_photos_select on public.member_photos;

create policy member_photos_select on public.member_photos
  for select to authenticated
  using (exists (
    select 1 from public.members m
     where m.id = member_photos.member_id
       and m.group_id = (select private.current_group_id())
  ));

-- ---------------------------------------------------------------------------
-- 10. Questions et votes
-- ---------------------------------------------------------------------------
create or replace function private.question_summaries(p_question_ids uuid[], p_member_id uuid)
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
    -- Les clés étrangères composites refusent toute cible d'un autre groupe.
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

        -- Membre d'un autre groupe : refusé par les clés étrangères composites.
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

create or replace function public.taken_dates(p_from date, p_to date)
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
    where q.group_id = private.current_group_id()
      and q.scheduled_date between p_from and p_to
    order by q.scheduled_date;
end;
$$;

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
    where q.group_id = private.current_group_id()
      and q.scheduled_date < least(coalesce(p_before, v_today), v_today)
    order by q.scheduled_date desc
    limit least(greatest(coalesce(p_limit, 20), 1), 100)
  ) page;

  return query
    select * from private.question_summaries(coalesce(v_ids, '{}'), v_member) s
    order by s.scheduled_date desc;
end;
$$;

create or replace function public.get_question(p_date date)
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
  where q.group_id = private.current_group_id()
    and q.scheduled_date = p_date
    and q.scheduled_date <= private.today_paris();

  if v_id is null then
    return;
  end if;

  return query select * from private.question_summaries(array[v_id], v_member);
end;
$$;

-- ---------------------------------------------------------------------------
-- 11. Question du jour et banque de secours, par groupe
-- ---------------------------------------------------------------------------

-- Questions de la banque que ce groupe n'a encore jamais tirées.
create function private.fallback_remaining(p_group_id uuid)
returns setof private.fallback_bank
language sql
stable
security definer
set search_path = ''
as $$
  select b.*
    from private.fallback_bank b
   where not exists (select 1 from public.questions q
                      where q.group_id = p_group_id and q.fallback_id = b.id)
$$;

revoke execute on function private.fallback_remaining(uuid) from public, anon, authenticated;

drop function private.assign_daily_question();

-- Garantit une question pour aujourd'hui dans ce groupe (idempotente). Sinon : la question
-- de la banque réservée pour ce jour, à défaut une question jamais tirée par ce groupe, au
-- hasard (sans tenir compte des autres groupes). Renvoie son id, NULL si la banque est épuisée.
create function private.assign_daily_question(p_group_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := private.today_paris();
  v_id    uuid;
  v_bank  private.fallback_bank;
begin
  if p_group_id is null then
    return null;
  end if;

  select q.id into v_id from public.questions q
   where q.group_id = p_group_id and q.scheduled_date = v_today;
  if found then
    return v_id;
  end if;

  -- Sérialise les appels concurrents, puis revérifie (READ COMMITTED : la requête
  -- suivante voit ce qu'un appel concurrent vient de valider).
  perform private.lock_group_fallback(p_group_id);

  select q.id into v_id from public.questions q
   where q.group_id = p_group_id and q.scheduled_date = v_today;
  if found then
    return v_id;
  end if;

  -- 1. La question prévue pour aujourd'hui (si ce groupe ne l'a pas déjà eue).
  select b.* into v_bank
    from private.fallback_plan p
    join private.fallback_remaining(p_group_id) b on b.id = p.fallback_id
   where p.group_id = p_group_id and p.day = v_today;

  -- 2. Sinon, au hasard parmi celles qui ne sont pas réservées pour un autre jour.
  if v_bank.id is null then
    select b.* into v_bank
      from private.fallback_remaining(p_group_id) b
     where not exists (select 1 from private.fallback_plan p
                        where p.group_id = p_group_id and p.fallback_id = b.id)
     order by pg_catalog.random()
     limit 1;
  end if;

  -- 3. En dernier recours, n'importe laquelle (même réservée).
  if v_bank.id is null then
    select b.* into v_bank
      from private.fallback_remaining(p_group_id) b
     order by pg_catalog.random()
     limit 1;
  end if;

  if v_bank.id is null then
    return null; -- banque épuisée pour ce groupe
  end if;

  insert into public.questions (group_id, text, kind, scheduled_date, is_fallback, fallback_id)
  values (p_group_id, v_bank.text, v_bank.kind, v_today, true, v_bank.id)
  returning id into v_id;

  delete from private.fallback_plan p
   where p.group_id = p_group_id
     and (p.day <= v_today or p.fallback_id = v_bank.id);

  return v_id;
end;
$$;

revoke execute on function private.assign_daily_question(uuid) from public, anon, authenticated;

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

  v_id := private.assign_daily_question(private.current_group_id());
  if v_id is null then
    return;
  end if;

  return query select * from private.question_summaries(array[v_id], v_member);
end;
$$;

drop function private.ensure_fallback_plan(integer);

-- Réserve une question de la banque pour chaque jour sans question de ce groupe,
-- d'aujourd'hui à aujourd'hui + p_days, et libère les réservations devenues inutiles.
create function private.ensure_fallback_plan(p_group_id uuid, p_days integer)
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
  perform private.lock_group_fallback(p_group_id);

  -- Jour passé, jour pris par un membre, ou question déjà tirée par ce groupe : la réservation saute.
  delete from private.fallback_plan p
   where p.group_id = p_group_id
     and (p.day < v_today
          or exists (select 1 from public.questions q
                      where q.group_id = p_group_id and q.scheduled_date = p.day)
          or exists (select 1 from public.questions q
                      where q.group_id = p_group_id and q.fallback_id = p.fallback_id));

  for v_day in
    select v_today + i from pg_catalog.generate_series(0, p_days) i
  loop
    if not exists (select 1 from public.questions q
                    where q.group_id = p_group_id and q.scheduled_date = v_day)
       and not exists (select 1 from private.fallback_plan p
                        where p.group_id = p_group_id and p.day = v_day) then
      insert into private.fallback_plan (group_id, day, fallback_id)
      select p_group_id, v_day, b.id
      from private.fallback_remaining(p_group_id) b
      where not exists (select 1 from private.fallback_plan p
                         where p.group_id = p_group_id and p.fallback_id = b.id)
      order by pg_catalog.random()
      limit 1;
    end if;
  end loop;
end;
$$;

revoke execute on function private.ensure_fallback_plan(uuid, integer) from public, anon, authenticated;

create or replace function private.hourly_tick(p_now timestamptz default pg_catalog.now())
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_hour  integer := extract(hour from p_now at time zone 'Europe/Paris')::integer;
  v_group uuid;
begin
  -- Toutes les heures, pas seulement à minuit : assign_daily_question est idempotente,
  -- donc si l'exécution de minuit échoue, celle de 1 h rattrape.
  for v_group in select g.id from private.groups g order by g.created_at, g.id loop
    perform private.assign_daily_question(v_group);
  end loop;

  -- 3 h : purge de l'historique des exécutions (pg_cron ne le fait jamais seul).
  if v_hour = 3 then
    delete from cron.job_run_details d
     where d.end_time < p_now - interval '30 days';
  end if;

  -- 9 h - 11 h : notification du jour, tant qu'elle n'est pas partie.
  if v_hour between 9 and 11
     and not exists (select 1 from private.push_log l where l.day = private.today_paris()) then
    perform private.request_daily_push();
  end if;
end;
$$;

-- Une seule notification par jour et par appareil (endpoint unique), quel que soit le
-- nombre de groupes : chaque appareil la reçoit si le groupe de son profil a une question.
create or replace function private.claim_daily_push(p_now timestamptz default pg_catalog.now())
returns table (
  sub_endpoint text,
  sub_p256dh   text,
  sub_auth     text,
  title        text,
  body         text,
  url          text,
  tag          text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_hour      integer := extract(hour from p_now at time zone 'Europe/Paris')::integer;
  v_today     date := private.today_paris();
  v_group     uuid;
  v_remaining integer;
begin
  if v_hour < 9 then
    return;
  end if;

  insert into private.push_log (day) values (v_today) on conflict do nothing;
  if not found then
    return; -- déjà réclamée aujourd'hui
  end if;

  for v_group in select g.id from private.groups g order by g.created_at, g.id loop
    perform private.assign_daily_question(v_group);
  end loop;

  -- Pas de question dans son groupe (banque de secours épuisée) : pas de notification.
  return query
    select s.endpoint, s.p256dh, s.auth, 'Ask Us !'::text, 'La question du jour est là !'::text,
           '/'::text, 'daily'::text
    from public.push_subscriptions s
    join public.members m on m.id = s.member_id
    where exists (select 1 from public.questions q
                   where q.group_id = m.group_id and q.scheduled_date = v_today);

  -- Alerte pour les admins quand la banque s'épuise pour l'un des groupes.
  select min((select count(*) from private.fallback_remaining(g.id)))::integer
    into v_remaining
    from private.groups g;

  if v_remaining < 7 then
    return query
      select s.endpoint, s.p256dh, s.auth, 'Ask Us · admin'::text,
             pg_catalog.format('Plus que %s question(s) dans la banque de secours.', v_remaining),
             '/admin'::text, 'admin-fallback'::text
      from public.push_subscriptions s
      join public.members m on m.id = s.member_id
      where m.is_admin;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 12. Administration (toujours sur le groupe actif de l'admin)
-- ---------------------------------------------------------------------------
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
      (select count(*)::integer from public.members m where m.group_id = v_group),
      (select count(*)::integer from public.members m where m.group_id = v_group and m.user_id is not null),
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

create or replace function public.admin_calendar(p_days integer default 30)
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
  v_group uuid := private.current_group_id();
begin
  perform private.require_admin();

  if p_days is null or p_days not between 1 and 90 then
    raise exception 'invalid_range' using errcode = '22023';
  end if;

  perform private.ensure_fallback_plan(v_group, p_days);

  -- Jour sans question publiée ni programmée : la question de la banque réservée
  -- (question_id = son id dans la banque, planned = true).
  return query
    select d.day,
           coalesce(q.id, b.id),
           coalesce(q.text, b.text),
           coalesce(q.kind, b.kind),
           case when q.id is not null then q.is_fallback when b.id is not null then true end,
           case when q.id is not null then false when b.id is not null then true end,
           q.author_id,
           a.display_name
    from (select v_today + i as day from pg_catalog.generate_series(0, p_days) i) d
    left join public.questions q on q.group_id = v_group and q.scheduled_date = d.day
    left join private.fallback_plan p on q.id is null and p.group_id = v_group and p.day = d.day
    left join private.fallback_bank b on b.id = p.fallback_id
    left join public.members a on a.id = q.author_id
    order by d.day;
end;
$$;

create or replace function public.admin_update_question(p_id uuid, p_text text)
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
   where q.id = p_id
     and q.group_id = private.current_group_id()
     and not q.is_fallback
     and q.scheduled_date > private.today_paris();

  if not found then
    raise exception 'question_not_found' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.admin_reroll_fallback(p_day date)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_group uuid := private.current_group_id();
  v_id    uuid;
begin
  perform private.require_admin();

  if p_day is null or p_day < private.today_paris()
     or exists (select 1 from public.questions q
                 where q.group_id = v_group and q.scheduled_date = p_day) then
    raise exception 'invalid_date' using errcode = '22023';
  end if;

  perform private.lock_group_fallback(v_group);

  select b.id into v_id
  from private.fallback_remaining(v_group) b
  where not exists (select 1 from private.fallback_plan p
                     where p.group_id = v_group and p.fallback_id = b.id)
  order by pg_catalog.random()
  limit 1;

  if v_id is null then
    raise exception 'question_not_found' using errcode = 'P0002'; -- banque épuisée
  end if;

  insert into private.fallback_plan as p (group_id, day, fallback_id)
  values (v_group, p_day, v_id)
  on conflict (group_id, day) do update set fallback_id = excluded.fallback_id;

  return v_id;
end;
$$;

-- Banque de secours : la liste montrée à l'admin = les questions que son groupe actif
-- n'a pas encore eues. Correction et suppression limitées à celles-là.
create function public.admin_fallback_bank()
returns table (id uuid, text text, kind public.question_kind, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();

  return query
    select b.id, b.text, b.kind, b.created_at
    from private.fallback_remaining(private.current_group_id()) b
    order by b.created_at desc, b.id;
end;
$$;

grant execute on function public.admin_fallback_bank() to authenticated;

create or replace function public.admin_add_fallback_questions(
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

  insert into private.fallback_bank (text, kind)
  select distinct on (pg_catalog.lower(pg_catalog.btrim(u.t))) pg_catalog.btrim(u.t), p_kind
  from pg_catalog.unnest(p_texts) with ordinality as u(t, n)
  where not exists (
    select 1 from private.fallback_bank b
    where pg_catalog.lower(pg_catalog.btrim(b.text)) = pg_catalog.lower(pg_catalog.btrim(u.t))
  )
  order by pg_catalog.lower(pg_catalog.btrim(u.t)), u.n;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.admin_update_fallback(p_id uuid, p_text text)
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

  -- Les questions déjà tirées gardent leur texte (copié au moment du tirage).
  update private.fallback_bank b
     set text = pg_catalog.btrim(p_text)
   where b.id = p_id
     and b.id in (select r.id from private.fallback_remaining(private.current_group_id()) r);

  if not found then
    raise exception 'fallback_not_found' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.admin_delete_fallback(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();

  delete from private.fallback_bank b
   where b.id = p_id
     and b.id in (select r.id from private.fallback_remaining(private.current_group_id()) r);

  if not found then
    raise exception 'fallback_not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 13. Invitations par groupe
-- ---------------------------------------------------------------------------
create or replace function private.invitations_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.group_invitations)
$$;

drop function private.open_invitations(integer);
drop function private.close_invitations();

-- SQL Editor : select private.open_invitations('<id du groupe>', 13);
-- Ouvre (ou régénère) les invitations du groupe et renvoie le code à partager.
create function private.open_invitations(p_group_id uuid, p_max_members integer default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if not exists (select 1 from private.groups g where g.id = p_group_id) then
    raise exception 'group_not_found' using errcode = 'P0002';
  end if;

  -- Code unique entre les groupes (une collision sur 48 bits n'arrive en pratique jamais).
  loop
    v_code := upper(encode(extensions.gen_random_bytes(6), 'hex'));
    exit when not exists (select 1 from private.group_invitations i
                           where i.code = v_code and i.group_id <> p_group_id);
  end loop;

  insert into private.group_invitations as i (group_id, code, max_members)
  values (p_group_id, v_code, p_max_members)
  on conflict (group_id) do update
    set code = excluded.code,
        max_members = excluded.max_members,
        created_at = pg_catalog.now();

  return v_code;
end;
$$;

-- SQL Editor : select private.close_invitations('<id du groupe>');
-- Ferme les invitations du groupe. Quand plus aucun groupe n'accueille personne, supprime
-- les comptes créés pendant l'ouverture qui n'ont rejoint aucun groupe. Renvoie leur nombre.
create function private.close_invitations(p_group_id uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_deleted integer := 0;
begin
  delete from private.group_invitations i where i.group_id = p_group_id;

  -- Un autre groupe accueille encore : ses arrivants n'ont peut-être pas fini de rejoindre.
  if exists (select 1 from private.group_invitations) then
    return 0;
  end if;

  delete from auth.users u
   where not exists (select 1 from public.members m where m.user_id = u.id);
  get diagnostics v_deleted = row_count;

  return v_deleted;
end;
$$;

revoke execute on function private.open_invitations(uuid, integer) from public, anon, authenticated;
revoke execute on function private.close_invitations(uuid) from public, anon, authenticated;

create or replace function public.admin_open_invitations(p_max_members integer default null)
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

  return private.open_invitations(private.current_group_id(), p_max_members);
end;
$$;

create or replace function public.admin_close_invitations()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return private.close_invitations(private.current_group_id());
end;
$$;

create or replace function public.invite_placeholders(p_code text)
returns table (id uuid, display_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_group uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not private.invitations_open() then
    raise exception 'invite_closed' using errcode = '42501';
  end if;

  select i.group_id into v_group
    from private.group_invitations i
   where i.code = upper(btrim(coalesce(p_code, '')));

  if v_group is null then
    raise exception 'invalid_invite' using errcode = '22023';
  end if;

  return query
    select m.id, m.display_name
    from public.members m
    where m.group_id = v_group and m.user_id is null and m.email is null
    order by m.display_name;
end;
$$;

-- Rejoint le groupe désigné par le code (nouveau profil, ou profil en attente p_member_id),
-- qui devient le groupe actif. Idempotente : déjà membre de ce groupe, on récupère son profil ;
-- code périmé ou fermé alors qu'on est déjà membre d'un groupe : son profil actuel.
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
     and (select count(*) from public.members m where m.group_id = v_invite.group_id)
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

-- ---------------------------------------------------------------------------
-- 14. Photos : l'admin du groupe actif, ou soi-même, pour un membre du groupe actif.
-- ---------------------------------------------------------------------------
create or replace function private.require_photo_rights(p_member_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.current_member_id() is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if not private.is_admin() and p_member_id is distinct from private.current_member_id() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  if not exists (select 1 from public.members m
                  where m.id = p_member_id and m.group_id = private.current_group_id()) then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 15. Groupes : liste, changement, création (admin), renommage (admin)
-- ---------------------------------------------------------------------------
create function public.my_groups()
returns table (id uuid, name text, is_active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.name, g.id = private.current_group_id()
    from private.groups g
   where exists (select 1 from public.members m
                  where m.group_id = g.id and m.user_id = auth.uid())
   order by g.created_at, g.id
$$;

-- Même erreur pour un groupe inexistant et pour un groupe dont on n'est pas membre.
create function public.switch_group(p_group_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
     or not exists (select 1 from public.members m
                     where m.user_id = auth.uid() and m.group_id = p_group_id) then
    raise exception 'group_not_found' using errcode = 'P0002';
  end if;

  perform private.set_active_group(auth.uid(), p_group_id);
end;
$$;

-- Crée un groupe, y crée le profil admin de celui qui le crée (même email, nom, avatar,
-- photo), puis en fait son groupe actif. Renvoie l'id du groupe.
create function public.admin_create_group(p_name text)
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
  insert into public.members (group_id, email, display_name, avatar_url, is_admin)
  values (v_group, v_me.email, v_me.display_name, v_me.avatar_url, true)
  returning id into v_member;

  insert into public.member_photos (member_id, photo)
  select v_member, p.photo from public.member_photos p where p.member_id = v_me.id;

  perform private.set_active_group(auth.uid(), v_group);
  return v_group;
end;
$$;

create function public.admin_rename_group(p_name text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();

  if p_name is null or pg_catalog.char_length(pg_catalog.btrim(p_name)) not between 1 and 40 then
    raise exception 'invalid_group_name' using errcode = '22023';
  end if;

  update private.groups g
     set name = pg_catalog.btrim(p_name)
   where g.id = private.current_group_id();
end;
$$;

grant execute on function public.my_groups() to authenticated;
grant execute on function public.switch_group(uuid) to authenticated;
grant execute on function public.admin_create_group(text) to authenticated;
grant execute on function public.admin_rename_group(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 16. Vérifications finales : toute différence annule la migration entière.
-- ---------------------------------------------------------------------------
do $$
declare
  b record;
begin
  select * into b from multi_groups_before;

  if (select count(*) from private.groups) <> 1 then
    raise exception 'multi_groups : un seul groupe attendu';
  end if;
  if (select count(*) from public.members) <> b.members then
    raise exception 'multi_groups : membres perdus';
  end if;
  if (select count(*) from public.questions) <> b.published then
    raise exception 'multi_groups : questions publiées perdues';
  end if;
  if (select count(*) from private.fallback_bank) <> b.bank then
    raise exception 'multi_groups : banque de secours incomplète';
  end if;
  if (select count(*) from public.questions where is_fallback and fallback_id is null) <> 0 then
    raise exception 'multi_groups : question de secours publiée sans lien avec la banque';
  end if;
  if (select count(*) from public.votes) <> b.votes then
    raise exception 'multi_groups : votes perdus';
  end if;
  if (select count(*) from public.question_pairs) <> b.pairs then
    raise exception 'multi_groups : binômes perdus';
  end if;
  if (select count(*) from public.member_photos) <> b.photos then
    raise exception 'multi_groups : photos perdues';
  end if;
  if (select count(*) from public.push_subscriptions) <> b.subscriptions then
    raise exception 'multi_groups : abonnements push perdus';
  end if;
  if (select count(*) from private.fallback_plan) <> b.plan then
    raise exception 'multi_groups : réservations perdues';
  end if;
  if (select count(*) from private.group_invitations) <> b.invitations then
    raise exception 'multi_groups : invitation perdue';
  end if;
end
$$;

drop table multi_groups_before;
