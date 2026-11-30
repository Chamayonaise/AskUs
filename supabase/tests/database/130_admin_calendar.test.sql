-- Calendrier de l'admin : questions à venir (membres et banque de secours prévue).
begin;
\ir ../fixtures/setup.psql

select plan(20);

create function tests.cal(p_offset integer) returns uuid
language sql as $$
  select c.question_id from public.admin_calendar(10) c where c.day = private.today_paris() + p_offset
$$;
grant execute on function tests.cal(integer) to authenticated;

select tests.login_as('bob');
select throws_ok('select * from public.admin_calendar()', '42501', 'not_admin', 'réservé à l''admin');

select tests.login_as('alice');
select throws_ok('select * from public.admin_calendar(0)', '22023', 'invalid_range', 'horizon invalide');

create temp table cal as select * from public.admin_calendar(10);
grant select on cal to authenticated;

select is((select count(*)::int from cal), 11, 'une ligne par jour, d''aujourd''hui à J+10');
select results_eq(
  format('select text, is_fallback, planned, author_name from cal where day = %L', private.today_paris()),
  $$values ('Question du jour'::text, false, false, 'Alice'::text)$$,
  'aujourd''hui : la question publiée'
);
select results_eq(
  format('select text, author_name, planned from cal where day = %L', private.today_paris() + 3),
  $$values ('Question future'::text, 'Bob'::text, false)$$,
  'l''admin voit la question future d''un autre membre'
);
select ok(
  (select bool_and(is_fallback and planned and question_id is not null) from cal
    where day not in (private.today_paris(), private.today_paris() + 3)),
  'les jours libres ont une question de secours prévue'
);
select is(
  (select count(distinct question_id)::int from cal where planned),
  (select count(*)::int from cal where planned),
  'jamais deux fois la même question prévue'
);
select is(tests.cal(1), (select question_id from cal where day = private.today_paris() + 1),
  'le planning est stable d''un affichage à l''autre');

select tests.login_as('chloe');
select is_empty(
  format('select 1 from public.questions where id = %1$L or fallback_id = %1$L', (select question_id from cal where day = private.today_paris() + 1)),
  'un membre ne voit pas les questions prévues'
);

-- Changer la question prévue ----------------------------------------------------------------
select tests.login_as('alice');
select isnt(
  public.admin_reroll_fallback(private.today_paris() + 1),
  (select question_id from cal where day = private.today_paris() + 1),
  'tirer une autre question pour un jour'
);
select tests.logout();
select is(
  (select count(*)::int from private.fallback_plan) - (select count(distinct fallback_id)::int from private.fallback_plan),
  0,
  'toujours sans doublon après un nouveau tirage'
);
select tests.login_as('alice');
select throws_ok(
  format('select public.admin_reroll_fallback(%L)', private.today_paris() + 3),
  '22023', 'invalid_date', 'pas de tirage sur un jour pris par un membre'
);
select throws_ok(
  format('select public.admin_reroll_fallback(%L)', private.today_paris() - 1),
  '22023', 'invalid_date', 'ni sur un jour passé'
);

-- Corriger les textes ---------------------------------------------------------------------
select lives_ok(
  format('select public.admin_update_question(%L, %L)', tests.q('future'), 'Qui sera le plus en retard ?'),
  'l''admin corrige une question future d''un membre'
);
select throws_ok(
  format('select public.admin_update_question(%L, %L)', tests.q('today'), 'Texte modifié ici'),
  'P0002', 'question_not_found', 'pas la question déjà publiée'
);
select lives_ok(
  format('select public.admin_update_fallback(%L, %L)', tests.cal(2), 'Qui ronflera le plus fort ?'),
  'une question de secours prévue se corrige comme le reste de la banque'
);

-- Un membre programme un jour prévu : sa question l'emporte, la réservation saute.
create temp table planned2 as select tests.cal(2) as id;
grant select on planned2 to authenticated;
select tests.login_as('chloe');
select public.create_question('Qui finira le dernier ?', 'single', private.today_paris() + 2);
select tests.login_as('alice');
select results_eq(
  format('select author_name, planned from public.admin_calendar(10) where day = %L', private.today_paris() + 2),
  $$values ('Chloé'::text, false)$$,
  'la question du membre remplace la question prévue'
);
select tests.logout();
select is_empty(
  'select 1 from private.fallback_plan where fallback_id = (select id from planned2)',
  'la question de secours retourne dans la banque'
);

-- Le jour J, c'est bien la question prévue qui est publiée.
delete from public.questions where id = tests.q('today');
select tests.login_as('alice');
create temp table planned0 as select tests.cal(0) as id;
select tests.logout();
create temp table published0 as select private.assign_daily_question(tests.g('g1')) as id;
select is(
  (select q.fallback_id from public.questions q where q.id = (select id from published0)),
  (select id from planned0),
  'la question prévue pour aujourd''hui est publiée'
);
select is_empty(
  format('select 1 from private.fallback_plan where day <= %L', private.today_paris()),
  'les réservations passées sont nettoyées'
);

select * from finish();
rollback;
