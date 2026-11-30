-- Invitations par lien : hook, join_with_invite, limite de membres, fermeture.
begin;
\ir ../fixtures/setup.psql

select plan(22);

-- Fermées par défaut ------------------------------------------------------------------
select is(
  private.before_user_created_hook('{"user": {"email": "nouveau@gmail.com"}}') -> 'error' ->> 'http_code',
  '403',
  'invitations fermées : le hook refuse un email hors liste'
);

select tests.login_as('mallory');
select throws_ok(
  $$select public.join_with_invite('NIMPORTEQUOI')$$,
  '42501', 'invite_closed',
  'invitations fermées : impossible de rejoindre'
);
select tests.logout();

-- Ouverture ----------------------------------------------------------------------------
create temp table invite as select private.open_invitations(tests.g('g1'), 6) as code;
grant select on invite to authenticated;

select matches(
  (select code from invite),
  '^[0-9A-F]{12}$',
  'open_invitations renvoie un code de 12 caractères hexadécimaux'
);

select is(
  private.before_user_created_hook('{"user": {"email": "nouveau@gmail.com"}}'),
  '{}'::jsonb,
  'invitations ouvertes : le hook laisse créer le compte'
);

-- Un compte créé pendant l'ouverture, sans profil membre, ne voit toujours rien.
insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('b0000000-0000-4000-8000-0000000000e1', 'Nouveau.Pote@gmail.com', 'authenticated', 'authenticated',
   '{"full_name": "Nouveau Pote", "avatar_url": "https://example.com/pote.png"}');
insert into tests.people values ('pote', null, 'b0000000-0000-4000-8000-0000000000e1');

select tests.login_as('pote');

select is_empty('select * from public.questions', 'compte sans profil membre : aucune question visible');

select throws_ok(
  $$select public.join_with_invite('MAUVAISCODE0')$$,
  '22023', 'invalid_invite',
  'mauvais code refusé'
);

select is(
  (public.join_with_invite(lower((select code from invite)) || '  ')).display_name,
  'Nouveau Pote',
  'bon code (casse et espaces ignorés) : profil créé avec le nom Google'
);

select is(
  private.current_member_id() is not null,
  true,
  'après avoir rejoint, le compte est membre'
);

select isnt_empty('select * from public.questions', 'après avoir rejoint, les questions publiées sont visibles');

select is(
  (public.join_with_invite('MAUVAISCODE0')).email,
  'nouveau.pote@gmail.com',
  'rappeler join_with_invite quand on est déjà membre renvoie son profil (idempotent)'
);

select tests.logout();

select is(
  (select avatar_url from public.members where email = 'nouveau.pote@gmail.com'),
  'https://example.com/pote.png',
  'le nouveau membre reprend son avatar Google'
);

select is(
  (select is_admin from public.members where email = 'nouveau.pote@gmail.com'),
  false,
  'un membre arrivé par invitation n''est pas admin'
);

-- Limite de membres du groupe g1 (6 : alice, bob, chloe, david, pote = 5 -> encore 1 place) --
insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('b0000000-0000-4000-8000-0000000000e2', 'sixieme@gmail.com', 'authenticated', 'authenticated', '{}'),
  ('b0000000-0000-4000-8000-0000000000e3', 'septieme@gmail.com', 'authenticated', 'authenticated', '{}');
insert into tests.people values
  ('sixieme', null, 'b0000000-0000-4000-8000-0000000000e2'),
  ('septieme', null, 'b0000000-0000-4000-8000-0000000000e3');

select tests.login_as('sixieme');
select is(
  (public.join_with_invite((select code from invite))).display_name,
  'sixieme',
  'sans nom Google, le nom par défaut est le début de l''email'
);

select tests.login_as('septieme');
select throws_ok(
  format('select public.join_with_invite(%L)', (select code from invite)),
  '53400', 'group_full',
  'limite de membres atteinte : refus'
);

-- Droits -----------------------------------------------------------------------------------
select throws_ok(
  format('select private.open_invitations(%L, 100)', tests.g('g1')),
  '42501', null,
  'un compte connecté ne peut pas ouvrir les invitations'
);

select throws_ok(
  'select * from private.group_invitations',
  '42501', null,
  'un compte connecté ne peut pas lire le code d''invitation'
);

select tests.login_anon();
select throws_ok(
  $$select public.join_with_invite('X')$$,
  '42501', null,
  'anon ne peut pas appeler join_with_invite'
);

-- Fermeture ---------------------------------------------------------------------------------
select tests.logout();

select is(
  private.close_invitations(tests.g('g1')),
  2,
  'close_invitations supprime les comptes restés sans profil (mallory, septieme)'
);

select is(
  (select count(*)::int from auth.users),
  6,
  'les comptes des membres sont conservés'
);

select is(
  private.before_user_created_hook('{"user": {"email": "encore-un@gmail.com"}}') -> 'error' ->> 'http_code',
  '403',
  'après fermeture, le hook est de nouveau strict'
);

select is(
  private.before_user_created_hook('{"user": {"email": "nouveau.pote@gmail.com"}}'),
  '{}'::jsonb,
  'après fermeture, un membre arrivé par invitation peut toujours se reconnecter'
);

insert into auth.users (id, email, aud, role) values
  ('b0000000-0000-4000-8000-0000000000e4', 'tardif@gmail.com', 'authenticated', 'authenticated');
insert into tests.people values ('tardif', null, 'b0000000-0000-4000-8000-0000000000e4');
select tests.login_as('tardif');
select throws_ok(
  format('select public.join_with_invite(%L)', (select code from invite)),
  '42501', 'invite_closed',
  'après fermeture, l''ancien code ne marche plus'
);

select * from finish();
rollback;
