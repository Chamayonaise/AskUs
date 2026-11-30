-- Plusieurs groupes : isolation totale entre groupes, groupe actif, invitations par groupe,
-- banque de secours commune, une seule notification par appareil, création de groupe.
begin;
\ir ../fixtures/setup.psql

select plan(74);

-- Données de g1 que g2 ne doit jamais voir (posées en postgres, sans RLS).
insert into public.votes (group_id, question_id, voter_id, target_a) values
  (tests.g('g1'), tests.q('past2'), tests.m('bob'), tests.m('chloe')),
  (tests.g('g1'), tests.q('today'), tests.m('bob'), tests.m('chloe'));
insert into public.member_photos (member_id, photo)
values (tests.m('bob'), decode(repeat('ff', 200), 'hex')),
       (tests.m('alice'), decode(repeat('ee', 200), 'hex'));

-- ---------------------------------------------------------------------------
-- 1. Un membre de g2 ne voit rien de g1
-- ---------------------------------------------------------------------------
select tests.login_as('victor');

select set_eq(
  'select id from public.members',
  format('values (%L::uuid), (%L), (%L)', tests.m('alice2'), tests.m('victor'), tests.m('wendy')),
  'g2 : seuls les membres de g2 sont visibles'
);
select set_eq(
  'select id from public.questions',
  format('values (%L::uuid), (%L)', tests.q('g2_past1'), tests.q('g2_today')),
  'g2 : seules les questions publiées de g2 sont visibles'
);
select is_empty(
  format('select 1 from public.votes where group_id = %L', tests.g('g1')),
  'g2 : aucun vote de g1 visible'
);
select is(
  (select count(*)::int from public.votes),
  1,
  'g2 : les votes de g2 restent visibles après avoir voté'
);
select is_empty('select 1 from public.question_pairs', 'g2 : aucun binôme de g1 visible');
select is_empty('select 1 from public.member_photos', 'g2 : aucune photo de g1 visible');
select is_empty('select 1 from public.list_member_photos()', 'g2 : list_member_photos ne renvoie rien de g1');

select results_eq(
  'select id from public.get_today_question()',
  format('values (%L::uuid)', tests.q('g2_today')),
  'g2 : get_today_question renvoie la question du jour de g2'
);
select results_eq(
  'select id from public.get_history()',
  format('values (%L::uuid)', tests.q('g2_past1')),
  'g2 : get_history ne renvoie que l''historique de g2'
);
select is_empty(
  format('select 1 from public.get_question(%L)', private.today_paris() - 2),
  'g2 : get_question ne renvoie pas une question de g1 (J-2)'
);
select results_eq(
  format('select d from public.taken_dates(%L, %L) d', private.today_paris() - 5, private.today_paris() + 5),
  format('values (%L::date), (%L), (%L)', private.today_paris() - 1, private.today_paris(), private.today_paris() + 3),
  'g2 : taken_dates ne donne que les dates de g2'
);
select is_empty('select 1 from public.my_upcoming_questions()', 'g2 : victor n''a aucune question à venir');

select throws_ok(
  format('select public.member_stats(%L)', tests.m('bob')),
  'P0002', 'member_not_found',
  'g2 : member_stats refuse un membre de g1'
);
select throws_ok(
  format('select public.cast_vote(%L, %L)', tests.q('past2'), tests.m('victor')),
  'P0002', 'question_not_found',
  'g2 : impossible de voter sur une question de g1'
);
select throws_ok(
  format('select public.cast_vote(%L, %L)', tests.q('g2_today'), tests.m('bob')),
  '22023', 'invalid_vote',
  'g2 : impossible de voter pour un membre de g1'
);
select throws_ok(
  format($$select public.create_question('Quel duo de g1 ?', 'pair_fixed', %L, %L::jsonb)$$,
         private.today_paris() + 6,
         json_build_array(json_build_object('member_a', tests.m('bob'), 'member_b', tests.m('victor')),
                          json_build_object('member_a', tests.m('victor'), 'member_b', tests.m('wendy')))),
  '22023', 'invalid_pairs',
  'g2 : impossible de former un binôme avec un membre de g1'
);

