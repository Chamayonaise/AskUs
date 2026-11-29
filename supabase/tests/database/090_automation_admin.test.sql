-- Phase 7 : tâche planifiée (pg_cron) et RPC d'administration.
begin;
\ir ../fixtures/setup.psql

select plan(37);

-- Instant (UTC) correspondant à une heure de Paris donnée, aujourd'hui.
create function tests.paris_at(p_hour integer) returns timestamptz
language sql stable as $$
  select (private.today_paris() + pg_catalog.make_time(p_hour, 0, 0)) at time zone 'Europe/Paris'
$$;

-- pg_cron ----------------------------------------------------------------------------------
select results_eq(
  $$select schedule, command from cron.job where jobname = 'hourly-tick'$$,
  $$values ('0 * * * *'::text, 'select private.hourly_tick()'::text)$$,
  'le job hourly-tick tourne au début de chaque heure'
);

select ok(
  not has_function_privilege('authenticated', 'private.hourly_tick(timestamptz)', 'execute'),
  'hourly_tick n''est pas appelable depuis l''API'
);

select private.hourly_tick(tests.paris_at(0));
select is(
  (select id from public.questions where scheduled_date = private.today_paris()),
  tests.q('today'),
  'une question déjà programmée aujourd''hui n''est pas remplacée'
);

delete from public.questions where id = tests.q('today');
select private.hourly_tick(tests.paris_at(1));
select ok(
  (select is_fallback from public.questions where scheduled_date = private.today_paris()),
  'jour sans question : le tick assigne une question de secours'
);

select private.hourly_tick(tests.paris_at(2));
select is(
  (select count(*)::int from public.questions where is_fallback and scheduled_date is not null),
  1,
  'les ticks suivants ne tirent pas d''autre question (idempotent)'
);

-- Purge de l'historique du cron à 3 h (heure de Paris) uniquement.
insert into cron.job_run_details (jobid, runid, command, status, start_time, end_time)
select j.jobid, r.runid, j.command, 'succeeded', r.at, r.at
from cron.job j,
     (values (-1::bigint, pg_catalog.now() - interval '40 days'),
             (-2::bigint, pg_catalog.now())) r(runid, at)
where j.jobname = 'hourly-tick';

select private.hourly_tick(tests.paris_at(3));
select results_eq(
  'select runid from cron.job_run_details where runid < 0',
  'values (-2::bigint)',
  'à 3 h, les exécutions de plus de 30 jours sont purgées, les récentes gardées'
);

insert into cron.job_run_details (jobid, runid, command, status, start_time, end_time)
select j.jobid, -3, j.command, 'failed', pg_catalog.now() - interval '40 days', pg_catalog.now() - interval '40 days'
from cron.job j where j.jobname = 'hourly-tick';

select private.hourly_tick(tests.paris_at(10));
select ok(
  exists (select 1 from cron.job_run_details where runid = -3),
  'aucune purge en dehors de 3 h'
);

-- admin_overview ---------------------------------------------------------------------------
select tests.login_as('bob');
select throws_ok('select * from public.admin_overview()', '42501', 'not_admin', 'membre non admin : refusé');

select tests.login_as('mallory');
select throws_ok('select * from public.admin_overview()', '42501', 'not_admin', 'non-membre : refusé');

select tests.login_anon();
select throws_ok('select * from public.admin_overview()', '42501', null, 'anon : refusé');

select tests.login_as('alice');
select results_eq(
  $$select member_count, linked_count, invite_code, invite_max_members,
           fallback_remaining, fallback_used, upcoming_count, next_free_day
    from public.admin_overview()$$,
  format(
    'values (4, 3, null::text, null::integer, %s, 1, 1, %L::date)',
    (select fallback_count - 1 from tests.settings),
    private.today_paris() + 1
  ),
  'tableau de bord : membres, banque de secours, questions à venir, prochain jour libre'
);

select public.create_question('Qui arrivera en retard demain ?', 'single', private.today_paris() + 1);
select is(
  (select next_free_day from public.admin_overview()),
  private.today_paris() + 2,
  'le prochain jour libre saute les dates prises'
);

select is(
  (select last_tick_status from public.admin_overview()),
  'succeeded',
  'dernière exécution du cron visible'
);

-- Invitations ------------------------------------------------------------------------------
select tests.login_as('bob');
select throws_ok('select public.admin_open_invitations(13)', '42501', 'not_admin', 'bob ne peut pas ouvrir les invitations');
select throws_ok('select public.admin_close_invitations()', '42501', 'not_admin', 'bob ne peut pas fermer les invitations');

