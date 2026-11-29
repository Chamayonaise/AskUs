# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Contexte

Ask Us est une app web privée (PWA) créée pour un seul groupe d'amis (moins de 20 personnes). Chaque jour, une question personnalisée est posée (« Qui est le plus susceptible de… ? »). Chacun vote pour une personne ou un binôme, puis découvre les votes de tout le monde. Les membres programment eux-mêmes les questions des jours suivants.

- **Usage :** perso, entre amis, sur mobile. L'interface est en **français**. Les identifiants du code et le SQL sont en anglais.
- **Coût : 0 €.** Uniquement des offres gratuites (Supabase Free, Vercel Hobby, GitHub Actions). Ne jamais introduire un service ou une fonctionnalité qui exige un plan payant ou une carte bancaire.
- **Développé entièrement avec Claude Code.** La complexité technique n'est pas un frein. Préférer la solution robuste et sécurisée au raccourci simple.
- **L'utilisateur communique en français.** Lui répondre en français.

## Source de vérité

`ARCHITECTURE.md` décrit les règles métier, la stack, le schéma de données, les politiques RLS, la gestion du temps et la roadmap. **Le lire avant toute tâche non triviale.** Si une décision s'en écarte, mettre à jour `ARCHITECTURE.md` dans la même modification.

## Invariants à ne jamais casser

Ces règles traversent plusieurs couches (SQL, RPC, front). Il est facile de les violer par accident :

- **La confidentialité repose sur la RLS de Postgres, jamais sur le front.** Les questions futures ne sont visibles que par leur auteur, et les votes d'une question seulement après y avoir voté. Toute nouvelle table, vue ou RPC doit préserver ces règles, et les tests pgTAP doivent le prouver.
- **Les écritures sensibles passent par des RPC** (`cast_vote`, `create_question`), pas par des `insert` directs depuis le client.
- **Le « jour » est décidé par la base** via `today_paris()` (fuseau `Europe/Paris`). Le front ne s'appuie jamais sur l'horloge du téléphone pour savoir quelle est la question du jour.
- **Les binômes libres sont stockés sous forme canonique** (`target_a < target_b`).
- **Rien n'est accessible par défaut : chaque migration écrit ses droits.** La migration `baseline_privileges` retire tous les droits par défaut (tables, séquences, fonctions) à `anon`, `authenticated`, `service_role` et `PUBLIC`, en local comme en prod. Chaque nouvelle table fait donc `enable row level security` + les `grant` nécessaires à `authenticated` (jamais `anon`) ; chaque fonction appelable depuis le front reçoit `grant execute ... to authenticated` ; une Edge Function qui utilise `service_role` a besoin de `grant` explicites elle aussi. Le test `supabase/tests/database/000_schema_invariants.test.sql` vérifie ces règles.
- **Les migrations sont la seule façon de modifier le schéma.** Après chaque migration, regénérer `src/lib/database.types.ts`, qui ne doit jamais être édité à la main.

## Commandes

Prérequis : Node ≥ 24, Docker (pour la stack Supabase locale). La CLI Supabase est une dépendance npm (`npx supabase …`), pas d'installation globale.

```bash
npm run dev            # front sur http://localhost:5173 (nécessite .env.local, voir .env.example)
npm run check          # lint + format:check + typecheck + tests (à lancer avant de rendre la main)
npm run lint           # oxlint (warnings = erreurs)
npm run typecheck      # tsc -b (TypeScript 7, strict + noUncheckedIndexedAccess)
npm run format         # prettier --write
npm run test           # vitest run
npx vitest run src/lib/env.test.ts   # un seul fichier
npx vitest run -t "nom du test"      # un seul test

npm run db:start       # stack Supabase locale (Docker) ; affiche URL et clé publishable
npm run db:new <nom>   # nouvelle migration dans supabase/migrations
npm run db:reset       # rejoue toutes les migrations + seed.sql
npm run db:test        # tests pgTAP (supabase/tests/database/*.test.sql)
npm run db:lint        # plpgsql_check (schémas public et private)
npm run db:advisors    # advisors Supabase sécurité + performance (échoue dès un warning)
npm run db:types       # regénère src/lib/database.types.ts (après chaque migration)
```

