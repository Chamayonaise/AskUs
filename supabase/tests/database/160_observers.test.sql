-- Observateur : l'admin suit un groupe sans en faire partie (invisible, ne vote pas,
-- voit tout sans voter).
begin;
\ir ../fixtures/setup.psql

select plan(23);

-- Alice crée le groupe « Obs » en observatrice ; on y met victor (même compte que dans g2)
-- et un profil en attente.
select tests.login_as('alice');
create temp table obs as select public.admin_create_group('Obs', p_observer => true) as id;
grant select on obs to authenticated;

select results_eq(
  'select is_admin, is_observer, user_id is not null from public.members where user_id = auth.uid()',
  'values (true, true, true)',
  'le créateur est admin et observateur du nouveau groupe, lié à son compte'
);

insert into public.members (email, display_name) values ('victor@test.local', 'Victor');
insert into public.members (display_name) values ('Paul');

select tests.logout();
create temp table obs_people as
  select display_name, id from public.members where group_id = (select id from obs);
grant select on obs_people to authenticated;
create function tests.om(p_name text) returns uuid
language sql stable as $$ select id from obs_people where display_name = p_name $$;
grant execute on function tests.om(text) to authenticated;

insert into public.member_photos (member_id, photo)
values (tests.om('Alice'), decode(repeat('ff', 200), 'hex'));

with q as (
  insert into public.questions (group_id, text, kind, author_id, scheduled_date)
  values ((select id from obs), 'Question du jour d''Obs', 'single', tests.om('Victor'), private.today_paris())
  returning id
)
insert into public.votes (group_id, question_id, voter_id, target_a)
select (select id from obs), q.id, tests.om('Victor'), tests.om('Paul') from q;

-- Contrainte : un observateur est forcément admin.
select throws_ok(
  format($$insert into public.members (group_id, display_name, is_observer) values (%L, 'X', true)$$,
         (select id from obs)),
  '23514', null,
  'un observateur est forcément admin'
);

-- ---------------------------------------------------------------------------
-- Pour les membres, l'observateur n'existe pas
-- ---------------------------------------------------------------------------
select tests.set_active_group((select user_id from tests.people where name = 'victor'), (select id from obs));
select set_config('request.jwt.claims',
                  json_build_object('sub', (select user_id from tests.people where name = 'victor'),
                                    'role', 'authenticated')::text, true);
set local role authenticated;

select is(private.current_member_id(), tests.om('Victor'), 'victor est dans Obs');
select set_eq(
  'select display_name from public.members',
  $$values ('Victor'::text), ('Paul')$$,
  'un membre ne voit pas l''observateur dans la liste des membres'
);
select is_empty(
  format('select 1 from public.member_photos where member_id = %L', tests.om('Alice')),
  'ni sa photo'
);
select throws_ok(
  format('select public.member_stats(%L)', tests.om('Alice')),
  'P0002', 'member_not_found',
  'ni ses statistiques'
);
select is_empty(
  'select 1 from public.my_groups() g, public.members m where m.is_observer',
  'aucune trace d''observateur côté membre'
);
-- Une autre question pour tester le vote pour l'observateur.
select tests.logout();
insert into public.questions (group_id, text, kind, author_id, scheduled_date)
values ((select id from obs), 'Question d''hier d''Obs', 'single', tests.om('Victor'), private.today_paris() - 1);
select set_config('request.jwt.claims',
                  json_build_object('sub', (select user_id from tests.people where name = 'victor'),
                                    'role', 'authenticated')::text, true);
set local role authenticated;

select throws_ok(
  format('select public.cast_vote(%L, %L)',
         (select id from public.questions where text = 'Question d''hier d''Obs'), tests.om('Alice')),
  '22023', 'invalid_vote',
  'impossible de voter pour l''observateur'
);
select throws_ok(
  format($$select public.create_question('Quel duo ?', 'pair_fixed', %L, %L::jsonb)$$,
         private.today_paris() + 4,
         json_build_array(json_build_object('member_a', tests.om('Alice'), 'member_b', tests.om('Victor')),
                          json_build_object('member_a', tests.om('Victor'), 'member_b', tests.om('Paul')))),
  '22023', 'invalid_pairs',
  'impossible de former un binôme avec l''observateur'
);
select is_empty(
  format('select 1 from public.votes where question_id = %L',
         (select id from public.questions where text = 'Question d''hier d''Obs')),
  'un membre ne voit toujours pas les votes d''une question où il n''a pas voté'
);