-- Mêmes dates indépendantes d'un groupe à l'autre.
select lives_ok(
  format($$select public.create_question('Qui fera la vaisselle ?', 'single', %L)$$, private.today_paris() + 5),
  'g2 : victor programme une question à J+5'
);
select tests.login_as('bob');
select lives_ok(
  format($$select public.create_question('Qui rangera le salon ?', 'single', %L)$$, private.today_paris() + 5),
  'g1 : bob programme lui aussi J+5 (dates indépendantes entre groupes)'
);
select is_empty(
  'select 1 from public.questions where text = ''Qui fera la vaisselle ?''',
  'g1 : la question future de g2 reste invisible'
);

-- Écritures directes vers l'autre groupe.
update public.members set display_name = 'Pirate' where id = tests.m('victor');
select tests.logout();
select is(
  (select display_name from public.members where id = tests.m('victor')),
  'Victor',
  'g1 : un membre ne peut pas renommer un membre de g2'
);

select tests.login_as('alice');
select throws_ok(
  format($$insert into public.members (group_id, display_name) values (%L, 'Intrus')$$, tests.g('g2')),
  '42501', null,
  'admin de g1 (groupe actif) : impossible d''ajouter un membre dans un autre groupe'
);
select lives_ok(
  $$insert into public.members (display_name) values ('Nouveau g1')$$,
  'admin : un membre ajouté sans groupe va dans le groupe actif'
);
select tests.logout();
select is(
  (select group_id from public.members where display_name = 'Nouveau g1'),
  tests.g('g1'),
  'le nouveau membre est bien dans g1'
);

select is_empty(
  format('select 1 from private.question_summaries(array[%L]::uuid[], %L)', tests.q('today'), tests.m('victor')),
  'garde-fou : question_summaries ne résume jamais une question d''un autre groupe que le membre'
);

-- ---------------------------------------------------------------------------
-- 2. Clés étrangères composites : aucun mélange possible, même sans passer par les RPC
-- ---------------------------------------------------------------------------
select throws_ok(
  format('insert into public.votes (group_id, question_id, voter_id, target_a) values (%L, %L, %L, %L)',
         tests.g('g2'), tests.q('past2'), tests.m('victor'), tests.m('wendy')),
  '23503', null,
  'FK : un vote de g2 sur une question de g1 est impossible'
);
select throws_ok(
  format('insert into public.votes (group_id, question_id, voter_id, target_a) values (%L, %L, %L, %L)',
         tests.g('g2'), tests.q('g2_today'), tests.m('wendy'), tests.m('bob')),
  '23503', null,
  'FK : un vote pour un membre d''un autre groupe est impossible'
);
select throws_ok(
  format('insert into public.votes (group_id, question_id, voter_id, target_a) values (%L, %L, %L, %L)',
         tests.g('g1'), tests.q('today'), tests.m('victor'), tests.m('bob')),
  '23503', null,
  'FK : un votant d''un autre groupe est impossible'
);
select throws_ok(
  format('insert into public.question_pairs (group_id, question_id, member_a, member_b) values (%L, %L, %L, %L)',
         tests.g('g1'), tests.q('fixed'), tests.m('alice'), tests.m('victor')),
  '23503', null,
  'FK : un binôme avec un membre d''un autre groupe est impossible'
);
select throws_ok(
  format($$insert into public.questions (group_id, text, kind, author_id, scheduled_date)
           values (%L, 'Question croisée ?', 'single', %L, %L)$$,
         tests.g('g2'), tests.m('bob'), private.today_paris() + 9),
  '23503', null,
  'FK : un auteur d''un autre groupe est impossible'
);

-- ---------------------------------------------------------------------------
-- 3. Groupe actif
-- ---------------------------------------------------------------------------
select tests.login_as('victor');
select results_eq(
  'select id, is_active from public.my_groups()',
  format('values (%L::uuid, true)', tests.g('g2')),
  'my_groups : victor ne voit que son groupe'
);
select throws_ok(
  format('select public.switch_group(%L)', tests.g('g1')),
  'P0002', 'group_not_found',
  'switch_group : refusé vers un groupe dont on n''est pas membre'
);
select throws_ok(
  format('select public.switch_group(%L)', gen_random_uuid()),
  'P0002', 'group_not_found',
  'switch_group : même erreur pour un groupe inexistant'
);

