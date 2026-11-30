-- RPC : create_question, taken_dates, get_today_question (banque de secours), get_history.
begin;
\ir ../fixtures/setup.psql

select plan(33);

-- create_question ------------------------------------------------------------------------
select tests.login_as('chloe');

select is(
  (public.create_question('  Qui ronfle le plus fort ?  ', 'single', private.today_paris() + 5)).author_id,
  tests.m('chloe'),
  'create_question : l''auteur est l''utilisateur connecté'
);

select is(
  (select text from public.questions where scheduled_date = private.today_paris() + 5),
  'Qui ronfle le plus fort ?',
  'create_question : le texte est nettoyé des espaces'
);

select throws_ok(
  format('select public.create_question(%L, %L, %L)', 'Pour aujourd''hui ?', 'single', private.today_paris()),
  '22023', 'invalid_date',
  'create_question : aujourd''hui refusé'
);

select throws_ok(
  format('select public.create_question(%L, %L, %L)', 'Pour hier ?', 'single', private.today_paris() - 1),
  '22023', 'invalid_date',
  'create_question : date passée refusée'
);

select throws_ok(
  $$select public.create_question('Sans date ?', 'single', null)$$,
  '22023', 'invalid_date',
  'create_question : date manquante refusée'
);

select throws_ok(
  format('select public.create_question(%L, %L, %L)', 'Même jour que Bob ?', 'single', private.today_paris() + 3),
  '23505', 'date_taken',
  'create_question : date déjà prise (par la question cachée d''un autre) refusée'
);

select throws_ok(
  format('select public.create_question(%L, %L, %L)', 'Hein', 'single', private.today_paris() + 6),
  '22023', 'invalid_text',
  'create_question : texte trop court refusé'
);

select throws_ok(
  format('select public.create_question(%L, %L, %L)', repeat('a', 281), 'single', private.today_paris() + 6),
  '22023', 'invalid_text',
  'create_question : texte trop long refusé'
);

select throws_ok(
  format('select public.create_question(%L, %L, %L, %L)', 'Simple avec binômes ?', 'single', private.today_paris() + 6,
         jsonb_build_array(jsonb_build_object('member_a', tests.m('alice'), 'member_b', tests.m('bob')))),
  '22023', 'invalid_pairs',
  'create_question : binômes interdits hors pair_fixed'
);

select throws_ok(
  format('select public.create_question(%L, %L, %L, %L)', 'Un seul binôme ?', 'pair_fixed', private.today_paris() + 6,
         jsonb_build_array(jsonb_build_object('member_a', tests.m('alice'), 'member_b', tests.m('bob')))),
  '22023', 'invalid_pairs',
  'pair_fixed : au moins 2 binômes'
);

select throws_ok(
  format('select public.create_question(%L, %L, %L, %L)', 'Binôme solo ?', 'pair_fixed', private.today_paris() + 6,
         jsonb_build_array(
           jsonb_build_object('member_a', tests.m('alice'), 'member_b', tests.m('alice')),
           jsonb_build_object('member_a', tests.m('bob'), 'member_b', tests.m('chloe')))),
  '22023', 'invalid_pairs',
  'pair_fixed : un binôme avec deux fois la même personne refusé'
);

select throws_ok(
  format('select public.create_question(%L, %L, %L, %L)', 'Binômes en double ?', 'pair_fixed', private.today_paris() + 6,
         jsonb_build_array(
           jsonb_build_object('member_a', tests.m('alice'), 'member_b', tests.m('bob')),
           jsonb_build_object('member_a', tests.m('bob'), 'member_b', tests.m('alice')))),
  '22023', 'invalid_pairs',
  'pair_fixed : le même binôme deux fois (dans un ordre différent) refusé'
);

select throws_ok(
  format('select public.create_question(%L, %L, %L, %L)', 'Binômes invalides ?', 'pair_fixed', private.today_paris() + 6,
         '[{"member_a": "pas-un-uuid", "member_b": "x"}, {"member_a": "y", "member_b": "z"}]'),
  '22023', 'invalid_pairs',
  'pair_fixed : identifiants invalides refusés'
);

select throws_ok(
  format('select public.create_question(%L, %L, %L, %L)', 'Binôme fantôme ?', 'pair_fixed', private.today_paris() + 6,
         jsonb_build_array(
           jsonb_build_object('member_a', tests.m('alice'), 'member_b', gen_random_uuid()),
           jsonb_build_object('member_a', tests.m('bob'), 'member_b', tests.m('chloe')))),
  '22023', 'invalid_pairs',
  'pair_fixed : membre inexistant refusé'
);

select is_empty(
  format('select 1 from public.questions where scheduled_date = %L', private.today_paris() + 6),
  'une création refusée ne laisse aucune question à moitié créée'
);

