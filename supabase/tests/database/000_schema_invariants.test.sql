-- Invariants globaux du schéma `public`, valables quelle que soit la migration.
-- Voir CLAUDE.md, section « Invariants à ne jamais casser ».
begin;

create extension if not exists pgtap with schema extensions;

select plan(7);

-- 1. Aucune table de public sans RLS.
select is_empty(
  $$
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not c.relrowsecurity
  $$,
  'toutes les tables de public ont la RLS activée'
);

-- 2. anon n'a aucun droit sur les tables / vues de public.
select is_empty(
  $$
    select table_name, privilege_type
    from information_schema.role_table_grants
    where table_schema = 'public'
      and grantee = 'anon'
  $$,
  'anon n''a aucun privilège sur les tables et vues de public'
);

-- 3. anon ne peut exécuter aucune fonction de public.
select is_empty(
  $$
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and has_function_privilege('anon', p.oid, 'execute')
  $$,
  'anon ne peut exécuter aucune fonction de public'
);

-- 4. Plusieurs groupes : toute table de données de public porte un group_id NOT NULL
-- (isolation garantie par la RLS et les clés étrangères composites). Exceptions : les tables
-- rattachées à un seul membre (le groupe vient du membre).
select is_empty(
  $$
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and c.relname not in ('push_subscriptions', 'member_photos')
      and not exists (
        select 1 from pg_attribute a
        where a.attrelid = c.oid and a.attname = 'group_id' and a.attnotnull and not a.attisdropped
      )
  $$,
  'toute table de public (hors tables rattachées à un membre) a un group_id NOT NULL'
);

-- 5 à 7. Les droits par défaut de la migration baseline s'appliquent bien
-- aux objets créés ensuite (on crée des objets jetables, annulés par le rollback).
create table public.__privileges_probe (id int);
create function public.__privileges_probe_fn() returns int language sql as 'select 1';

select is_empty(
  $$
    select grantee, privilege_type
    from information_schema.role_table_grants
    where table_schema = 'public'
      and table_name = '__privileges_probe'
      and grantee in ('anon', 'authenticated', 'service_role')
  $$,
  'une nouvelle table n''accorde aucun droit aux rôles d''API par défaut'
);

select ok(
  not has_function_privilege('anon', 'public.__privileges_probe_fn()', 'execute'),
  'une nouvelle fonction n''est pas exécutable par anon par défaut'
);

select ok(
  not has_function_privilege('authenticated', 'public.__privileges_probe_fn()', 'execute'),
  'une nouvelle fonction n''est pas exécutable par authenticated par défaut'
);

select * from finish();
rollback;