-- ---------------------------------------------------------------------------
-- L'observateur voit tout sans voter, mais ne vote pas et ne pose pas de question
-- ---------------------------------------------------------------------------
select tests.logout();
select tests.set_active_group((select user_id from tests.people where name = 'alice'), (select id from obs));
select set_config('request.jwt.claims',
                  json_build_object('sub', (select user_id from tests.people where name = 'alice'),
                                    'role', 'authenticated')::text, true);
set local role authenticated;

select ok(private.is_observer(), 'alice est observatrice dans Obs');
select results_eq(
  'select text, has_voted, voter_count from public.get_today_question()',
  $$values ('Question du jour d''Obs'::text, true, 1)$$,
  'l''observateur voit la question du jour comme s''il avait voté (résultats)'
);
select is(
  (select count(*)::int from public.votes),
  1,
  'l''observateur voit les votes sans voter'
);
select results_eq(
  'select has_voted from public.get_history()',
  'values (true)',
  'historique : pas de badge « à voter » pour l''observateur'
);
select set_eq(
  'select display_name from public.members',
  $$values ('Alice'::text), ('Victor'), ('Paul')$$,
  'l''observateur (admin) voit tous les membres, lui compris'
);
select throws_ok(
  format('select public.cast_vote(%L, %L)',
         (select id from public.questions where text = 'Question d''hier d''Obs'), tests.om('Paul')),
  '42501', 'observer_only',
  'l''observateur ne vote pas'
);
select throws_ok(
  format($$select public.create_question('Qui est le plus drôle ?', 'single', %L)$$, private.today_paris() + 2),
  '42501', 'observer_only',
  'l''observateur ne pose pas de question (son nom apparaîtrait)'
);
select results_eq(
  'select member_count, linked_count from public.admin_overview()',
  'values (2, 1)',
  'tableau de bord : l''observateur ne compte pas parmi les membres'
);
select is(
  (select count(*)::int from public.my_groups() where name = 'Obs'),
  1,
  'le groupe observé apparaît dans le sélecteur de l''admin'
);

-- Même en postgres, le trigger refuse un vote de l'observateur.
select tests.logout();
select throws_ok(
  format('insert into public.votes (group_id, question_id, voter_id, target_a) values (%L, %L, %L, %L)',
         (select id from obs), (select id from public.questions where text = 'Question d''hier d''Obs'),
         tests.om('Alice'), tests.om('Paul')),
  '42501', 'observer_only',
  'trigger : un observateur ne vote jamais'
);

-- Limite d'invitation : l'observateur ne prend pas de place (2 membres + limite 3 = 1 place).
create temp table obs_invite as select private.open_invitations((select id from obs), 3) as code;
grant select on obs_invite to authenticated;
insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('b0000000-0000-4000-8000-0000000000c1', 'troisieme@gmail.com', 'authenticated', 'authenticated', '{}');
insert into tests.people (name, user_id) values ('troisieme', 'b0000000-0000-4000-8000-0000000000c1');
select tests.login_as('troisieme');
select is(
  (public.join_with_invite((select code from obs_invite))).group_id,
  (select id from obs),
  'limite d''invitation : l''observateur n''est pas compté'
);

-- Dans ses autres groupes, alice reste un membre normal.
select tests.login_as('alice');
select is(private.is_observer(), false, 'dans g1, alice n''est pas observatrice');
select is_empty(
  format('select 1 from public.votes where question_id = %L', tests.q('past2')),
  'dans g1, alice doit toujours voter pour voir'
);

select * from finish();
rollback;
