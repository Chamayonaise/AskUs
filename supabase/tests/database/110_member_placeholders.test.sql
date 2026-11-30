-- Membres en attente (sans email) : création par l'admin, revendication par invitation.
begin;
\ir ../fixtures/setup.psql

select plan(18);

-- Création par l'admin -------------------------------------------------------------------
select tests.login_as('alice');
select lives_ok(
  $$insert into public.members (display_name) values ('Jeremy'), ('Romane')$$,
  'l''admin crée des profils avec un nom seulement'
);

select tests.login_as('bob');
select throws_ok(
  $$insert into public.members (display_name) values ('Intrus')$$,
  '42501', null,
  'un membre non admin ne peut pas en créer'
);
select results_eq(
  $$select display_name from public.members where email is null order by display_name$$,
  $$values ('Jeremy'::text), ('Romane'::text)$$,
  'les profils en attente sont visibles par tous les membres (on peut voter pour eux)'
);

-- Un vote reçu avant d'avoir rejoint reste acquis.
select lives_ok(
  format('select public.cast_vote(%L, %L)', tests.q('today'),
         (select id from public.members where display_name = 'Jeremy')),
  'on peut voter pour un profil en attente'
);

select tests.logout();
create temp table placeholder as
  select id, display_name from public.members where email is null;
grant select on placeholder to authenticated;

select throws_ok(
  $$insert into public.members (group_id, email, display_name) values (tests.g('g1'), 'PAS UN EMAIL', 'X')$$,
  '23514', null,
  'un email fourni doit toujours être valide'
);
select throws_ok(
  format('update public.members set user_id = %L where display_name = %L',
         (select user_id from tests.people where name = 'mallory'), 'Romane'),
  '23514', null,
  'un profil sans email ne peut pas être rattaché à un compte'
);

-- Invitations : 4 membres + 2 en attente = 6, la limite.
create temp table invite as select private.open_invitations(tests.g('g1'), 6) as code;
grant select on invite to authenticated;

insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('b0000000-0000-4000-8000-0000000000f1', 'Jeremy.D@gmail.com', 'authenticated', 'authenticated',
   '{"full_name": "Jérémy Dupont", "avatar_url": "https://example.com/jeremy.png"}'),
  ('b0000000-0000-4000-8000-0000000000f2', 'intrus@gmail.com', 'authenticated', 'authenticated', '{}');
insert into tests.people values
  ('jeremy', null, 'b0000000-0000-4000-8000-0000000000f1'),
  ('intrus', null, 'b0000000-0000-4000-8000-0000000000f2');

select tests.login_as('jeremy');
select throws_ok(
  $$select * from public.invite_placeholders('MAUVAISCODE0')$$,
  '22023', 'invalid_invite',
  'sans le bon code, pas de liste'
);
select results_eq(
  format('select display_name from public.invite_placeholders(%L)', (select code from invite)),
  $$values ('Jeremy'::text), ('Romane'::text)$$,
  'avec le bon code : les profils en attente sont proposés'
);

select is(
  (public.join_with_invite((select code from invite), (select id from placeholder where display_name = 'Jeremy'))).id,
  (select id from placeholder where display_name = 'Jeremy'),
  'revendiquer un profil : le compte y est rattaché (même si le groupe est complet)'
);
select is(
  private.current_member_id(),
  (select id from placeholder where display_name = 'Jeremy'),
  'le compte est désormais ce membre'
);

select tests.logout();
select results_eq(
  $$select display_name, email, avatar_url from public.members where id = (select id from placeholder where display_name = 'Jeremy')$$,
  $$values ('Jeremy'::text, 'jeremy.d@gmail.com'::text, 'https://example.com/jeremy.png'::text)$$,
  'nom choisi par l''admin conservé, email normalisé, avatar Google repris'
);
select is(
  (select v.target_a from public.votes v where v.voter_id = tests.m('bob') and v.question_id = tests.q('today')),
  (select id from placeholder where display_name = 'Jeremy'),
  'le vote reçu avant de rejoindre est toujours là'
);

select tests.login_as('intrus');
select results_eq(
  format('select display_name from public.invite_placeholders(%L)', (select code from invite)),
  $$values ('Romane'::text)$$,
  'un profil revendiqué n''est plus proposé'
);
select throws_ok(
  format('select public.join_with_invite(%L, %L)', (select code from invite),
         (select id from placeholder where display_name = 'Jeremy')),
  '23505', 'placeholder_taken',
  'un profil déjà revendiqué ne peut pas l''être une deuxième fois'
);
select throws_ok(
  format('select public.join_with_invite(%L)', (select code from invite)),
  '53400', 'group_full',
  'les profils en attente comptent dans la limite du groupe'
);

select tests.login_anon();
select throws_ok(
  $$select * from public.invite_placeholders('X')$$,
  '42501', null,
  'anon ne peut pas lister les profils en attente'
);

-- Fermeture : les profils en attente restent.
select tests.logout();
select private.close_invitations(tests.g('g1'));
select is(
  (select count(*)::int from public.members where display_name = 'Romane' and email is null),
  1,
  'fermer les invitations ne supprime pas les profils en attente'
);
select tests.login_as('jeremy');
select throws_ok(
  $$select * from public.invite_placeholders('X')$$,
  '42501', 'invite_closed',
  'invitations fermées : plus de liste'
);

select * from finish();
rollback;
