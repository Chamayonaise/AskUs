-- Authentification, liste blanche et table members.
begin;
\ir ../fixtures/setup.psql

select plan(26);

-- Hook « Before User Created » ---------------------------------------------------
select is(
  private.before_user_created_hook('{"user": {"email": "  Bob@Test.LOCAL "}}'),
  '{}'::jsonb,
  'hook : un email de la liste blanche est accepté (casse et espaces ignorés)'
);

select is(
  private.before_user_created_hook('{"user": {"email": "inconnu@test.local"}}') -> 'error' ->> 'http_code',
  '403',
  'hook : un email hors liste blanche est refusé (403)'
);

select is(
  private.before_user_created_hook('{"user": {"phone": "+33600000000"}}') -> 'error' ->> 'http_code',
  '403',
  'hook : une inscription sans email est refusée'
);

select ok(
  not has_function_privilege('authenticated', 'private.before_user_created_hook(jsonb)', 'execute')
  and not has_function_privilege('anon', 'private.before_user_created_hook(jsonb)', 'execute'),
  'hook : non exécutable par les rôles d''API'
);

select ok(
  has_function_privilege('supabase_auth_admin', 'private.before_user_created_hook(jsonb)', 'execute'),
  'hook : exécutable par supabase_auth_admin'
);

-- Liaison membres <-> comptes ----------------------------------------------------
select is(
  (select count(*)::int from public.members where user_id is not null),
  5,
  'à la création du compte, les membres correspondants sont liés (alice dans g1 et g2, bob, chloe, victor)'
);

select is(
  (select avatar_url from public.members where id = tests.m('bob')),
  'https://example.com/bob.png',
  'l''avatar Google est repris à la première connexion'
);

select is(
  (select user_id from public.members where id = tests.m('david')),
  null,
  'un membre qui ne s''est jamais connecté n''est lié à aucun compte'
);

select ok(
  not has_schema_privilege('anon', 'private', 'usage'),
  'anon n''a pas accès au schéma private'
);

-- Compte auth non membre (mallory) ------------------------------------------------
select tests.login_as('mallory');

select is(private.current_member_id(), null, 'un compte non membre n''a pas de member_id');

select is_empty('select * from public.members', 'un non-membre ne voit aucun membre');

select is_empty('select * from public.questions', 'un non-membre ne voit aucune question');

select throws_ok(
  'select * from public.get_today_question()',
  '42501', 'not_a_member',
  'un non-membre ne peut pas obtenir la question du jour'
);

-- Visiteur anonyme -----------------------------------------------------------------
select tests.login_anon();

select throws_ok(
  'select * from public.members',
  '42501', null,
  'anon : lecture de members refusée'
);

select throws_ok(
  format('select public.cast_vote(%L, %L)', tests.q('today'), tests.m('bob')),
  '42501', null,
  'anon : cast_vote refusé'
);

-- Membre normal (bob) ---------------------------------------------------------------
select tests.login_as('bob');

select is((select count(*)::int from public.members), 4, 'un membre voit tous les membres');

update public.members set display_name = 'Bobby' where id = tests.m('bob');
update public.members set display_name = 'Piratée' where id = tests.m('alice');

select throws_ok(
  format('update public.members set is_admin = true where id = %L', tests.m('bob')),
  '42501', null,
  'un membre ne peut pas se rendre admin'
);

select throws_ok(
  format('update public.members set user_id = %L where id = %L', tests.m('alice'), tests.m('bob')),
  '42501', null,
  'un membre ne peut pas modifier user_id'
);

select throws_ok(
  $$insert into public.members (email, display_name) values ('pote@test.local', 'Pote')$$,
  '42501', null,
  'un membre non admin ne peut pas ajouter de membre'
);

delete from public.members where id = tests.m('david');

select tests.logout();

select is(
  (select display_name from public.members where id = tests.m('bob')),
  'Bobby',
  'un membre peut modifier son propre nom'
);

select is(
  (select display_name from public.members where id = tests.m('alice')),
  'Alice',
  'un membre ne peut pas modifier le nom d''un autre'
);

select is(
  (select count(*)::int from public.members where group_id = tests.g('g1')),
  4,
  'un membre non admin ne peut pas supprimer de membre'
);

-- Admin (alice) ----------------------------------------------------------------------
select tests.login_as('alice');

-- Tentative de lier le nouveau membre au compte de bob : user_id est recalculé par email.
insert into public.members (email, display_name, user_id)
values ('  Mallory@Test.Local', 'Mallory', (select user_id from tests.people where name = 'bob'));

select tests.logout();

select is(
  (select email from public.members where display_name = 'Mallory'),
  'mallory@test.local',
  'admin : l''email du nouveau membre est normalisé'
);

select is(
  (select user_id from public.members where display_name = 'Mallory'),
  (select user_id from tests.people where name = 'mallory'),
  'admin : un membre ajouté après coup est lié à son compte existant, quel que soit le user_id fourni'
);

-- Compte créé AVANT l'ajout du membre (ex. hook pas encore activé) : à l'ajout, le compte
-- est lié ET l'avatar Google est repris.
insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('b0000000-0000-4000-8000-0000000000e0', 'zoe@test.local', 'authenticated', 'authenticated',
   '{"avatar_url": "https://example.com/zoe.png"}');

select tests.login_as('alice');
insert into public.members (email, display_name) values ('zoe@test.local', 'Zoé');
select tests.logout();

select is(
  (select user_id from public.members where email = 'zoe@test.local'),
  'b0000000-0000-4000-8000-0000000000e0'::uuid,
  'membre ajouté après la création de son compte : compte lié'
);

select is(
  (select avatar_url from public.members where email = 'zoe@test.local'),
  'https://example.com/zoe.png',
  'membre ajouté après la création de son compte : avatar Google repris'
);

select * from finish();
rollback;
