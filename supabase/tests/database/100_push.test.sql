-- Phase 8 : abonnements push et notification quotidienne.
begin;
\ir ../fixtures/setup.psql

select plan(23);

create function tests.paris_at(p_hour integer) returns timestamptz
language sql stable as $$
  select (private.today_paris() + pg_catalog.make_time(p_hour, 0, 0)) at time zone 'Europe/Paris'
$$;

-- Requêtes pg_net en attente vers la fonction d'envoi (annulées par le rollback).
create function tests.queued_push_requests() returns integer
language sql stable as $$
  select count(*)::int from net.http_request_queue where url like '%/send-daily-push'
$$;

delete from private.push_log;

-- Abonnements --------------------------------------------------------------------------------
select tests.login_as('bob');
select lives_ok(
  $$select public.save_push_subscription('https://push.example/bob-phone', 'cle-bob', 'auth-bob', 'Firefox')$$,
  'un membre enregistre l''abonnement de son appareil'
);
select results_eq(
  'select member_id, user_agent from public.push_subscriptions',
  format('values (%L::uuid, %L::text)', tests.m('bob'), 'Firefox'),
  'abonnement rattaché au membre connecté'
);
select throws_ok(
  $$select public.save_push_subscription('http://push.example/x', 'k', 'a')$$,
  '22023', 'invalid_subscription', 'endpoint non https refusé'
);
select throws_ok(
  $$select public.save_push_subscription('https://push.example/x', '', 'a')$$,
  '22023', 'invalid_subscription', 'clé manquante refusée'
);

select tests.login_as('mallory');
select throws_ok(
  $$select public.save_push_subscription('https://push.example/m', 'k', 'a')$$,
  '42501', 'not_a_member', 'un non-membre ne peut pas s''abonner'
);

select tests.login_anon();
select throws_ok(
  $$select public.save_push_subscription('https://push.example/a', 'k', 'a')$$,
  '42501', null, 'anon refusé'
);

-- Même appareil, autre compte : l'abonnement change de propriétaire.
select tests.login_as('chloe');
select public.save_push_subscription('https://push.example/bob-phone', 'cle-chloe', 'auth-chloe');
select tests.logout();
select results_eq(
  $$select member_id, p256dh from public.push_subscriptions where endpoint = 'https://push.example/bob-phone'$$,
  format('values (%L::uuid, %L::text)', tests.m('chloe'), 'cle-chloe'),
  'un appareil passe au dernier membre qui s''y abonne'
);

select tests.login_as('bob');
select is_empty('select 1 from public.push_subscriptions', 'on ne voit pas les abonnements des autres');
select public.save_push_subscription('https://push.example/bob-laptop', 'k', 'a');
delete from public.push_subscriptions where endpoint = 'https://push.example/bob-laptop';
select is_empty('select 1 from public.push_subscriptions', 'on peut supprimer son propre abonnement');

select tests.logout();
insert into public.push_subscriptions (member_id, endpoint, p256dh, auth) values
  (tests.m('alice'), 'https://push.example/alice', 'k', 'a'),
  (tests.m('bob'),   'https://push.example/bob',   'k', 'a');

-- claim_daily_push -------------------------------------------------------------------------
select ok(
  not has_function_privilege('authenticated', 'private.claim_daily_push(timestamptz)', 'execute'),
  'claim_daily_push n''est pas appelable depuis l''API'
);

select is_empty(
  format('select * from private.claim_daily_push(%L)', tests.paris_at(8)),
  'avant 9 h : rien à envoyer'
);
select is_empty('select 1 from private.push_log', 'avant 9 h : la journée n''est pas réclamée');

select results_eq(
  format('select title, body, url, tag from private.claim_daily_push(%L) order by sub_endpoint', tests.paris_at(9)),
  $$values ('La question du jour est là'::text, 'Question de Alice : Question du jour'::text, '/'::text, 'daily'::text),
           ('La question du jour est là', 'Question de Alice : Question du jour', '/', 'daily'),
           ('La question du jour est là', 'Question de Alice : Question du jour', '/', 'daily')$$,
  'à 9 h : un message par abonnement, avec l''auteur et le texte de la question'
);

select is_empty(
  format('select * from private.claim_daily_push(%L)', tests.paris_at(10)),
  'une seule notification par jour'
);

-- Jour sans question, banque presque vide : question de secours + alerte aux admins.
delete from private.push_log;
delete from public.questions where id = tests.q('today');
delete from public.questions
 where is_fallback and scheduled_date is null
   and id not in (select id from public.questions where is_fallback and scheduled_date is null limit 4);

create temp table claimed as
  select * from private.claim_daily_push(tests.paris_at(9));

select ok(
  (select bool_and(body like 'Question de ChatGPT : %') from claimed where tag = 'daily'),
  'question de secours annoncée comme « Question de ChatGPT »'
);
select results_eq(
  $$select sub_endpoint, body, url from claimed where tag = 'admin-fallback'$$,
  $$values ('https://push.example/alice'::text, 'Plus que 3 question(s) dans la banque de secours.'::text, '/admin'::text)$$,
  'banque presque vide : alerte envoyée aux seuls admins'
);

-- remove_push_subscriptions ------------------------------------------------------------------
select is(
  private.remove_push_subscriptions(array['https://push.example/bob', 'https://push.example/inconnu']),
  1,
  'abonnements expirés supprimés'
);
select ok(
  not has_function_privilege('authenticated', 'private.remove_push_subscriptions(text[])', 'execute'),
  'remove_push_subscriptions n''est pas appelable depuis l''API'
);

-- hourly_tick → Edge Function -------------------------------------------------------------
delete from private.push_log;
create temp table queued as select tests.queued_push_requests() as before;

select private.hourly_tick(tests.paris_at(8));
select is(tests.queued_push_requests(), (select before from queued), 'pas d''appel avant 9 h');

select private.hourly_tick(tests.paris_at(9));
select is(tests.queued_push_requests(), (select before + 1 from queued), 'à 9 h, la fonction d''envoi est appelée');

select private.hourly_tick(tests.paris_at(12));
select is(tests.queued_push_requests(), (select before + 1 from queued), 'pas d''appel après 11 h');

insert into private.push_log (day) values (private.today_paris());
select private.hourly_tick(tests.paris_at(10));
select is(tests.queued_push_requests(), (select before + 1 from queued), 'pas de rattrapage si la notification est déjà partie');

update private.settings s set functions_url = null where s.id;
delete from private.push_log;
select private.hourly_tick(tests.paris_at(11));
select is(tests.queued_push_requests(), (select before + 1 from queued), 'sans URL configurée, aucun appel');

select * from finish();
rollback;
