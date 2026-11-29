-- get_question(date) : question publiée d'un jour donné, pour la page /q/:date.
begin;
\ir ../fixtures/setup.psql

select plan(9);

select tests.login_as('chloe');

select results_eq(
  format('select id, author_name, has_voted, voter_count from public.get_question(%L)', private.today_paris() - 2),
  format($$values (%L::uuid, 'Bob'::text, false, 0)$$, tests.q('past2')),
  'renvoie la question d''un jour passé avec son auteur'
);

select lives_ok(
  format('select public.cast_vote(%L, %L)', tests.q('past2'), tests.m('david')),
  'vote rattrapé sur ce jour passé'
);

select results_eq(
  format('select has_voted, voter_count from public.get_question(%L)', private.today_paris() - 2),
  $$values (true, 1)$$,
  'has_voted et nombre de votants à jour après le vote'
);

select results_eq(
  format('select id from public.get_question(%L)', private.today_paris()),
  format('values (%L::uuid)', tests.q('today')),
  'renvoie aussi la question d''aujourd''hui'
);

select is_empty(
  format('select * from public.get_question(%L)', private.today_paris() + 3),
  'jamais de question future'
);

select tests.login_as('bob');
select is_empty(
  format('select * from public.get_question(%L)', private.today_paris() + 3),
  'jamais de question future, même pour son auteur (il la voit dans « mes questions »)'
);

select is_empty(
  format('select * from public.get_question(%L)', private.today_paris() - 30),
  'jour sans question : aucun résultat, sans erreur'
);

-- Aujourd'hui sans question programmée : get_question n'assigne PAS la banque de secours.
select tests.logout();
delete from public.questions where id = tests.q('today');
select tests.login_as('bob');
select is_empty(
  format('select * from public.get_question(%L)', private.today_paris()),
  'get_question n''assigne jamais de question de secours'
);

select tests.login_as('mallory');
select throws_ok(
  format('select * from public.get_question(%L)', private.today_paris() - 2),
  '42501', 'not_a_member',
  'réservé aux membres'
);

select * from finish();
rollback;