-- Groupe actif enregistré mais dont on n'est pas membre : ignoré.
select tests.set_active_group((select user_id from tests.people where name = 'victor'), tests.g('g1'));
select is(private.current_group_id(), tests.g('g2'), 'un groupe actif dont on n''est pas membre est ignoré');

select tests.login_as('mallory');
select is(private.current_group_id(), null, 'un compte sans profil n''a pas de groupe');
select is_empty('select 1 from public.my_groups()', 'my_groups : vide pour un non-membre');

-- Alice : sans choix enregistré, son groupe le plus ancien.
select tests.logout();
delete from private.active_group where user_id = (select user_id from tests.people where name = 'alice');
select set_config('request.jwt.claims',
                  json_build_object('sub', (select user_id from tests.people where name = 'alice'),
                                    'role', 'authenticated')::text, true);
set local role authenticated;

select is(private.current_group_id(), tests.g('g1'), 'sans choix, le groupe actif est le plus ancien');
select results_eq(
  'select id, is_active from public.my_groups()',
  format('values (%L::uuid, true), (%L, false)', tests.g('g1'), tests.g('g2')),
  'my_groups : alice voit ses deux groupes, g1 actif'
);

select lives_ok(format('select public.switch_group(%L)', tests.g('g2')), 'alice passe dans g2');
select is(private.current_member_id(), tests.m('alice2'), 'dans g2, alice est son profil de g2');
select set_eq(
  'select id from public.members',
  format('values (%L::uuid), (%L), (%L)', tests.m('alice2'), tests.m('victor'), tests.m('wendy')),
  'dans g2, alice ne voit que les membres de g2'
);
select is_empty(
  format('select 1 from public.questions where id = %L', tests.q('today')),
  'dans g2, alice ne voit plus les questions de g1'
);
select results_eq(
  'select id from public.my_upcoming_questions()',
  format('values (%L::uuid)', tests.q('g2_future')),
  'dans g2, alice retrouve ses questions programmées de g2'
);
select is(
  (select member_count from public.admin_overview()),
  3,
  'dans g2, le tableau de bord de l''admin compte les membres de g2'
);
select results_eq(
  'select count(*)::int, count(*) filter (where author_name = ''Alice'')::int from public.admin_calendar(5) where not planned',
  'values (3, 1)',
  'dans g2, le calendrier de l''admin ne montre que les questions de g2'
);
select throws_ok(
  format('select public.set_member_photo(%L, %L)', tests.m('bob'), encode(decode('ffd8ff' || repeat('00', 200), 'hex'), 'base64')),
  'P0002', 'member_not_found',
  'dans g2, l''admin ne peut pas changer la photo d''un membre de g1'
);
select throws_ok(
  format('select public.admin_update_question(%L, %L)', tests.q('future'), 'Texte de g1 modifié'),
  'P0002', 'question_not_found',
  'dans g2, l''admin ne peut pas corriger une question de g1'
);

-- ---------------------------------------------------------------------------
-- 4. Invitations par groupe
-- ---------------------------------------------------------------------------
-- Alice (active dans g2) ouvre les invitations de g2 ; g1 a aussi les siennes.
insert into public.members (display_name) values ('Yasmine');
create temp table invite_g2 as select public.admin_open_invitations(10) as code;
select tests.logout();
create temp table invite_g1 as select private.open_invitations(tests.g('g1'), null) as code;
insert into public.members (group_id, display_name) values (tests.g('g1'), 'Jeremy');
grant select on invite_g1, invite_g2 to authenticated;

select isnt((select code from invite_g1), (select code from invite_g2), 'chaque groupe a son propre code');

insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('b0000000-0000-4000-8000-0000000000a1', 'nouvelle@gmail.com', 'authenticated', 'authenticated', '{"full_name": "Nouvelle"}');
insert into tests.people (name, user_id) values ('nouvelle', 'b0000000-0000-4000-8000-0000000000a1');

