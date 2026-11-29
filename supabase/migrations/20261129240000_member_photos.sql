-- Photos des membres, stockées dans la base (et non dans le dépôt ni sur le site public).
--
-- Visibles uniquement par les membres connectés (RLS), incluses dans les sauvegardes
-- chiffrées. Format : JPEG, 300 Ko max (le front envoie du 256x256, ~20 Ko).
-- Affichage : la photo l'emporte sur l'avatar Google (members.avatar_url).
--
-- Erreurs (clés stables) : invalid_photo, member_not_found (+ not_a_member, not_admin)

create table public.member_photos (
  member_id  uuid primary key references public.members (id) on delete cascade,
  photo      bytea not null
               constraint member_photos_size check (octet_length(photo) between 100 and 300000),
  updated_at timestamptz not null default now()
);

alter table public.member_photos enable row level security;

create policy member_photos_select on public.member_photos
  for select to authenticated
  using ((select private.current_member_id()) is not null);

-- Lecture seule en direct : les écritures passent par les RPC ci-dessous.
grant select on public.member_photos to authenticated;

-- ---------------------------------------------------------------------------
-- list_member_photos : les photos prêtes à afficher (data URL). SECURITY INVOKER :
-- la RLS de member_photos s'applique (rien pour un non-membre).
-- ---------------------------------------------------------------------------
create function public.list_member_photos()
returns table (member_id uuid, data_url text, updated_at timestamptz)
language sql
stable
set search_path = ''
as $$
  select p.member_id,
         'data:image/jpeg;base64,' || pg_catalog.translate(pg_catalog.encode(p.photo, 'base64'), E'\n', ''),
         p.updated_at
  from public.member_photos p
$$;

grant execute on function public.list_member_photos() to authenticated;

-- ---------------------------------------------------------------------------
-- set_member_photo / delete_member_photo : l'admin pour tout le monde, un membre pour lui-même.
-- p_photo : JPEG encodé en base64.
-- ---------------------------------------------------------------------------
create function private.require_photo_rights(p_member_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.current_member_id() is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;
  if not private.is_admin() and p_member_id is distinct from private.current_member_id() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  if not exists (select 1 from public.members m where m.id = p_member_id) then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function private.require_photo_rights(uuid) from public, anon, authenticated;

create function public.set_member_photo(p_member_id uuid, p_photo text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_photo bytea;
begin
  perform private.require_photo_rights(p_member_id);

  begin
    v_photo := pg_catalog.decode(p_photo, 'base64');
  exception when others then
    raise exception 'invalid_photo' using errcode = '22023';
  end;

  -- JPEG uniquement (signature FF D8 FF), taille raisonnable.
  if v_photo is null
     or pg_catalog.octet_length(v_photo) not between 100 and 300000
     or pg_catalog.substr(v_photo, 1, 3) <> '\xffd8ff'::bytea then
    raise exception 'invalid_photo' using errcode = '22023';
  end if;

  insert into public.member_photos as p (member_id, photo)
  values (p_member_id, v_photo)
  on conflict (member_id) do update
    set photo = excluded.photo,
        updated_at = pg_catalog.now();
end;
$$;

create function public.delete_member_photo(p_member_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.require_photo_rights(p_member_id);
  delete from public.member_photos p where p.member_id = p_member_id;
end;
$$;

grant execute on function public.set_member_photo(uuid, text) to authenticated;
grant execute on function public.delete_member_photo(uuid) to authenticated;
