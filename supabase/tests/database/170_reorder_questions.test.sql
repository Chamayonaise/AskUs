-- Réorganiser mes questions programmées (reorder_my_questions).
begin;
\ir ../fixtures/setup.psql

select plan(17);

-- bob a déjà `future` (J+3) ; il programme deux autres questions.
select tests.login_as('bob');
create temporary table ids as
select
  (public.create_question('Qui chantera faux ?', 'single', private.today_paris() + 5)).id as q5,
  (public.create_question('Qui partira le premier ?', 'single', private.today_paris() + 8)).id as q8;

-- 1. Permutation : la préférée (J+8) passe en premier, les dates restent les mêmes.
select lives_ok(
  format('select public.reorder_my_questions(array[%L, %L, %L]::uuid[])',
    (select q8 from ids), tests.q('future'), (select q5 from ids)),
  'bob réorganise ses trois questions'
);
select results_eq(
  'select id, scheduled_date from public.my_upcoming_questions()',
  format('values (%L::uuid, %L::date), (%L, %L), (%L, %L)',
    (select q8 from ids), private.today_paris() + 3,
    tests.q('future'), private.today_paris() + 5,
    (select q5 from ids), private.today_paris() + 8),
  'la i-ème question reçoit la i-ème date'
);

-- 2. Échange direct de deux dates (contrainte d'unicité vérifiée en fin d'instruction).
select lives_ok(
  format('select public.reorder_my_questions(array[%L, %L]::uuid[])',
    tests.q('future'), (select q8 from ids)),
  'échange de deux dates'
);
select results_eq(
  'select id from public.my_upcoming_questions()',
  format('values (%L::uuid), (%L), (%L)', tests.q('future'), (select q8 from ids), (select q5 from ids)),
  'les deux questions ont échangé leurs dates, la troisième n''a pas bougé'
);
select results_eq(
  format('select * from public.taken_dates(%L, %L)', private.today_paris() + 1, private.today_paris() + 30),
  format('values (%L::date), (%L::date), (%L::date)',
    private.today_paris() + 3, private.today_paris() + 5, private.today_paris() + 8),
  'les dates prises ne changent pas'
);

-- 3. Listes invalides.
select throws_ok('select public.reorder_my_questions(array[]::uuid[])', '22023', 'invalid_order', 'liste vide refusée');
select throws_ok('select public.reorder_my_questions(null)', '22023', 'invalid_order', 'liste NULL refusée');
select throws_ok(
  format('select public.reorder_my_questions(array[%L, %L]::uuid[])', tests.q('future'), tests.q('future')),
  '22023', 'invalid_order', 'doublon refusé'
);
select throws_ok(
  format('select public.reorder_my_questions(array[%L, null]::uuid[])', tests.q('future')),
  '22023', 'invalid_order', 'NULL dans la liste refusé'
);

-- 4. Seulement mes questions à venir.
select throws_ok(
  format('select public.reorder_my_questions(array[%L, %L]::uuid[])', tests.q('past2'), tests.q('future')),
  'P0002', 'question_not_found', 'une question déjà publiée (même de bob) ne bouge plus'
);
select throws_ok(
  format('select public.reorder_my_questions(array[%L]::uuid[])', gen_random_uuid()),
  'P0002', 'question_not_found', 'question inexistante'
);

select tests.login_as('chloe');
select lives_ok(
  format('select public.create_question(%L, %L, %L)', 'Qui dormira le plus ?', 'single', private.today_paris() + 2),
  'chloe programme une question à J+2'
);
select throws_ok(
  format('select public.reorder_my_questions(array[%L, %L]::uuid[])',
    (select q.id from public.my_upcoming_questions() q), tests.q('future')),
  'P0002', 'question_not_found', 'chloe ne peut pas déplacer la question de bob'
);

select tests.logout();
select results_eq(
  format('select scheduled_date from public.questions where author_id = %L and scheduled_date > private.today_paris() order by 1', tests.m('bob')),
  format('values (%L::date), (%L::date), (%L::date)',
    private.today_paris() + 3, private.today_paris() + 5, private.today_paris() + 8),
  'une tentative refusée ne déplace rien'
);
select is(
  (select scheduled_date from public.questions where id = tests.q('future')),
  private.today_paris() + 3,
  'la question de bob est toujours à J+3'
);

-- 5. Unicité toujours garantie pour les autres écritures.
select throws_ok(
  format($$insert into public.questions (group_id, text, kind, author_id, scheduled_date)
           values (%L, 'Doublon de date', 'single', %L, %L)$$,
    tests.g('g1'), tests.m('alice'), private.today_paris() + 3),
  '23505', null, 'deux questions le même jour dans un groupe restent impossibles'
);

select tests.login_anon();
select throws_ok(
  format('select public.reorder_my_questions(array[%L]::uuid[])', tests.q('future')),
  '42501', null, 'anon : reorder_my_questions refusé'
);

select * from finish();
rollback;
