-- Réorganiser mes questions programmées : l'auteur permute ses questions à venir
-- entre les dates qu'elles occupent déjà (pour faire passer sa préférée en premier).
--
-- L'ensemble des dates prises ne change pas : taken_dates, private.fallback_plan et le
-- calendrier des autres membres restent identiques. Seul l'auteur voit la différence
-- (et l'admin, via admin_calendar).

-- 1. Une permutation échange des dates déjà prises. Une contrainte UNIQUE non
--    « deferrable » est vérifiée ligne par ligne et refuserait l'échange ; en
--    « deferrable initially immediate », elle l'est à la fin de chaque instruction
--    (même garantie pour toutes les autres écritures). Aucun ON CONFLICT ne s'appuie
--    sur elle (un arbitre ON CONFLICT ne peut pas être deferrable).
alter table public.questions drop constraint questions_group_date_key;

alter table public.questions
  add constraint questions_group_date_key unique (group_id, scheduled_date)
  deferrable initially immediate;

-- 2. reorder_my_questions(ids) : ids = mes questions à venir dans l'ordre voulu. La
--    i-ème reçoit la i-ème plus petite des dates qu'elles occupent ensemble.
--    Erreurs : invalid_order (liste vide, doublon, NULL) ; question_not_found si un id
--    n'est pas une de mes questions à venir du groupe actif (publiée entre-temps,
--    supprimée, d'un autre membre ou d'un autre groupe : même erreur, pas de fuite).
create function public.reorder_my_questions(p_ids uuid[])
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id();
  v_group  uuid := private.current_group_id();
  v_count  integer;
begin
  if v_member is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  if p_ids is null
     or pg_catalog.cardinality(p_ids) = 0
     or pg_catalog.cardinality(p_ids) > 400
     or pg_catalog.array_ndims(p_ids) <> 1
     or pg_catalog.array_position(p_ids, null) is not null
     or pg_catalog.cardinality(p_ids) <> (select count(distinct t.id) from pg_catalog.unnest(p_ids) as t(id)) then
    raise exception 'invalid_order' using errcode = '22023';
  end if;

  -- Verrouille les questions concernées : une publication à minuit, une correction ou
  -- une suppression concurrente ne peut pas se glisser entre la vérification et l'échange.
  with locked as (
    select q.id
      from public.questions q
     where q.id = any (p_ids)
       and q.group_id = v_group
       and q.author_id = v_member
       and q.scheduled_date > private.today_paris()
       for update
  )
  select count(*)::integer into v_count from locked;

  if v_count <> pg_catalog.cardinality(p_ids) then
    raise exception 'question_not_found' using errcode = 'P0002';
  end if;

  update public.questions q
     set scheduled_date = s.new_date
    from (
      select o.id, d.scheduled_date as new_date
        from pg_catalog.unnest(p_ids) with ordinality as o(id, pos)
        join (
          select x.scheduled_date,
                 pg_catalog.row_number() over (order by x.scheduled_date) as pos
            from public.questions x
           where x.id = any (p_ids)
             and x.group_id = v_group
        ) d on d.pos = o.pos
    ) s
   where q.id = s.id
     and q.group_id = v_group
     and q.scheduled_date <> s.new_date;
end;
$$;

grant execute on function public.reorder_my_questions(uuid[]) to authenticated;