select tests.login_as('alice');
select throws_ok('select public.admin_open_invitations(0)', '22023', 'invalid_max_members', 'limite de membres invalide refusée');

select matches(public.admin_open_invitations(13), '^[0-9A-F]{12}$', 'alice ouvre les invitations et obtient un code');

select results_eq(
  'select invite_code is not null, invite_max_members from public.admin_overview()',
  'values (true, 13)',
  'les invitations ouvertes apparaissent dans le tableau de bord'
);

select is(public.admin_close_invitations(), 1, 'fermeture : le compte sans profil (mallory) est supprimé');

select is((select invite_code from public.admin_overview()), null, 'invitations refermées');

-- Banque de secours ------------------------------------------------------------------------
select tests.login_as('bob');
select throws_ok(
  $$select public.admin_add_fallback_questions(array['Qui ronfle le plus fort ?'])$$,
  '42501', 'not_admin', 'bob ne peut pas alimenter la banque'
);
select is_empty(
  'select 1 from public.questions where is_fallback and scheduled_date is null',
  'un non-admin ne voit pas la banque de secours'
);

select tests.login_as('alice');
select throws_ok(
  $$select public.admin_add_fallback_questions(array['Qui ronfle le plus fort ?', 'abc'])$$,
  '22023', 'invalid_text', 'un texte invalide fait refuser tout le lot'
);
select throws_ok(
  $$select public.admin_add_fallback_questions(array['Quel duo est le plus drôle ?'], 'pair_fixed')$$,
  '22023', 'invalid_kind', 'pas de binômes imposés dans la banque'
);

select is(
  public.admin_add_fallback_questions(array[
    '  Qui chante sous la douche ?  ',
    'qui chante sous la douche ?',
    'Qui perd toujours ses clés ?',
    (select text from public.questions where is_fallback and scheduled_date is null limit 1)
  ]),
  2,
  'ajout en masse : doublons ignorés (dans le lot et avec la banque)'
);

select results_eq(
  $$select text, kind::text, scheduled_date from public.questions where text ilike 'qui chante sous la douche%'$$,
  $$values ('Qui chante sous la douche ?'::text, 'single'::text, null::date)$$,
  'texte nettoyé, question non programmée'
);

select is(
  (select count(*)::int from public.questions where is_fallback and scheduled_date is null),
  (select fallback_count - 1 + 2 from tests.settings),
  'l''admin voit toute la banque non utilisée'
);

create temp table douche as
  select id from public.questions where text = 'Qui chante sous la douche ?';
grant select on douche to authenticated;

select lives_ok(
  format('select public.admin_update_fallback(%L, %L)', (select id from douche), 'Qui chante faux sous la douche ?'),
  'correction d''une question de secours'
);
select throws_ok(
  format('select public.admin_update_fallback(%L, %L)', (select id from douche), 'abc'),
  '22023', 'invalid_text', 'correction : texte invalide refusé'
);
select throws_ok(
  format('select public.admin_update_fallback(%L, %L)',
         (select id from public.questions where is_fallback and scheduled_date is not null), 'Nouveau texte ici'),
  'P0002', 'fallback_not_found', 'une question de secours déjà utilisée ne se corrige plus'
);
select throws_ok(
  format('select public.admin_delete_fallback(%L)', tests.q('future')),
  'P0002', 'fallback_not_found', 'admin_delete_fallback ne touche pas aux questions des membres'
);

select tests.login_as('bob');
select throws_ok(
  format('select public.admin_delete_fallback(%L)', (select id from douche)),
  '42501', 'not_admin', 'bob ne peut pas supprimer une question de secours'
);

select tests.login_as('alice');
select lives_ok(
  format('select public.admin_delete_fallback(%L)', (select id from douche)),
  'suppression d''une question de secours non utilisée'
);
select throws_ok(
  format('select public.admin_delete_fallback(%L)', (select id from douche)),
  'P0002', 'fallback_not_found', 'déjà supprimée'
);

-- Membres ----------------------------------------------------------------------------------
delete from public.members where id = tests.m('alice');
select ok(
  exists (select 1 from public.members where id = tests.m('alice')),
  'un admin ne peut pas supprimer son propre profil'
);

select throws_ok(
  format('delete from public.members where id = %L', tests.m('david')),
  '23503', null,
  'un membre présent dans l''historique (binôme) ne peut pas être supprimé'
);

insert into public.members (email, display_name) values ('eve@test.local', 'Eve');
delete from public.members where email = 'eve@test.local';
select is_empty(
  $$select 1 from public.members where email = 'eve@test.local'$$,
  'l''admin ajoute puis supprime un membre sans historique'
);

select * from finish();
rollback;
