-- Baseline : moindre privilège par défaut.
--
-- Sans cette migration :
--   - la stack locale (`supabase start`) donne TOUS les droits à anon, authenticated
--     et service_role sur chaque nouvelle table, séquence et fonction de `public` ;
--   - le projet cloud donne encore TRUNCATE/REFERENCES/TRIGGER/MAINTAIN à anon et
--     authenticated sur les nouvelles tables, et EXECUTE à PUBLIC sur les nouvelles
--     fonctions (privilège global de Postgres, qu'un réglage par schéma ne peut pas retirer).
--
-- Après cette migration, local et cloud se comportent pareil : un objet créé par une
-- migration n'est accessible à aucun rôle d'API tant qu'un `grant` explicite ne le permet pas.
-- Chaque migration suivante doit donc écrire ses `grant` (et `enable row level security`).

-- Tables et vues
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;

-- Séquences
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;

-- Fonctions : le droit EXECUTE accordé à PUBLIC est un défaut global,
-- il faut donc le retirer au niveau global (sans `in schema`).
alter default privileges for role postgres
  revoke execute on functions from public;

alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated, service_role;
