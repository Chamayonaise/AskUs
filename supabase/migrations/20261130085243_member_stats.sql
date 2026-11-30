-- Statistiques d'un membre (page /membre/:id, ARCHITECTURE.md §5.4).
--
-- SECURITY INVOKER : la RLS de `votes` s'applique, donc les stats ne portent QUE sur les
-- questions où la personne qui regarde a voté (celles dont elle voit déjà les résultats).
-- Aucune fuite possible : rien n'est compté qu'elle ne pourrait pas lire elle-même.
--
-- Pour le membre M, sur ces questions :
--   wins             questions où M fait partie d'un choix arrivé 1er (ex aequo compris,
--                    seul ou en binôme), de la plus récente à la plus ancienne ;
--   fans             qui vote pour M (M seul ou dans un binôme), M compris s'il vote pour soi ;
--   favorite_targets pour qui M vote (chaque membre d'un binôme compte), M compris ;
--   consensus        votes de M qui vont à un choix arrivé 1er, sur les questions à 2 votes
--                    ou plus (seul votant, on serait toujours « dans le consensus ») ;
--   self_votes       votes de M qui l'incluent ;
--   votes_cast       nombre de votes de M ; questions : nombre de questions prises en compte.
--
-- Les questions renvoyées (wins) sont forcément publiées : un vote n'existe que sur une
-- question publiée (cast_vote), et la RLS de `questions` s'applique aussi.
--
-- Erreurs (clés stables) : not_a_member, member_not_found

create function public.member_stats(p_member_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if private.current_member_id() is null then
    raise exception 'not_a_member' using errcode = '42501';
  end if;

  if not exists (select 1 from public.members m where m.id = p_member_id) then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  with
  -- Chaque vote visible, ramené à un « choix » (clé) et aux membres qu'il désigne.
  choices as (
    select v.question_id,
           v.voter_id,
           coalesce(v.pair_id::text, v.target_a::text || coalesce('|' || v.target_b::text, '')) as choice,
           case
             when v.pair_id is null then array_remove(array[v.target_a, v.target_b], null)
             else array[p.member_a, p.member_b]
           end as members
    from public.votes v
    left join public.question_pairs p on p.id = v.pair_id
  ),
  tallies as (
    select c.question_id, c.choice, c.members, count(*)::integer as votes
    from choices c
    group by c.question_id, c.choice, c.members
  ),
  ranked as (
    select t.*,
           rank() over (partition by t.question_id order by t.votes desc) as place,
           sum(t.votes) over (partition by t.question_id)::integer as total
    from tallies t
  ),
  winners as (
    select r.* from ranked r where r.place = 1
  ),
  mine as (
    select c.* from choices c where c.voter_id = p_member_id
  ),
  wins as (
    -- distinct on : M peut figurer dans deux binômes ex aequo à la 1re place.
    select distinct on (w.question_id)
           w.question_id, q.scheduled_date, q.text, w.votes, w.total
    from winners w
    join public.questions q on q.id = w.question_id
    where p_member_id = any (w.members)
    order by w.question_id
  ),
  fans as (
    select c.voter_id as member_id, count(*)::integer as votes
    from choices c
    where p_member_id = any (c.members)
    group by c.voter_id
  ),
  targets as (
    select t.member_id, count(*)::integer as votes
    from mine m
    cross join lateral unnest(m.members) as t(member_id)
    group by t.member_id
  ),
  consensus as (
    select count(*) filter (
             where exists (
               select 1 from winners w
               where w.question_id = m.question_id and w.choice = m.choice
             )
           )::integer as agreed,
           count(*)::integer as counted
    from mine m
    where (select count(*) from choices c where c.question_id = m.question_id) >= 2
  )
  select jsonb_build_object(
    'questions', (select count(distinct c.question_id)::integer from choices c),
    'votes_cast', (select count(*)::integer from mine),
    'self_votes', (select count(*)::integer from mine m where p_member_id = any (m.members)),
    'consensus', (select jsonb_build_object('agreed', s.agreed, 'counted', s.counted) from consensus s),
    'wins', coalesce(
      (select jsonb_agg(
                jsonb_build_object(
                  'question_id', w.question_id,
                  'scheduled_date', w.scheduled_date,
                  'text', w.text,
                  'votes', w.votes,
                  'total', w.total
                )
                order by w.scheduled_date desc
              )
       from wins w),
      '[]'::jsonb
    ),
    'fans', coalesce(
      (select jsonb_agg(jsonb_build_object('member_id', f.member_id, 'votes', f.votes)
                        order by f.votes desc, f.member_id)
       from fans f),
      '[]'::jsonb
    ),
    'favorite_targets', coalesce(
      (select jsonb_agg(jsonb_build_object('member_id', t.member_id, 'votes', t.votes)
                        order by t.votes desc, t.member_id)
       from targets t),
      '[]'::jsonb
    )
  )
  into v_result;

  return v_result;
end;
$$;

grant execute on function public.member_stats(uuid) to authenticated;
