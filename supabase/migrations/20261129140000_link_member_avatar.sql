-- Un membre ajouté APRÈS la création de son compte (compte créé avant l'activation du hook,
-- ou membre réajouté) était bien lié à son compte, mais sans reprendre l'avatar Google.
-- On le reprend désormais dans les deux sens, et on rattrape les membres déjà liés.

create or replace function private.link_member_to_existing_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_avatar text;
begin
  new.email := lower(btrim(new.email));

  if tg_op = 'INSERT' or new.email is distinct from old.email then
    -- SELECT INTO sans résultat met les variables à NULL : compte inexistant = non lié.
    select u.id, u.raw_user_meta_data ->> 'avatar_url'
      into new.user_id, v_avatar
    from auth.users u
    where lower(u.email) = new.email
    order by u.created_at
    limit 1;

    if new.avatar_url is null and v_avatar like 'https://%' then
      new.avatar_url := v_avatar;
    end if;
  end if;
  -- Les autres UPDATE de user_id ne viennent que du trigger on_auth_user_created :
  -- côté client, seules display_name et avatar_url sont modifiables (grant par colonne).

  return new;
end;
$$;

-- Rattrapage des membres déjà liés sans avatar.
update public.members m
   set avatar_url = u.raw_user_meta_data ->> 'avatar_url'
  from auth.users u
 where m.user_id = u.id
   and m.avatar_url is null
   and u.raw_user_meta_data ->> 'avatar_url' like 'https://%';
