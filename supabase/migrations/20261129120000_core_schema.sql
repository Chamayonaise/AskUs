-- Phase 2 : schéma de base, helpers de sécurité et politiques RLS.
-- Règles métier : ARCHITECTURE.md §1. Schéma : §4. Sécurité : §5.

-- ---------------------------------------------------------------------------
-- Schéma `private` : fonctions internes (helpers RLS, triggers, hook d'auth).
-- Il n'est pas exposé par l'API (config : api.schemas = ["public"]).
-- `authenticated` y a USAGE car les politiques RLS appellent ses fonctions.
-- ---------------------------------------------------------------------------
create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.question_kind as enum ('single', 'pair_free', 'pair_fixed');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- Membres du groupe = liste blanche + candidats possibles.
-- L'email est stocké en minuscules (pas de citext : avec `search_path = ''`
-- dans les fonctions security definer, l'opérateur `=` de citext n'est pas
-- trouvé et la comparaison retombe silencieusement sur `text = text`).
create table public.members (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid unique references auth.users (id) on delete set null,
  email        text not null unique
                 constraint members_email_normalized check (email = lower(btrim(email)) and email like '%_@_%'),
  display_name text not null
                 constraint members_display_name_length check (char_length(btrim(display_name)) between 1 and 40),
  avatar_url   text
                 constraint members_avatar_url_https check (avatar_url is null or avatar_url like 'https://%'),
  is_admin     boolean not null default false,
  created_at   timestamptz not null default now()
);

create table public.questions (
  id             uuid primary key default gen_random_uuid(),
  text           text not null
                   constraint questions_text_length check (char_length(btrim(text)) between 5 and 280),
  kind           public.question_kind not null default 'single',
  -- NULL = question de la banque de secours. `restrict` : l'historique est immuable,
  -- un membre qui a posé des questions ne peut pas être supprimé.
  author_id      uuid references public.members (id) on delete restrict,
  -- NULL = pas (encore) programmée (banque de secours non utilisée).
  scheduled_date date
                   constraint questions_scheduled_date_key unique,
  is_fallback    boolean not null default false,
  created_at     timestamptz not null default now(),
  constraint questions_author_or_fallback check (is_fallback or author_id is not null),
  constraint questions_fallback_not_pair_fixed check (not (is_fallback and kind = 'pair_fixed'))
);

create index questions_author_id_idx on public.questions (author_id);

-- Binômes prédéfinis (kind = 'pair_fixed' uniquement), en forme canonique.
create table public.question_pairs (
  id          uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  member_a    uuid not null references public.members (id),
  member_b    uuid not null references public.members (id),
  constraint question_pairs_canonical check (member_a < member_b),
  constraint question_pairs_unique unique (question_id, member_a, member_b)
);

create index question_pairs_member_a_idx on public.question_pairs (member_a);
create index question_pairs_member_b_idx on public.question_pairs (member_b);

-- Votes : 1 par membre et par question, définitif.
-- La cohérence avec `questions.kind` est vérifiée par un trigger (migration votes).
create table public.votes (
  id          uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  voter_id    uuid not null references public.members (id) on delete cascade,
  target_a    uuid references public.members (id),       -- single / pair_free
  target_b    uuid references public.members (id),       -- pair_free (target_a < target_b)
  pair_id     uuid references public.question_pairs (id), -- pair_fixed
  created_at  timestamptz not null default now(),
  constraint votes_one_per_voter unique (question_id, voter_id),
  constraint votes_shape check (
    (pair_id is null and target_a is not null and (target_b is null or target_a < target_b))
    or (pair_id is not null and target_a is null and target_b is null)
  )
);

create index votes_voter_id_idx on public.votes (voter_id);
create index votes_target_a_idx on public.votes (target_a);
create index votes_target_b_idx on public.votes (target_b);
create index votes_pair_id_idx on public.votes (pair_id);

create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references public.members (id) on delete cascade,
  endpoint   text not null unique
               constraint push_subscriptions_endpoint_https check (endpoint like 'https://%'),
  p256dh     text not null,
  auth       text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create index push_subscriptions_member_id_idx on public.push_subscriptions (member_id);

