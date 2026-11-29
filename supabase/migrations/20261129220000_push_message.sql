-- Notification du jour : texte fixe, sans la question (choix de l'utilisateur).
--   Titre : « Ask Us ! »    Contenu : « La question du jour est là ! »
-- Le reste de claim_daily_push est inchangé (une fois par jour, à partir de 9 h,
-- alerte admin si la banque de secours s'épuise).

create or replace function private.claim_daily_push(p_now timestamptz default pg_catalog.now())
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
  v_remaining integer;
begin
  if v_hour < 9 then
    return;
  end if;

  insert into private.push_log (day) values (private.today_paris()) on conflict do nothing;
  if not found then
    return; -- déjà réclamée aujourd'hui
  end if;

  -- Pas de question (banque de secours vide) : pas de notification du jour.
  if private.assign_daily_question() is not null then
    return query
      select s.endpoint, s.p256dh, s.auth, 'Ask Us !'::text, 'La question du jour est là !'::text,
             '/'::text, 'daily'::text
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
