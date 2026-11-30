-- Préparation d'une restauration (voir docs/RESTAURATION.md).
--
-- À exécuter sur un projet dont le schéma vient des migrations (supabase db push), juste avant
-- data.sql, dans la même transaction et avec `session_replication_role = replica` (triggers et
-- contraintes de clés étrangères désactivés pendant le chargement).
--
-- Vide ce que les migrations ou l'usage ont déjà inséré (banque de secours, groupe « 3e1i »,
-- ligne de réglages, comptes), pour que data.sql recharge exactement l'état sauvegardé.

truncate table
  public.member_photos,
  public.votes,
  public.question_pairs,
  public.push_subscriptions,
  public.questions,
  public.members,
  private.push_log,
  private.fallback_plan,
  private.fallback_bank,
  private.group_invitations,
  private.active_group,
  private.groups,
  private.settings;

-- Comptes et données d'auth (rechargés par data.sql). DELETE et non TRUNCATE : sur le cloud,
-- le rôle postgres n'est pas propriétaire des tables d'auth. Table par table, car en mode
-- replica les ON DELETE CASCADE ne s'appliquent pas.
do $$
declare
  r record;
begin
  for r in
    select c.relname
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth' and c.relkind = 'r' and c.relname <> 'schema_migrations'
  loop
    execute pg_catalog.format('delete from auth.%I', r.relname);
  end loop;
end
$$;