-- ---------------------------------------------------------------------------
-- Helpers (schéma private)
-- ---------------------------------------------------------------------------

-- Le « jour » de référence de toute l'app (fuseau Europe/Paris).
create function private.today_paris()
returns date
language sql
stable
set search_path = ''
as $$
  select (pg_catalog.now() at time zone 'Europe/Paris')::date
$$;

-- members.id de l'utilisateur connecté, NULL s'il n'est pas membre.
create function private.current_member_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id from public.members m where m.user_id = auth.uid()
$$;

create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select m.is_admin from public.members m where m.user_id = auth.uid()), false)
$$;

-- security definer : lit `votes` sans repasser par sa propre RLS (évite la récursion).
create function private.has_voted(p_question_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.votes v
    where v.question_id = p_question_id
      and v.voter_id = private.current_member_id()
  )
$$;

grant execute on function private.today_paris() to authenticated;
grant execute on function private.current_member_id() to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.has_voted(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS et droits. Rien pour `anon`. Les insertions de questions et de votes
-- passent par les RPC `create_question` et `cast_vote` (security definer).
-- Les helpers sont appelés via `(select ...)` pour n'être évalués qu'une fois.
-- ---------------------------------------------------------------------------

-- members ------------------------------------------------------------------
alter table public.members enable row level security;

create policy members_select on public.members
  for select to authenticated
  using ((select private.current_member_id()) is not null);

create policy members_insert_admin on public.members
  for insert to authenticated
  with check ((select private.is_admin()));

-- Colonnes modifiables limitées par le `grant update (...)` ci-dessous.
create policy members_update_self_or_admin on public.members
  for update to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()))
  with check (user_id = (select auth.uid()) or (select private.is_admin()));

create policy members_delete_admin on public.members
  for delete to authenticated
  using ((select private.is_admin()));

grant select, insert, delete on public.members to authenticated;
grant update (display_name, avatar_url) on public.members to authenticated;

-- questions ----------------------------------------------------------------
alter table public.questions enable row level security;

-- Publiée (date <= aujourd'hui), ou dont je suis l'auteur, ou banque de secours pour l'admin.
create policy questions_select on public.questions
  for select to authenticated
  using (
    (select private.current_member_id()) is not null
    and (
      scheduled_date <= (select private.today_paris())
      or author_id = (select private.current_member_id())
      or (is_fallback and (select private.is_admin()))
    )
  );

-- L'auteur peut corriger le texte ou supprimer sa question tant qu'elle n'est pas publiée.
create policy questions_update_own_future on public.questions
  for update to authenticated
  using (author_id = (select private.current_member_id()) and scheduled_date > (select private.today_paris()))
  with check (author_id = (select private.current_member_id()) and scheduled_date > (select private.today_paris()));

create policy questions_delete_own_future on public.questions
  for delete to authenticated
  using (author_id = (select private.current_member_id()) and scheduled_date > (select private.today_paris()));

grant select, delete on public.questions to authenticated;
grant update (text) on public.questions to authenticated;

-- question_pairs -------------------------------------------------------------
alter table public.question_pairs enable row level security;

-- Visible si la question parente l'est (la sous-requête passe par la RLS de questions).
create policy question_pairs_select on public.question_pairs
  for select to authenticated
  using (exists (select 1 from public.questions q where q.id = question_pairs.question_id));

grant select on public.question_pairs to authenticated;

-- votes --------------------------------------------------------------------
alter table public.votes enable row level security;

-- Je ne vois les votes d'une question qu'après y avoir voté. Ni UPDATE ni DELETE.
create policy votes_select_after_voting on public.votes
  for select to authenticated
  using (private.has_voted(question_id));

grant select on public.votes to authenticated;

-- push_subscriptions ---------------------------------------------------------
alter table public.push_subscriptions enable row level security;

create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated
  using (member_id = (select private.current_member_id()));

create policy push_subscriptions_insert_own on public.push_subscriptions
  for insert to authenticated
  with check (member_id = (select private.current_member_id()));

create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated
  using (member_id = (select private.current_member_id()));

grant select, insert, delete on public.push_subscriptions to authenticated;