select tests.login_as('nouvelle');
select results_eq(
  format('select display_name from public.invite_placeholders(%L)', (select code from invite_g2)),
  $$values ('Yasmine'::text)$$,
  'invite_placeholders : seulement les profils en attente du groupe du code'
);
select is(
  (public.join_with_invite((select code from invite_g2))).group_id,
  tests.g('g2'),
  'le code de g2 fait rejoindre g2'
);
select is(private.current_group_id(), tests.g('g2'), 'après avoir rejoint, g2 est le groupe actif');
select is(
  (public.join_with_invite((select code from invite_g2))).id,
  (select id from public.members where email = 'nouvelle@gmail.com'),
  'rappeler le code de son groupe renvoie son profil (idempotent)'
);

-- Bob (g1) rejoint aussi g2 avec le code de g2.
select tests.login_as('bob');
select is(
  (public.join_with_invite((select code from invite_g2))).group_id,
  tests.g('g2'),
  'un membre de g1 peut rejoindre g2 avec le code de g2'
);
select results_eq(
  'select count(*)::int, count(*) filter (where is_active)::int from public.my_groups()',
  'values (2, 1)',
  'bob a maintenant deux groupes, g2 actif'
);

-- Un profil en attente ne se revendique qu'avec le code de SON groupe.
select tests.logout();
create temp table jeremy_ph as select id from public.members where display_name = 'Jeremy';
grant select on jeremy_ph to authenticated;
insert into auth.users (id, email, aud, role) values
  ('b0000000-0000-4000-8000-0000000000a2', 'jeremy@gmail.com', 'authenticated', 'authenticated');
insert into tests.people (name, user_id) values ('jeremy', 'b0000000-0000-4000-8000-0000000000a2');
select tests.login_as('jeremy');
select throws_ok(
  format('select public.join_with_invite(%L, %L)', (select code from invite_g2), (select id from jeremy_ph)),
  '23505', 'placeholder_taken',
  'impossible de revendiquer un profil en attente de g1 avec le code de g2'
);

-- Fermer g2 pendant que g1 accueille encore : aucun compte supprimé.
select tests.logout();
select is(private.close_invitations(tests.g('g2')), 0, 'fermer g2 quand g1 est ouvert ne supprime aucun compte');
select ok(
  exists (select 1 from auth.users where email = 'jeremy@gmail.com'),
  'le compte en cours d''arrivée dans g1 est conservé'
);
select is(private.close_invitations(tests.g('g1')), 2, 'fermer le dernier groupe supprime les comptes sans profil (mallory, jeremy)');

-- ---------------------------------------------------------------------------
-- 5. Banque commune, tirage par groupe, une seule notification par appareil
-- ---------------------------------------------------------------------------
delete from public.questions where scheduled_date = private.today_paris();
delete from private.fallback_bank where id <> (select id from private.fallback_bank order by id limit 1);

