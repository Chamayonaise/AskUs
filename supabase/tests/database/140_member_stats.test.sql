-- Statistiques d'un membre : calculées uniquement sur les questions où celui qui regarde a voté.
begin;
\ir ../fixtures/setup.psql

select plan(19);

-- Votes (en postgres, sans RLS) :
--   past2  (single, J-2)     alice→bob, bob→bob, chloe→alice          gagnant : bob (2/3)
--   past1  (pair_free, J-1)  alice→bob+chloe, bob→alice+bob,
--                            chloe→bob+chloe                         gagnant : bob+chloe (2/3)
--   fixed  (pair_fixed, J-3) alice→alice+bob, bob→chloe+david         ex aequo (1/2 chacun)
--   today  (single, J)       chloe→bob                                alice et bob n'ont pas voté
insert into public.votes (group_id, question_id, voter_id, target_a, target_b, pair_id) values
  (tests.g('g1'), tests.q('past2'), tests.m('alice'), tests.m('bob'),   null,            null),
  (tests.g('g1'), tests.q('past2'), tests.m('bob'),   tests.m('bob'),   null,            null),
  (tests.g('g1'), tests.q('past2'), tests.m('chloe'), tests.m('alice'), null,            null),
  (tests.g('g1'), tests.q('past1'), tests.m('alice'), tests.m('bob'),   tests.m('chloe'), null),
  (tests.g('g1'), tests.q('past1'), tests.m('bob'),   tests.m('alice'), tests.m('bob'),   null),
  (tests.g('g1'), tests.q('past1'), tests.m('chloe'), tests.m('bob'),   tests.m('chloe'), null),
  (tests.g('g1'), tests.q('fixed'), tests.m('alice'), null,             null,            tests.pair('alice+bob')),
  (tests.g('g1'), tests.q('fixed'), tests.m('bob'),   null,             null,            tests.pair('chloe+david')),
  (tests.g('g1'), tests.q('today'), tests.m('chloe'), tests.m('bob'),   null,            null);

-- Droits ----------------------------------------------------------------------------
select tests.login_anon();
select throws_ok(
  format('select public.member_stats(%L)', tests.m('bob')),
  '42501', null,
  'anon ne peut pas appeler member_stats'
);

select tests.login_as('mallory');
select throws_ok(
  format('select public.member_stats(%L)', tests.m('bob')),
  '42501', 'not_a_member',
  'un compte non membre est refusé'
);

select tests.login_as('alice');
select throws_ok(
  format('select public.member_stats(%L)', gen_random_uuid()),
  'P0002', 'member_not_found',
  'membre inexistant'
);

