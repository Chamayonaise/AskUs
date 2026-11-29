-- Membres « en attente » : l'admin crée le profil d'un ami (nom seul, sans email) avant qu'il
-- ne rejoigne. Il apparaît tout de suite dans le groupe (on peut voter pour lui).
-- En rejoignant par le lien d'invitation, l'ami choisit « Je suis X » : son compte Google est
-- rattaché à ce profil (historique compris) au lieu d'en créer un nouveau.
--
-- Erreur (clé stable) : placeholder_taken

-- ---------------------------------------------------------------------------
-- Email facultatif tant que le profil n'est rattaché à aucun compte.
-- ---------------------------------------------------------------------------
alter table public.members alter column email drop not null;

alter table public.members drop constraint members_email_normalized;
alter table public.members
  add constraint members_email_normalized
    check (email is null or (email = lower(btrim(email)) and email like '%_@_%'));

-- Un compte lié a forcément un email (c'est par lui que le hook et le lien se font).
alter table public.members
  add constraint members_linked_has_email check (user_id is null or email is not null);

-- ---------------------------------------------------------------------------
-- invite_placeholders : profils en attente, proposés sur la page /rejoindre.
-- Seulement avec un code d'invitation valide (le code fait office de liste blanche).
-- ---------------------------------------------------------------------------
create function public.invite_placeholders(p_code text)
returns table (id uuid, display_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_code text := (select s.invite_code from private.settings s);
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if v_code is null then
    raise exception 'invite_closed' using errcode = '42501';
  end if;
  if p_code is null or upper(btrim(p_code)) <> v_code then
    raise exception 'invalid_invite' using errcode = '22023';
  end if;

  return query
    select m.id, m.display_name
    from public.members m
    where m.user_id is null and m.email is null
    order by m.display_name;
end;
$$;

grant execute on function public.invite_placeholders(text) to authenticated;

-- ---------------------------------------------------------------------------
-- join_with_invite : nouveau paramètre p_member_id (profil en attente à revendiquer).
-- Sans lui, comportement inchangé (création d'un profil).
-- ---------------------------------------------------------------------------
drop function public.join_with_invite(text);

create function public.join_with_invite(p_code text, p_member_id uuid default null)
returns public.members
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_member   public.members;
  v_settings private.settings;
  v_user     auth.users;
  v_name     text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select * into v_member from public.members m where m.user_id = v_uid;
  if found then
    return v_member;
  end if;

  -- Verrou : sérialise les arrivées simultanées (limite de membres, profil revendiqué deux fois).
  select * into v_settings from private.settings s for update;

  if v_settings.invite_code is null then
    raise exception 'invite_closed' using errcode = '42501';
  end if;

  if p_code is null or upper(btrim(p_code)) <> v_settings.invite_code then
    raise exception 'invalid_invite' using errcode = '22023';
  end if;

  select * into v_user from auth.users u where u.id = v_uid;

  if p_member_id is not null then
    -- Le trigger members_link_user relie le compte (par email) et reprend l'avatar Google.
    -- Revendiquer ne change pas le nombre de membres : pas de contrôle de limite.
    update public.members m
       set email = v_user.email
     where m.id = p_member_id and m.user_id is null and m.email is null
    returning * into v_member;

    if not found then
      raise exception 'placeholder_taken' using errcode = '23505';
    end if;

    return v_member;
  end if;

  if v_settings.invite_max_members is not null
     and (select count(*) from public.members) >= v_settings.invite_max_members then
    raise exception 'group_full' using errcode = '53400';
  end if;

  v_name := left(btrim(coalesce(
    nullif(btrim(v_user.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(v_user.raw_user_meta_data ->> 'name'), ''),
    split_part(v_user.email, '@', 1)
  )), 40);

  insert into public.members (email, display_name)
  values (v_user.email, v_name)
  returning * into v_member;

  return v_member;
end;
$$;

grant execute on function public.join_with_invite(text, uuid) to authenticated;