select lives_ok(
  format('select public.create_question(%L, %L, %L, %L)', 'Quel duo gagnerait Koh-Lanta ?', 'pair_fixed', private.today_paris() + 7,
         jsonb_build_array(
           jsonb_build_object('member_a', greatest(tests.m('alice'), tests.m('bob')), 'member_b', least(tests.m('alice'), tests.m('bob'))),
           jsonb_build_object('member_a', tests.m('chloe'), 'member_b', tests.m('david')))),
  'pair_fixed : création avec 2 binômes'
);

select is(
  (select count(*)::int from public.question_pairs p
   join public.questions q on q.id = p.question_id
   where q.scheduled_date = private.today_paris() + 7 and p.member_a < p.member_b),
  2,
  'pair_fixed : les binômes sont stockés en forme canonique'
);

select tests.login_as('bob');

select is_empty(
  format($$select 1 from public.question_pairs p join public.questions q on q.id = p.question_id
           where q.scheduled_date = %L$$, private.today_paris() + 7),
  'les binômes d''une question future sont invisibles pour les autres'
);

-- taken_dates ---------------------------------------------------------------------------------
select set_eq(
  format('select * from public.taken_dates(%L, %L)', private.today_paris(), private.today_paris() + 10),
  format('values (%L::date), (%L), (%L), (%L)',
         private.today_paris(), private.today_paris() + 3, private.today_paris() + 5, private.today_paris() + 7),
  'taken_dates : renvoie toutes les dates prises, y compris celles des questions cachées'
);

select throws_ok(
  format('select * from public.taken_dates(%L, %L)', private.today_paris(), private.today_paris() + 400),
  '22023', 'invalid_range',
  'taken_dates : plage de plus d''un an refusée'
);

-- get_history -----------------------------------------------------------------------------------
select results_eq(
  'select id from public.get_history()',
  format('values (%L::uuid), (%L), (%L)', tests.q('past1'), tests.q('past2'), tests.q('fixed')),
  'get_history : jours passés uniquement, du plus récent au plus ancien'
);

select results_eq(
  format('select id from public.get_history(10, %L)', private.today_paris() - 1),
  format('values (%L::uuid), (%L)', tests.q('past2'), tests.q('fixed')),
  'get_history : pagination par curseur (p_before)'
);

select results_eq(
  'select id from public.get_history(1)',
  format('values (%L::uuid)', tests.q('past1')),
  'get_history : p_limit respecté'
);

select lives_ok(
  format('select public.cast_vote(%L, %L)', tests.q('past2'), tests.m('alice')),
  'bob vote sur J-2'
);

select results_eq(
  format('select has_voted, voter_count, author_name from public.get_history() where id = %L', tests.q('past2')),
  $$values (true, 1, 'Bob'::text)$$,
  'get_history : has_voted, nombre de votants et auteur'
);

select tests.login_as('chloe');

select results_eq(
  format('select has_voted, voter_count from public.get_history() where id = %L', tests.q('past2')),
  $$values (false, 1)$$,
  'get_history : has_voted est propre à chaque membre'
);

-- get_today_question et banque de secours ---------------------------------------------------------
select results_eq(
  'select id, author_name, is_fallback, has_voted, voter_count from public.get_today_question()',
  format($$values (%L::uuid, 'Alice'::text, false, false, 0)$$, tests.q('today')),
  'get_today_question : renvoie la question programmée du jour avec son auteur'
);

-- Personne n'a programmé de question aujourd'hui :
select tests.logout();
delete from public.questions where id = tests.q('today');
select tests.login_as('chloe');

create temp table first_call as select * from public.get_today_question();

select results_eq(
  'select is_fallback, scheduled_date, author_id from first_call',
  format($$values (true, %L::date, null::uuid)$$, private.today_paris()),
  'sans question programmée, une question de la banque de secours est assignée au jour'
);

select results_eq(
  'select id from public.get_today_question()',
  'select id from first_call',
  'get_today_question est idempotente (même question au 2e appel)'
);

select tests.logout();

select is(
  (select count(*)::int from private.fallback_remaining(tests.g('g1'))),
  (select fallback_count - 1 from tests.settings),
  'une seule question de la banque a été consommée par le groupe'
);

select is(
  (select count(*)::int from private.fallback_remaining(tests.g('g2'))),
  (select fallback_count from tests.settings),
  'banque commune : le tirage d''un groupe ne la consomme pas pour l''autre'
);

-- Banque vide et aucune question programmée :
delete from public.questions where group_id = tests.g('g1') and scheduled_date = private.today_paris();
delete from private.fallback_bank;
select tests.login_as('chloe');

select is_empty(
  'select * from public.get_today_question()',
  'banque vide : pas de question du jour, sans erreur'
);

select tests.login_as('mallory');

select throws_ok(
  format('select * from public.taken_dates(%L, %L)', private.today_paris(), private.today_paris() + 10),
  '42501', 'not_a_member',
  'taken_dates : réservé aux membres'
);

select * from finish();
rollback;
