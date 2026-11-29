-- Diffusion Realtime : seule la table votes est publiée.
begin;
\ir ../fixtures/setup.psql

select plan(2);

select ok(
  exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'votes'
  ),
  'les votes sont diffusés par Realtime'
);

select is(
  (select array_agg(tablename::text order by tablename) from pg_publication_tables
   where pubname = 'supabase_realtime' and schemaname = 'public'),
  array['votes'],
  'aucune autre table de public n''est diffusée (tout ajout doit être volontaire)'
);

select * from finish();
rollback;
