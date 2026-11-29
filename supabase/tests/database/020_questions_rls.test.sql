-- Visibilité et modification des questions (RLS).
begin;
\ir ../fixtures/setup.psql

select plan(16);

-- Lecture -----------------------------------------------------------------------------
select tests.login_as('bob');

select set_eq(
  'select id from public.questions',
  format('values (%L::uuid), (%L), (%L), (%L), (%L)',
         tests.q('past2'), tests.q('past1'), tests.q('today'), tests.q('fixed'), tests.q('future')),
  'bob voit les questions publiées + sa question future'
);

select tests.login_as('chloe');

select set_eq(
  'select id from public.questions',
  format('values (%L::uuid), (%L), (%L), (%L)',
         tests.q('past2'), tests.q('past1'), tests.q('today'), tests.q('fixed')),
  'chloe ne voit pas la question future de bob'
);

select is_empty(
  'select * from public.questions where is_fallback and scheduled_date is null',
  'un membre non admin ne voit pas la banque de secours'
);

select is(
  (select count(*)::int from public.question_pairs where question_id = tests.q('fixed')),
  2,
  'les binômes d''une question publiée sont visibles'
);

select is(
  (select author_id from public.questions where id = tests.q('past2')),
  tests.m('bob'),
  'l''auteur d''une question publiée est visible'
);

select tests.login_as('alice');

select is(
  (select count(*)::int from public.questions where is_fallback and scheduled_date is null),
  (select fallback_count from tests.settings),
  'l''admin voit la banque de secours'
);

select is_empty(
  format('select * from public.questions where id = %L', tests.q('future')),
  'même l''admin ne voit pas la question future d''un autre'
);

-- Écriture ------------------------------------------------------------------------------
select tests.login_as('bob');

select throws_ok(
  $$insert into public.questions (text, kind, author_id, scheduled_date)
    values ('Insertion directe ?', 'single', 'a0000000-0000-4000-8000-00000000000b', current_date + 30)$$,
  '42501', null,
  'insertion directe interdite (passer par create_question)'
);

select throws_ok(
  format('update public.questions set scheduled_date = scheduled_date + 1 where id = %L', tests.q('future')),
  '42501', null,
  'la date d''une question ne peut pas être modifiée directement'
);

update public.questions set text = 'Question future corrigée' where id = tests.q('future');
update public.questions set text = 'Réécriture du passé' where id = tests.q('past2');

select tests.login_as('chloe');

update public.questions set text = 'Sabotage' where id = tests.q('today');
delete from public.questions where id = tests.q('past1'); -- sa propre question, déjà publiée
delete from public.questions where id = tests.q('future'); -- question d'un autre

select tests.logout();

select is(
  (select text from public.questions where id = tests.q('future')),
  'Question future corrigée',
  'l''auteur peut corriger le texte de sa question future'
);

select is(
  (select text from public.questions where id = tests.q('past2')),
  'Question passée J-2',
  'l''auteur ne peut pas modifier une question déjà publiée'
);

select is(
  (select text from public.questions where id = tests.q('today')),
  'Question du jour',
  'on ne peut pas modifier la question d''un autre'
);

select isnt_empty(
  format('select 1 from public.questions where id = %L', tests.q('past1')),
  'on ne peut pas supprimer une question déjà publiée, même la sienne'
);

select isnt_empty(
  format('select 1 from public.questions where id = %L', tests.q('future')),
  'on ne peut pas supprimer la question future d''un autre'
);

select tests.login_as('bob');
delete from public.questions where id = tests.q('future');
select tests.logout();

select is_empty(
  format('select 1 from public.questions where id = %L', tests.q('future')),
  'l''auteur peut supprimer sa question tant qu''elle n''est pas publiée'
);

select tests.login_anon();

select throws_ok(
  'select * from public.questions',
  '42501', null,
  'anon : lecture des questions refusée'
);

select * from finish();
rollback;