La CI (`.github/workflows/ci.yml`) lance tout cela et échoue si `database.types.ts` n'est pas à jour avec les migrations.

## Repères techniques

- Les versions sont récentes et certaines API diffèrent de ce qu'on trouve dans beaucoup d'exemples : **TypeScript 7**, **Vite 8**, **React Router 8** (import depuis `react-router`), **Zod 4** (`z.url()`, etc.), **Tailwind 4** (config dans `src/index.css`, pas de `tailwind.config`), **oxlint** au lieu d'ESLint. Vérifier l'API installée dans `node_modules` plutôt que de se fier à sa mémoire.
- **shadcn/ui** : style `base-nova`, basé sur **Base UI** (`@base-ui/react`), pas Radix. Ajouter un composant : `npx shadcn@latest add <nom>` (dans `src/components/ui/`). `cn()` vient du paquet `cn` (remplace clsx + tailwind-merge), réexporté par `@/lib/utils`.
- Configuration Supabase locale : `supabase/config.jsonc` (et non `config.toml`).
- Variables d'environnement front validées par Zod dans `src/lib/env.ts` ; la clé utilisée est la **clé publishable** (`sb_publishable_…`), pas l'ancienne clé anon.
- Alias d'import `@/` → `src/`.

## Base de données : conventions

- **Fonctions internes dans le schéma `private`** (non exposé par l'API) : helpers RLS (`private.current_member_id()`, `private.today_paris()`, `private.has_voted()`, `private.is_admin()`), triggers, hook d'auth, tâches planifiées. Le schéma `public` ne contient que les tables et les RPC destinées au front.
- **Toute fonction `security definer` a `set search_path = ''`** et qualifie tout (`public.members`, `private.today_paris()`, `pg_catalog.now()`). Conséquence : ne pas utiliser de type ou d'opérateur d'extension non qualifié (c'est pour ça que l'email est en `text` minuscule et pas en `citext`).
- **Erreurs des RPC** : `raise exception '<clé_stable>' using errcode = '...'`. Les clés existantes et leurs codes sont listés dans `ARCHITECTURE.md` §5.4 ; le front les traduit. En ajouter une = mettre à jour ce tableau.
- **Tests pgTAP** : chaque fichier `supabase/tests/database/NNN_*.test.sql` commence par `begin; \ir ../fixtures/setup.psql` et finit par `rollback;`. Le fixture crée des personnages (alice admin, bob, chloe, david jamais connecté, mallory compte non membre) et des questions relatives à aujourd'hui (`past2`, `past1`, `today`, `fixed`, `future`). Helpers : `tests.login_as('bob')`, `tests.login_anon()`, `tests.logout()` (retour à postgres, sans RLS), `tests.m('bob')`, `tests.q('today')`, `tests.pair('alice+bob')`. Toute nouvelle règle d'accès doit avoir un test qui échoue si on retire la règle.
- `seed.sql` = données de dev **locales** uniquement (6 membres `@askus.local`, quelques jours d'historique). En local, on peut s'inscrire avec un de ces emails : le hook l'accepte et lie le compte. La banque de secours, elle, est dans une migration (présente en prod).

## État du projet

Phases 1 (fondations) et 2 (schéma et sécurité) terminées : tables, RLS, RPC, hook de liste blanche, banque de secours, 107 tests pgTAP. Prochaine étape : phase 3, authentification Google côté front (`ARCHITECTURE.md` §13).

Le projet Supabase de prod existe déjà (ref `xpdhttthhbnmedkkepyv`, accessible via le MCP Supabase), mais n'est pas encore lié au repo ni migré. **Ne jamais y appliquer de migration via le MCP** : la prod ne reçoit que les migrations du repo, via `supabase db push` (§11). Une fois migrée, il faudra aussi activer le hook `private.before_user_created_hook` dans le Dashboard (Authentication → Hooks).