select private.hourly_tick((private.today_paris() + time '01:00') at time zone 'Europe/Paris');
select results_eq(
  format('select count(*)::int, count(distinct id)::int, count(distinct fallback_id)::int, count(distinct text)::int
            from public.questions where scheduled_date = %L', private.today_paris()),
  'values (2, 2, 1, 1)',
  'les deux groupes peuvent tirer la même question de la banque, chacun sa copie'
);
select is(
  (select count(*)::int from private.fallback_remaining(tests.g('g1')))
    + (select count(*)::int from private.fallback_remaining(tests.g('g2'))),
  0,
  'banque épuisée pour les deux groupes après leur tirage'
);

-- Abonnements : un appareil d'alice (profil g1), un de victor (g2), un de bob.
insert into public.push_subscriptions (member_id, endpoint, p256dh, auth) values
  (tests.m('alice'),  'https://push.example/alice',  'k', 'a'),
  (tests.m('victor'), 'https://push.example/victor', 'k', 'a'),
  (tests.m('bob'),    'https://push.example/bob',    'k', 'a');
delete from private.push_log;

select results_eq(
  format($$select sub_endpoint from private.claim_daily_push(%L) where tag = 'daily' order by 1$$,
         (private.today_paris() + time '09:00') at time zone 'Europe/Paris'),
  $$values ('https://push.example/alice'::text), ('https://push.example/bob'), ('https://push.example/victor')$$,
  'une seule notification par appareil, quel que soit le nombre de groupes'
);

-- Les abonnements restent « à moi » quel que soit le groupe actif.
select tests.login_as('alice2');
select results_eq(
  'select endpoint from public.push_subscriptions',
  $$values ('https://push.example/alice'::text)$$,
  'dans g2, alice voit toujours l''abonnement de son appareil'
);

-- Banque : une question déjà tirée par le groupe actif ne se supprime plus depuis l'app ;
-- supprimée de la banque, les copies déjà publiées gardent leur texte.
select tests.logout();
create temp table drawn as select id from private.fallback_bank;
grant select on drawn to authenticated;
insert into private.fallback_bank (text) values ('Qui gagnerait à cache-cache ?');

select tests.login_as('alice2');
select throws_ok(
  format('select public.admin_delete_fallback(%L)', (select id from drawn)),
  'P0002', 'fallback_not_found',
  'une question déjà tirée par le groupe actif ne se supprime pas'
);
select results_eq(
  'select text from public.admin_fallback_bank()',
  $$values ('Qui gagnerait à cache-cache ?'::text)$$,
  'la banque montrée à l''admin = les questions pas encore tirées par son groupe'
);

select tests.logout();
delete from private.fallback_bank where id = (select id from drawn);
select results_eq(
  format('select count(*)::int, count(fallback_id)::int from public.questions where scheduled_date = %L', private.today_paris()),
  'values (2, 0)',
  'supprimée de la banque, les questions déjà publiées restent (texte copié)'
);

-- ---------------------------------------------------------------------------
-- 6. Création et renommage de groupe
-- ---------------------------------------------------------------------------
select tests.login_as('victor');
select throws_ok($$select public.admin_create_group('Mon groupe')$$, '42501', 'not_admin', 'un non-admin ne crée pas de groupe');
select throws_ok($$select public.admin_rename_group('Renommé')$$, '42501', 'not_admin', 'un non-admin ne renomme pas le groupe');

select tests.login_as('alice');
select throws_ok($$select public.admin_create_group('   ')$$, '22023', 'invalid_group_name', 'nom de groupe vide refusé');

create temp table g3 as select public.admin_create_group('  Les voisins  ') as id;
select results_eq(
  'select name, is_active from public.my_groups() where id = (select id from g3)',
  $$values ('Les voisins'::text, true)$$,
  'le nouveau groupe est créé et devient le groupe actif'
);
select results_eq(
  'select display_name, is_admin, user_id is not null from public.members',
  $$values ('Alice'::text, true, true)$$,
  'dans le nouveau groupe, alice est seule, admin, et liée à son compte'
);
select is(
  (select count(*)::int from public.list_member_photos()),
  1,
  'sa photo est reprise dans le nouveau groupe'
);
select lives_ok($$select public.admin_rename_group('Les voisins du 3e')$$, 'l''admin renomme le groupe actif');
select is(
  (select name from public.my_groups() where is_active),
  'Les voisins du 3e',
  'nouveau nom visible'
);

-- ---------------------------------------------------------------------------
-- 7. Réorganiser ses questions : uniquement celles du groupe actif
-- ---------------------------------------------------------------------------
select tests.login_as('alice');
create temp table alice_g1 as
select (public.create_question('Qui gardera le chat ?', 'single', private.today_paris() + 7)).id as id;

select tests.login_as('alice2');
select throws_ok(
  format('select public.reorder_my_questions(array[%L, %L]::uuid[])', (select id from alice_g1), tests.q('g2_future')),
  'P0002', 'question_not_found',
  'dans g2, alice ne peut pas mêler à l''ordre sa question de g1'
);
select tests.logout();
select results_eq(
  format('select id, scheduled_date from public.questions where id in (%L, %L) order by scheduled_date',
         (select id from alice_g1), tests.q('g2_future')),
  format('values (%L::uuid, %L::date), (%L, %L)',
         tests.q('g2_future'), private.today_paris() + 3, (select id from alice_g1), private.today_paris() + 7),
  'aucune date n''a changé, ni dans g1 ni dans g2'
);

select * from finish();
rollback;