-- Bob vu par Alice : past2, past1, fixed (pas today, Alice n'y a pas voté) -----------
create temporary table stats as select public.member_stats(tests.m('bob')) as s;

select is((select s -> 'questions' from stats), '3'::jsonb, 'trois questions prises en compte');
select is(
  (select jsonb_path_query_array(s, '$.wins[*].question_id') from stats),
  jsonb_build_array(tests.q('past1'), tests.q('past2'), tests.q('fixed')),
  'victoires seul, en binôme libre et en binôme ex aequo, de la plus récente à la plus ancienne'
);
select is(
  (select s -> 'wins' -> 0 from stats),
  jsonb_build_object('question_id', tests.q('past1'), 'scheduled_date', private.today_paris() - 1,
                     'text', 'Question passée J-1', 'votes', 2, 'total', 3),
  'une victoire donne la date, le texte et le score'
);
select is(
  (select s -> 'fans' from stats),
  jsonb_build_array(jsonb_build_object('member_id', tests.m('alice'), 'votes', 3),
                    jsonb_build_object('member_id', tests.m('bob'), 'votes', 2),
                    jsonb_build_object('member_id', tests.m('chloe'), 'votes', 1)),
  'fans : votes pour soi compris ; le vote de Chloé sur la question du jour reste caché à Alice'
);
select is(
  (select s -> 'favorite_targets' from stats),
  jsonb_build_array(jsonb_build_object('member_id', tests.m('bob'), 'votes', 2),
                    jsonb_build_object('member_id', tests.m('alice'), 'votes', 1),
                    jsonb_build_object('member_id', tests.m('chloe'), 'votes', 1),
                    jsonb_build_object('member_id', tests.m('david'), 'votes', 1)),
  'cibles : chaque membre d''un binôme compte, votes pour soi compris'
);
select is((select s -> 'votes_cast' from stats), '3'::jsonb, 'votes de Bob');
select is((select s -> 'self_votes' from stats), '2'::jsonb, 'votes pour soi, seul ou en binôme');
select is(
  (select s -> 'consensus' from stats),
  '{"agreed": 2, "counted": 3}'::jsonb,
  'consensus : un choix ex aequo à la 1re place compte comme gagnant'
);

-- David (jamais connecté) vu par Alice ------------------------------------------------
select is(
  public.member_stats(tests.m('david')),
  jsonb_build_object(
    'questions', 3, 'votes_cast', 0, 'self_votes', 0,
    'consensus', jsonb_build_object('agreed', 0, 'counted', 0),
    'wins', jsonb_build_array(jsonb_build_object(
      'question_id', tests.q('fixed'), 'scheduled_date', private.today_paris() - 3,
      'text', 'Question à binômes', 'votes', 1, 'total', 2)),
    'fans', jsonb_build_array(jsonb_build_object('member_id', tests.m('bob'), 'votes', 1)),
    'favorite_targets', '[]'::jsonb
  ),
  'un membre qui n''a jamais voté a des stats vides, sauf les votes reçus'
);

-- Bob vu par Chloé : past2, past1, today (pas fixed) -----------------------------------
select tests.login_as('chloe');
select is(
  public.member_stats(tests.m('bob')) -> 'fans',
  jsonb_build_array(jsonb_build_object('member_id', tests.m('alice'), 'votes', 2),
                    jsonb_build_object('member_id', tests.m('bob'), 'votes', 2),
                    jsonb_build_object('member_id', tests.m('chloe'), 'votes', 2)),
  'Chloé voit son vote du jour mais pas les votes de fixed, où elle n''a pas voté'
);
select is(
  jsonb_path_query_array(public.member_stats(tests.m('bob')), '$.wins[*].question_id'),
  jsonb_build_array(tests.q('today'), tests.q('past1'), tests.q('past2')),
  'les victoires suivent la même règle'
);
select is(
  public.member_stats(tests.m('chloe')) -> 'consensus',
  '{"agreed": 1, "counted": 2}'::jsonb,
  'consensus : une question à un seul vote n''est pas comptée'
);
select is(
  public.member_stats(tests.m('chloe')) -> 'votes_cast',
  '3'::jsonb,
  'mais le vote compte bien dans le total'
);

-- Ses propres stats ------------------------------------------------------------------------
select tests.login_as('bob');
select is(
  public.member_stats(tests.m('bob')) -> 'questions',
  '3'::jsonb,
  'Bob voit ses propres stats sur ses trois questions votées'
);

-- Sans aucun vote, rien n'est visible ----------------------------------------------------
select tests.logout();
delete from public.votes where voter_id = tests.m('alice');
select tests.login_as('alice');
select is(
  public.member_stats(tests.m('bob')),
  jsonb_build_object(
    'questions', 0, 'votes_cast', 0, 'self_votes', 0,
    'consensus', jsonb_build_object('agreed', 0, 'counted', 0),
    'wins', '[]'::jsonb, 'fans', '[]'::jsonb, 'favorite_targets', '[]'::jsonb
  ),
  'qui n''a voté nulle part ne voit aucune statistique'
);

select ok(
  not (select p.prosecdef from pg_proc p where p.oid = 'public.member_stats(uuid)'::regprocedure),
  'member_stats est SECURITY INVOKER : la RLS de votes s''applique'
);

select * from finish();
rollback;
