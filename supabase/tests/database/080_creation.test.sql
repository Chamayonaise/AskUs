-- Création : jour de référence et « mes questions programmées ».
begin;
\ir ../fixtures/setup.psql

select plan(6);

select tests.login_as('bob');

select is(public.current_day(), private.today_paris(), 'current_day renvoie le jour de Paris');

select lives_ok(
  format('select public.create_question(%L, %L, %L)', 'Qui finira le gâteau ?', 'single', private.today_paris() + 10),
  'bob programme une deuxième question'
);

select results_eq(
  'select scheduled_date from public.my_upcoming_questions()',
  format('values (%L::date), (%L::date)', private.today_paris() + 3, private.today_paris() + 10),
  'mes questions programmées : uniquement les futures, triées par date'
);

select tests.login_as('chloe');

select is_empty(
  'select * from public.my_upcoming_questions()',
  'les questions programmées des autres ne sont jamais renvoyées'
);

select tests.login_anon();
select throws_ok('select public.current_day()', '42501', null, 'anon : current_day refusé');
select throws_ok('select * from public.my_upcoming_questions()', '42501', null, 'anon : my_upcoming_questions refusé');

select * from finish();
rollback;
