-- Phase 6 : création de questions.
--
-- current_day()          : le jour de référence (Europe/Paris) pour le calendrier de création.
--                          Le front ne doit jamais se fier à l'horloge du téléphone.
-- my_upcoming_questions(): mes questions programmées (pas encore publiées), pour les corriger
--                          ou les supprimer. Fonction SECURITY INVOKER : la RLS de questions
--                          s'applique (on ne voit de toute façon que ses propres questions futures).

create function public.current_day()
returns date
language sql
stable
set search_path = ''
as $$
  select private.today_paris()
$$;

grant execute on function public.current_day() to authenticated;

create function public.my_upcoming_questions()
returns setof public.questions
language sql
stable
set search_path = ''
as $$
  select q.*
  from public.questions q
  where q.author_id = private.current_member_id()
    and q.scheduled_date > private.today_paris()
  order by q.scheduled_date
$$;

grant execute on function public.my_upcoming_questions() to authenticated;
