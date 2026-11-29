-- Votes : confidentialité (voter pour voir), cohérence avec le type, vote définitif.
begin;
\ir ../fixtures/setup.psql

select plan(29);

-- Alice vote sur la question du jour, Chloé sur J-1.
select tests.login_as('alice');
select lives_ok(
  format('select public.cast_vote(%L, %L)', tests.q('today'), tests.m('bob')),
  'single : un membre peut voter pour un autre'
);

select tests.login_as('chloe');
select lives_ok(
  format('select public.cast_vote(%L, %L, %L)', tests.q('past1'), tests.m('david'), tests.m('alice')),
  'pair_free : un membre peut voter pour un binôme (ordre quelconque)'
);

-- Confidentialité : voter pour voir ----------------------------------------------------
select tests.login_as('bob');

select is_empty(
  format('select * from public.votes where question_id = %L', tests.q('today')),
  'avant d''avoir voté, on ne voit aucun vote de la question'
);

select is(
  private.has_voted(tests.q('today')),
  false,
  'has_voted = false avant le vote'
);

select is(
  (public.cast_vote(tests.q('today'), tests.m('bob'))).voter_id,
  tests.m('bob'),
  'voter pour soi est autorisé, et le votant est toujours l''utilisateur connecté'
);

select is(
  (select count(*)::int from public.votes where question_id = tests.q('today')),
  2,
  'après avoir voté, on voit tous les votes de la question'
);

select is(
  (select target_a from public.votes where question_id = tests.q('today') and voter_id = tests.m('alice')),
  tests.m('bob'),
  'votes nominatifs : on voit qui a voté pour qui'
);

select is_empty(
  format('select * from public.votes where question_id = %L', tests.q('past1')),
  'avoir voté sur une question ne donne pas accès aux votes des autres questions'
);

select is_empty(
  format('select * from public.votes where question_id <> %L', tests.q('today')),
  'aucun vote d''une question non votée ne fuit'
);

-- Vote définitif ---------------------------------------------------------------------------
select throws_ok(
  format('select public.cast_vote(%L, %L)', tests.q('today'), tests.m('chloe')),
  '23505', 'already_voted',
  'on ne peut voter qu''une fois par question'
);

select throws_ok(
  format('update public.votes set target_a = %L where question_id = %L', tests.m('chloe'), tests.q('today')),
  '42501', null,
  'un vote ne peut pas être modifié'
);

select throws_ok(
  format('delete from public.votes where question_id = %L', tests.q('today')),
  '42501', null,
  'un vote ne peut pas être supprimé'
);

select throws_ok(
  format($$insert into public.votes (question_id, voter_id, target_a) values (%L, %L, %L)$$,
         tests.q('past2'), tests.m('bob'), tests.m('chloe')),
  '42501', null,
  'insertion directe interdite (passer par cast_vote)'
);

-- Publication -------------------------------------------------------------------------------
select throws_ok(
  format('select public.cast_vote(%L, %L)', tests.q('future'), tests.m('chloe')),
  'P0002', 'question_not_found',
  'on ne peut pas voter sur une question future, même la sienne'
);

select tests.login_as('chloe');
select throws_ok(
  format('select public.cast_vote(%L, %L)', tests.q('future'), tests.m('bob')),
  'P0002', 'question_not_found',
  'question future d''un autre : même erreur qu''une question inexistante (pas de fuite)'
);

select throws_ok(
  format('select public.cast_vote(%L, %L)', gen_random_uuid(), tests.m('bob')),
  'P0002', 'question_not_found',
  'question inexistante refusée'
);

select tests.login_as('bob');
select lives_ok(
  format('select public.cast_vote(%L, %L)', tests.q('past2'), tests.m('chloe')),
  'on peut rattraper le vote d''un jour passé'
);

-- Cohérence avec le type ---------------------------------------------------------------------
select throws_ok(
  format('select public.cast_vote(%L, %L, %L)', tests.q('past1'), tests.m('alice'), tests.m('alice')),
  '22023', 'invalid_vote',
  'pair_free : deux fois la même personne refusé'
);

select throws_ok(
  format('select public.cast_vote(%L, %L)', tests.q('past1'), tests.m('alice')),
  '22023', 'invalid_vote',
  'pair_free : une seule personne refusé'
);

select throws_ok(
  format('select public.cast_vote(%L, null, null, %L)', tests.q('past1'), tests.pair('alice+bob')),
  '22023', 'invalid_vote',
  'pair_free : binôme prédéfini refusé'
);

select tests.login_as('alice');

select throws_ok(
  format('select public.cast_vote(%L, %L, %L)', tests.q('past2'), tests.m('bob'), tests.m('chloe')),
  '22023', 'invalid_vote',
  'single : deux personnes refusé'
);

select throws_ok(
  format('select public.cast_vote(%L)', tests.q('past2')),
  '22023', 'invalid_vote',
  'single : vote vide refusé'
);

select throws_ok(
  format('select public.cast_vote(%L, %L)', tests.q('past2'), gen_random_uuid()),
  '22023', 'invalid_vote',
  'single : cible qui n''est pas un membre refusée'
);

select throws_ok(
  format('select public.cast_vote(%L, %L)', tests.q('fixed'), tests.m('bob')),
  '22023', 'invalid_vote',
  'pair_fixed : vote pour une personne refusé'
);

select throws_ok(
  format('select public.cast_vote(%L, null, null, %L)', tests.q('fixed'), gen_random_uuid()),
  '22023', 'invalid_vote',
  'pair_fixed : binôme qui n''appartient pas à la question refusé'
);

select lives_ok(
  format('select public.cast_vote(%L, null, null, %L)', tests.q('fixed'), tests.pair('chloe+david')),
  'pair_fixed : vote pour un binôme de la question (dont un membre jamais connecté)'
);

select tests.logout();

select is(
  (select array[target_a, target_b] from public.votes
   where question_id = tests.q('past1') and voter_id = tests.m('chloe')),
  array[least(tests.m('david'), tests.m('alice')), greatest(tests.m('david'), tests.m('alice'))],
  'pair_free : le binôme est stocké en forme canonique (target_a < target_b)'
);

select throws_ok(
  format($$insert into public.votes (question_id, voter_id, target_a, target_b) values (%L, %L, %L, %L)$$,
         tests.q('past2'), tests.m('david'), tests.m('alice'), tests.m('bob')),
  '22023', 'invalid_vote',
  'le trigger de cohérence s''applique même hors RPC'
);

select tests.login_as('mallory');
select throws_ok(
  format('select public.cast_vote(%L, %L)', tests.q('today'), tests.m('bob')),
  '42501', 'not_a_member',
  'un non-membre ne peut pas voter'
);

select * from finish();
rollback;
