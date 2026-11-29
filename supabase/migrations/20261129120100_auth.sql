-- Phase 2 : authentification et liste blanche (ARCHITECTURE.md §5.1).
--
-- 1. Hook « Before User Created » : refuse la création d'un compte dont l'email
--    n'est pas dans `members`. Un inconnu ne peut donc pas obtenir de session.
--    Activation : local -> supabase/config.jsonc (auth.hook.before_user_created) ;
--    prod -> Dashboard > Authentication > Hooks (fonction private.before_user_created_hook).
-- 2. Liaison automatique `members.user_id` <-> `auth.users.id` par email, dans les
--    deux sens (compte créé après l'ajout du membre, ou membre ajouté/modifié après).

-- ---------------------------------------------------------------------------
-- 1. Hook
-- ---------------------------------------------------------------------------
create function private.before_user_created_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(event -> 'user' ->> 'email'));
begin
  if v_email is not null
     and v_email <> ''
     and exists (select 1 from public.members m where m.email = v_email) then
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

revoke execute on function private.before_user_created_hook(jsonb) from public, anon, authenticated;
grant usage on schema private to supabase_auth_admin;
grant execute on function private.before_user_created_hook(jsonb) to supabase_auth_admin;

-- ---------------------------------------------------------------------------
-- 2a. Nouveau compte -> lier le membre correspondant (et reprendre l'avatar Google)
-- ---------------------------------------------------------------------------
create function private.link_member_on_user_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_avatar text := new.raw_user_meta_data ->> 'avatar_url';
begin
  update public.members m
     set user_id    = new.id,
         avatar_url = coalesce(
                        m.avatar_url,
                        case when v_avatar like 'https://%' then v_avatar end
                      )
   where m.email = lower(btrim(new.email))
     and m.user_id is null;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function private.link_member_on_user_created();

-- ---------------------------------------------------------------------------
-- 2b. Membre ajouté (ou email modifié) -> normaliser l'email et lier le compte
--     existant s'il y en a un. À l'INSERT, le `user_id` éventuellement fourni est
--     ignoré et recalculé : le client ne peut jamais choisir à quel compte se lier.
-- ---------------------------------------------------------------------------
create function private.link_member_to_existing_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.email := lower(btrim(new.email));

  if tg_op = 'INSERT' or new.email is distinct from old.email then
    new.user_id := (
      select u.id
      from auth.users u
      where lower(u.email) = new.email
      order by u.created_at
      limit 1
    );
  end if;
  -- Les autres UPDATE de user_id ne viennent que du trigger on_auth_user_created :
  -- côté client, seules display_name et avatar_url sont modifiables (grant par colonne).

  return new;
end;
$$;

create trigger members_link_user
  before insert or update on public.members
  for each row
  execute function private.link_member_to_existing_user();
