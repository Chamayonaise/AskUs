-- Phase 4 : résultats en temps réel.
-- Les nouveaux votes sont diffusés par Supabase Realtime (postgres_changes). Realtime
-- applique la RLS de `votes` avec le JWT de chaque abonné : un membre ne reçoit les votes
-- d'une question qu'après y avoir voté (politique votes_select_after_voting).
alter publication supabase_realtime add table public.votes;
