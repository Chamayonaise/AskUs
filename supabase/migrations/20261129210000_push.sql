-- Phase 8 : notifications push.
--
-- Chaîne d'envoi (ARCHITECTURE.md §7) :
--   pg_cron (hourly-tick) → private.hourly_tick() → entre 9 h et 11 h, tant que la notification
--   du jour n'est pas partie : pg_net appelle l'Edge Function send-daily-push
--   → elle se connecte à la base (SUPABASE_DB_URL) et appelle private.claim_daily_push(),
--     qui ne renvoie les destinataires qu'UNE fois par jour (private.push_log)
--   → envoi Web Push (clés VAPID dans les secrets des Edge Functions)
--   → private.remove_push_subscriptions() pour les abonnements expirés (404/410).
--
-- Pas de secret partagé entre la base et la fonction : la décision d'envoyer est prise par la
-- base. Un appel extérieur à la fonction ne peut au pire que déclencher l'envoi du jour,
-- s'il n'a pas déjà eu lieu et s'il est au moins 9 h.
--
-- Erreur (clé stable) : invalid_subscription

create extension if not exists pg_net with schema extensions;

-- URL des Edge Functions, appelée par pg_net. Publique (c'est l'URL de l'API du projet).
-- La stack locale la remplace dans seed.sql.
alter table private.settings
  add column functions_url text
    constraint settings_functions_url_http check (functions_url is null or functions_url ~ '^https?://');

update private.settings s
   set functions_url = 'https://xpdhttthhbnmedkkepyv.supabase.co/functions/v1'
 where s.id;

-- Une ligne par jour où la notification a été réclamée.
create table private.push_log (
  day     date primary key,
  sent_at timestamptz not null default now()
);

alter table private.push_log enable row level security;
revoke all on table private.push_log from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- save_push_subscription : enregistre l'abonnement push de cet appareil pour le membre connecté.
-- Un même appareil (endpoint) passe au dernier membre qui s'y est abonné.
-- La suppression se fait en direct (RLS : ses propres abonnements).
-- ---------------------------------------------------------------------------
create function public.save_push_subscription(
  p_endpoint   text,
  p_p256dh     text,
  p_auth       text,
  p_user_agent text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
begin
  if v_member is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  if p_endpoint is null or p_endpoint not like 'https://%' or pg_catalog.char_length(p_endpoint) > 1000
     or coalesce(p_p256dh, '') = '' or pg_catalog.char_length(p_p256dh) > 200
     or coalesce(p_auth, '') = '' or pg_catalog.char_length(p_auth) > 100 then
    raise exception 'invalid_subscription' using errcode = '22023';
  end if;

  insert into public.push_subscriptions as s (member_id, endpoint, p256dh, auth, user_agent)
  values (v_member, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set member_id  = excluded.member_id,
        p256dh     = excluded.p256dh,
        auth       = excluded.auth,
        user_agent = excluded.user_agent;
end;
$$;

grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- claim_daily_push : destinataires et contenu de la notification du jour, une seule fois par
-- jour et pas avant 9 h (heure de Paris). Appelée par l'Edge Function (rôle postgres).
-- ---------------------------------------------------------------------------
create function private.claim_daily_push(p_now timestamptz default pg_catalog.now())
returns table (
  sub_endpoint text,
  sub_p256dh   text,
  sub_auth     text,
  title        text,
  body         text,
  url          text,
  tag          text
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_hour      integer := extract(hour from p_now at time zone 'Europe/Paris')::integer;
  v_question  uuid;
  v_body      text;
  v_remaining integer;
begin
  if v_hour < 9 then
    return;
  end if;

  insert into private.push_log (day) values (private.today_paris()) on conflict do nothing;
  if not found then
    return; -- déjà réclamée aujourd'hui
  end if;

  v_question := private.assign_daily_question();

  if v_question is not null then
    select case when q.is_fallback then 'Question de ChatGPT'
                else 'Question de ' || coalesce(a.display_name, '?') end
           || ' : ' || q.text
      into v_body
      from public.questions q
      left join public.members a on a.id = q.author_id
     where q.id = v_question;

    return query
      select s.endpoint, s.p256dh, s.auth, 'La question du jour est là'::text, v_body, '/'::text, 'daily'::text
      from public.push_subscriptions s;
  end if;

  -- Alerte pour les admins quand la banque de secours s'épuise.
  select count(*)::integer into v_remaining
    from public.questions q where q.is_fallback and q.scheduled_date is null;

  if v_remaining < 7 then
    return query
      select s.endpoint, s.p256dh, s.auth, 'Ask Us · admin'::text,
             pg_catalog.format('Plus que %s question(s) dans la banque de secours.', v_remaining),
             '/admin'::text, 'admin-fallback'::text
      from public.push_subscriptions s
      join public.members m on m.id = s.member_id
      where m.is_admin;
  end if;
end;
$$;

-- Abonnements refusés par le service push (404 / 410 : désinstallé, expiré).
create function private.remove_push_subscriptions(p_endpoints text[])
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from public.push_subscriptions s where s.endpoint = any (p_endpoints);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- Déclenche l'Edge Function (asynchrone : la requête part après le commit).
create function private.request_daily_push()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_url text := (select s.functions_url from private.settings s);
begin
  if v_url is null then
    return;
  end if;

  perform net.http_post(
    url := v_url || '/send-daily-push',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;

revoke execute on function private.claim_daily_push(timestamptz) from public, anon, authenticated;
revoke execute on function private.remove_push_subscriptions(text[]) from public, anon, authenticated;
revoke execute on function private.request_daily_push() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- hourly_tick : ajoute l'envoi de 9 h (avec deux rattrapages, 10 h et 11 h).
-- ---------------------------------------------------------------------------
create or replace function private.hourly_tick(p_now timestamptz default pg_catalog.now())
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_hour integer := extract(hour from p_now at time zone 'Europe/Paris')::integer;
begin
  -- Toutes les heures, pas seulement à minuit : assign_daily_question est idempotente,
  -- donc si l'exécution de minuit échoue, celle de 1 h rattrape.
  perform private.assign_daily_question();

  -- 3 h : purge de l'historique des exécutions (pg_cron ne le fait jamais seul).
  if v_hour = 3 then
    delete from cron.job_run_details d
     where d.end_time < p_now - interval '30 days';
  end if;

  -- 9 h - 11 h : notification du jour, tant qu'elle n'est pas partie.
  if v_hour between 9 and 11
     and not exists (select 1 from private.push_log l where l.day = private.today_paris()) then
    perform private.request_daily_push();
  end if;
end;
$$;
