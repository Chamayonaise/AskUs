-- Invitations par lien : permet d'accueillir des membres dont on ne connaît pas l'email.
--
-- Fonctionnement :
--   1. L'admin ouvre les invitations (SQL Editor) :  select private.open_invitations(13);
--      -> renvoie un code secret, à partager sous la forme
--         https://<site>/rejoindre?invitation=<CODE>
--   2. Tant que les invitations sont ouvertes, le hook laisse se créer n'importe quel compte
--      Google. Mais un compte n'est MEMBRE (et ne voit donc rien de plus qu'avant) qu'après
--      avoir appelé join_with_invite avec le bon code : c'est le code qui fait office de
--      liste blanche pendant cette période.
--   3. L'admin ferme :  select private.close_invitations();
--      -> code effacé, hook de nouveau strict, comptes restés sans profil membre supprimés.
--
-- Erreurs (clés stables) : not_authenticated, invite_closed, invalid_invite, group_full

-- ---------------------------------------------------------------------------
-- Réglages (ligne unique), dans le schéma private : jamais lisible via l'API.
-- ---------------------------------------------------------------------------
create table private.settings (
  id                 boolean primary key default true
                       constraint settings_singleton check (id),
  invite_code        text
                       constraint settings_invite_code_length check (invite_code is null or char_length(invite_code) >= 10),
  invite_max_members integer
                       constraint settings_invite_max_members_positive check (invite_max_members is null or invite_max_members > 0)
);

alter table private.settings enable row level security;
revoke all on table private.settings from public, anon, authenticated;

insert into private.settings default values;

create function private.invitations_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.invite_code is not null from private.settings s), false)
$$;

-- ---------------------------------------------------------------------------
-- Hook : un email de la liste OU des invitations ouvertes.
-- ---------------------------------------------------------------------------
create or replace function private.before_user_created_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(event -> 'user' ->> 'email'));
begin
  if v_email is not null and v_email <> '' and (
       exists (select 1 from public.members m where m.email = v_email)
       or private.invitations_open()
     ) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'Cette adresse n''est pas invitée dans Ask Us.'
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- join_with_invite : crée le profil membre du compte connecté si le code est bon.
-- Idempotente : un membre qui la rappelle récupère simplement son profil.
-- ---------------------------------------------------------------------------
create function public.join_with_invite(p_code text)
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

  -- Verrou : sérialise les arrivées simultanées pour respecter la limite de membres.
  select * into v_settings from private.settings s for update;

  if v_settings.invite_code is null then
    raise exception 'invite_closed' using errcode = '42501';
  end if;

  if p_code is null or upper(btrim(p_code)) <> v_settings.invite_code then
    raise exception 'invalid_invite' using errcode = '22023';
  end if;

  if v_settings.invite_max_members is not null
     and (select count(*) from public.members) >= v_settings.invite_max_members then
    raise exception 'group_full' using errcode = '53400';
  end if;

  select * into v_user from auth.users u where u.id = v_uid;

  v_name := left(btrim(coalesce(
    nullif(btrim(v_user.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(v_user.raw_user_meta_data ->> 'name'), ''),
    split_part(v_user.email, '@', 1)
  )), 40);

  -- Le trigger members_link_user relie le compte (par email) et reprend l'avatar Google.
  insert into public.members (email, display_name)
  values (v_user.email, v_name)
  returning * into v_member;

  return v_member;
end;
$$;

grant execute on function public.join_with_invite(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Commandes d'administration (SQL Editor uniquement, aucun rôle d'API).
-- ---------------------------------------------------------------------------

-- Ouvre les invitations (ou régénère le code) et renvoie le code à partager.
-- p_max_members : nombre total de membres à ne pas dépasser (NULL = sans limite).
create function private.open_invitations(p_max_members integer default null)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text := upper(encode(extensions.gen_random_bytes(6), 'hex'));
begin
  update private.settings
     set invite_code = v_code,
         invite_max_members = p_max_members;
  return v_code;
end;
$$;

-- Ferme les invitations. Supprime les comptes créés pendant l'ouverture qui n'ont jamais
-- rejoint le groupe (connexion Google sans code valide). Renvoie le nombre supprimé.
create function private.close_invitations()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  update private.settings
     set invite_code = null,
         invite_max_members = null;

  delete from auth.users u
   where not exists (select 1 from public.members m where m.user_id = u.id);
  get diagnostics v_deleted = row_count;

  return v_deleted;
end;
$$;

revoke execute on function private.invitations_open() from public, anon, authenticated;
revoke execute on function private.open_invitations(integer) from public, anon, authenticated;
revoke execute on function private.close_invitations() from public, anon, authenticated;
