# Ask Us — Architecture

> Application web (PWA) privée pour un groupe d'amis : chaque jour une question, on vote pour une personne (ou un binôme), puis on découvre les votes de tout le monde.

## 0. Contexte et principes

- **Développement assisté par Claude Code.** La complexité technique n'est pas un frein : on privilégie les solutions **robustes et sécurisées** (sécurité au niveau de la base, types générés, tests automatisés, CI) plutôt que les raccourcis « simples ».
- **Coût : 0 €.** Uniquement des offres gratuites (Supabase Free, Vercel Hobby, GitHub).
- **Pas de serveur à maintenir.** Le front parle directement à Supabase ; toute la logique de sécurité vit dans Postgres (RLS + fonctions SQL).
- **Un seul groupe, < 20 personnes.** Pas de multi-tenant. Le volume de données est négligeable (~7 000 votes/an).

---

## 1. Règles métier

| Sujet              | Règle                                                                                                                                                                                                                         |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accès              | Connexion **Google** uniquement. Seuls les emails présents dans la liste blanche `members` peuvent entrer.                                                                                                                    |
| Question du jour   | Une question par jour, qui change à **minuit heure de Paris** (`Europe/Paris`).                                                                                                                                               |
| Types de questions | `single` : choisir 1 personne · `pair_free` : choisir librement 2 personnes · `pair_fixed` : choisir parmi des binômes définis par l'auteur.                                                                                  |
| Vote               | 1 vote par personne et par question, **définitif** (pas de modification). **Voter pour soi est autorisé.** L'auteur d'une question **peut voter** sur sa propre question.                                                     |
| Résultats          | Visibles **uniquement après avoir voté**. Votes **nominatifs** : on voit qui a voté pour qui.                                                                                                                                 |
| Jours passés       | On peut consulter l'historique et **voter sur une question passée** si on l'a ratée (même règle : voter pour voir).                                                                                                           |
| Création           | Tout membre peut programmer une question pour une date **future et libre**. Avant le jour J, **seul l'auteur** la voit.                                                                                                       |
| Auteur             | **L'auteur de chaque question est affiché** (« Question de Léa »), dès sa publication : pendant le vote, avec les résultats et dans l'historique. Les questions de la banque de secours sont signalées « Question surprise ». |
| Jour sans question | Une question est tirée au hasard dans une **banque de secours** (questions génériques non encore utilisées).                                                                                                                  |
| Notifications      | Notification push quotidienne « Nouvelle question ! » vers 9 h (heure de Paris).                                                                                                                                              |
| Candidats          | Tous les membres apparaissent comme choix possibles, même ceux qui ne se sont jamais connectés.                                                                                                                               |

---

## 2. Stack technique

| Couche            | Choix                                                                                        | Rôle                                                                     |
| ----------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Front             | **React 19 + Vite + TypeScript (strict)**                                                    | SPA                                                                      |
| Routing           | **React Router**                                                                             | Pages                                                                    |
| Données serveur   | **TanStack Query** + `supabase-js`                                                           | Cache, mises à jour optimistes, invalidation                             |
| Temps réel        | **Supabase Realtime** (postgres_changes)                                                     | Résultats qui s'actualisent en direct quand quelqu'un vote               |
| UI                | **Tailwind CSS v4** + **shadcn/ui** + **Motion** (ex Framer Motion)                          | Design mobile-first, animation de révélation des résultats               |
| Formulaires       | **React Hook Form + Zod**                                                                    | Création de questions                                                    |
| PWA               | **vite-plugin-pwa** (mode `injectManifest`, service worker custom)                           | Installation sur l'écran d'accueil, cache hors ligne, réception des push |
| Backend           | **Supabase** (Postgres 17, Auth, RLS, RPC, Edge Functions, `pg_cron`, `pg_net`, Vault)       | Données, sécurité, tâches planifiées                                     |
| Push              | **Web Push / VAPID** via `npm:web-push` dans une Edge Function Deno                          | Notifications quotidiennes                                               |
| Types             | `supabase gen types typescript`                                                              | Types TS générés depuis le schéma SQL                                    |
| Tests             | **pgTAP** (RLS et fonctions SQL), **Vitest** + Testing Library (front), **Playwright** (E2E) | Qualité                                                                  |
| CI/CD             | **GitHub Actions** + déploiement **Vercel**                                                  | Lint, tests, migrations, déploiement                                     |
| Hébergement front | **Vercel Hobby** (ou Cloudflare Pages)                                                       | Gratuit, preview par branche                                             |

### Pourquoi Supabase plutôt que Firebase

- Données **relationnelles** (membres ↔ questions ↔ votes) : SQL est l'outil naturel.
- **RLS** : les règles d'accès les plus délicates (questions futures cachées, résultats après vote) sont garanties par la base, pas par le front.
- Sur Firebase, les **fonctions planifiées exigent le plan Blaze** (carte bancaire). Sur Supabase, `pg_cron` et les Edge Functions sont gratuits.

---

## 3. Vue d'ensemble

```
┌─────────────────────────────┐            ┌──────────────────────────────────────────┐
│  Téléphone — PWA React      │            │  Supabase                                │
│                             │   HTTPS    │                                          │
│  TanStack Query ── supabase-js ─────────▶│  Auth (Google OAuth + hook liste blanche)│
│  Realtime (WebSocket) ◀────────────────── │  Postgres                                │
│                             │            │   ├─ tables + RLS                         │
│  Service Worker             │            │   ├─ RPC (cast_vote, create_question…)    │
│   ├─ cache offline          │            │   └─ pg_cron (toutes les heures)          │
│   └─ réception push ◀───┐   │            │         │ pg_net (HTTP)                   │
└─────────────────────────┼───┘            │         ▼                                 │
         hébergé sur Vercel                │  Edge Function `send-daily-push`          │
                          └──── Web Push ──┤   (web-push + clés VAPID)                 │
                         (FCM / APNs / …)  └──────────────────────────────────────────┘
```

---

## 4. Modèle de données

> **Le SQL de référence est dans `supabase/migrations/`** (`*_core_schema.sql` pour les tables). Ce chapitre résume le modèle et les choix ; en cas de doute, les migrations font foi.

| Table                | Colonnes clés                                                                                              | Contraintes notables                                                                                                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `members`            | `id`, `user_id` → `auth.users` (lié à la 1re connexion), `email`, `display_name`, `avatar_url`, `is_admin` | Liste blanche **et** candidats. `email` en `text` **normalisé en minuscules** (contrainte + trigger) ; `display_name` 1-40 caractères ; `avatar_url` en `https://` uniquement. |
| `questions`          | `id`, `text`, `kind` (`single`/`pair_free`/`pair_fixed`), `author_id`, `scheduled_date`, `is_fallback`     | `text` 5-280 caractères ; `scheduled_date` unique (NULL = banque de secours non utilisée) ; auteur obligatoire sauf banque de secours ; banque de secours jamais `pair_fixed`. |
| `question_pairs`     | `question_id`, `member_a`, `member_b`                                                                      | Forme canonique `member_a < member_b`, binôme unique par question.                                                                                                             |
| `votes`              | `question_id`, `voter_id`, `target_a`, `target_b`, `pair_id`                                               | Unique `(question_id, voter_id)` ; forme du vote vérifiée par contrainte + trigger (voir ci-dessous).                                                                          |
| `push_subscriptions` | `member_id`, `endpoint`, `p256dh`, `auth`, `user_agent`                                                    | `endpoint` unique, en `https://`.                                                                                                                                              |

Choix d'implémentation :

- **Pas de `citext`** : avec `set search_path = ''` (obligatoire dans les fonctions `security definer`), l'opérateur `=` de citext n'est pas trouvé et la comparaison retomberait silencieusement sur `text = text`, sensible à la casse. On stocke donc l'email en minuscules.
- **L'historique est immuable** : `questions.author_id`, les cibles des votes et les membres des binômes référencent `members` sans cascade. Un membre qui a posé une question ou reçu un vote ne peut pas être supprimé (la désactivation viendra avec l'admin, phase 7). Les votes d'un membre supprimé partent avec lui (`voter_id on delete cascade`).
- **Banque de secours** : versionnée dans une migration (`*_fallback_bank.sql`, 40 questions de départ), donc présente en local comme en prod.

**Cohérence vote ↔ type de question** : vérifiée dans la RPC `cast_vote` (et doublée d'un trigger) :

| kind         | target_a | target_b     | pair_id                            |
| ------------ | -------- | ------------ | ---------------------------------- |
| `single`     | requis   | NULL         | NULL                               |
| `pair_free`  | requis   | requis (≠ a) | NULL                               |
| `pair_fixed` | NULL     | NULL         | requis (appartenant à la question) |

`pair_free` est stocké sous forme canonique (`a < b`) pour que « A + B » et « B + A » soient agrégés ensemble.

---

## 5. Sécurité

### 5.1 Authentification et liste blanche

1. Connexion via **Google OAuth** (Supabase Auth). Scopes de base `email profile` : pas de vérification Google nécessaire.
2. **Auth Hook « Before User Created »** : fonction Postgres `private.before_user_created_hook(event jsonb)`. Elle refuse la création du compte (HTTP 403, « Cette adresse n'est pas invitée dans Ask Us. ») si l'email n'est pas dans `members`. Un inconnu ne peut donc même pas créer de session. Activation : `supabase/config.jsonc` en local ; **Dashboard → Authentication → Hooks** en prod.
3. Trigger `after insert on auth.users` : renseigne `members.user_id` (et l'avatar Google si absent) à partir de l'email. Trigger `before insert or update on members` : normalise l'email et lie un compte déjà existant (un membre ajouté après coup est lié automatiquement ; le `user_id` fourni par le client est toujours ignoré).

### 5.2 Fonctions utilitaires (schéma `private`)

Les helpers internes vivent dans un schéma **`private`, non exposé par l'API** (`api.schemas = ["public"]`). `authenticated` y a `USAGE` et `EXECUTE` uniquement parce que les politiques RLS les appellent.

| Fonction                          | Rôle                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| `private.today_paris()`           | Le « jour » de référence de toute l'app : `(now() at time zone 'Europe/Paris')::date`.      |
| `private.current_member_id()`     | `members.id` de l'utilisateur connecté, ou NULL (`security definer`).                       |
| `private.is_admin()`              | L'utilisateur connecté est-il admin (`security definer`).                                   |
| `private.has_voted(question_id)`  | A-t-il voté sur cette question. `security definer` pour lire `votes` sans récursion RLS.    |
| `private.assign_daily_question()` | Garantit une question pour aujourd'hui (banque de secours si besoin), idempotente. Voir §6. |
| `private.validate_vote()`         | Trigger de cohérence vote ↔ type de question.                                               |

### 5.3 Politiques RLS

RLS activé sur **toutes** les tables. Aucun accès pour le rôle `anon`.

| Table                | SELECT                                                                                                                                            | INSERT / UPDATE / DELETE                                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `members`            | tout membre                                                                                                                                       | INSERT / DELETE : admin. UPDATE : soi-même ou admin, colonnes `display_name` et `avatar_url` uniquement.                                                                     |
| `questions`          | `scheduled_date <= today_paris()` **ou** `author_id = current_member_id()` (la banque de secours non utilisée reste invisible, sauf pour l'admin) | INSERT via la RPC `create_question`. Tant que `scheduled_date > today_paris()`, l'auteur peut **corriger le texte** (seule colonne modifiable) ou **supprimer** sa question. |
| `question_pairs`     | si la question parente est visible                                                                                                                | via `create_question`                                                                                                                                                        |
| `votes`              | `has_voted(question_id)` : je ne vois les votes d'une question qu'après y avoir voté                                                              | interdit en direct : via la RPC `cast_vote`. Ni UPDATE ni DELETE                                                                                                             |
| `push_subscriptions` | les miennes                                                                                                                                       | les miennes                                                                                                                                                                  |

> **Auteur visible** : une fois la question publiée, `author_id` est lisible par tous les membres. Le front fait la jointure `questions → members` pour afficher le nom et l'avatar de l'auteur (« Question surprise » si `is_fallback`).

### 5.4 RPC (fonctions appelées par le front)

| Fonction                                                 | Rôle                                                                                                                                                   |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `get_today_question()`                                   | Renvoie la question du jour ; si aucune n'est assignée, **assigne la banque de secours de façon idempotente** (filet de sécurité si le cron a échoué). |
| `cast_vote(question_id, target_a?, target_b?, pair_id?)` | Vérifie : question publiée (`<= today_paris()`), cohérence avec `kind`, membres valides, ordre canonique ; puis insère.                                |
| `create_question(text, kind, scheduled_date, pairs?)`    | Vérifie : date `> today_paris()` et libre, paires valides si `pair_fixed` ; insère question + paires dans une transaction.                             |
| `taken_dates(from, to)`                                  | Renvoie **uniquement les dates déjà prises** (sans contenu) pour griser le calendrier de création.                                                     |
| `get_history(limit, before)`                             | Liste paginée des questions passées avec un booléen `has_voted` et le nombre de votants.                                                               |

Toutes les RPC sont `security definer` avec `set search_path = ''` et vérifient `current_member_id() is not null`.

`get_today_question()` et `get_history()` renvoient le type composite `question_summary` : la question + `author_name`, `author_avatar_url`, `has_voted` et `voter_count`. `create_question` attend les binômes sous la forme `[{"member_a": uuid, "member_b": uuid}, …]` (2 à 20, ordre indifférent).

**Erreurs** : le `message` de l'exception est une clé stable, traduite côté front.

| Clé                  | Code SQL | Quand                                                                        |
| -------------------- | -------- | ---------------------------------------------------------------------------- |
| `not_a_member`       | `42501`  | Utilisateur connecté mais absent de `members`.                               |
| `question_not_found` | `P0002`  | Question inexistante **ou pas encore publiée** (même erreur : pas de fuite). |
| `invalid_vote`       | `22023`  | Vote incohérent avec le type de question, cible inconnue.                    |
| `already_voted`      | `23505`  | Deuxième vote sur la même question.                                          |
| `invalid_date`       | `22023`  | Date de création absente, passée ou égale à aujourd'hui.                     |
| `date_taken`         | `23505`  | Date déjà prise.                                                             |
| `invalid_text`       | `22023`  | Texte hors 5-280 caractères.                                                 |
| `invalid_pairs`      | `22023`  | Binômes invalides ou fournis pour un type autre que `pair_fixed`.            |
| `invalid_range`      | `22023`  | Plage de `taken_dates` invalide ou supérieure à un an.                       |

---

## 6. Gestion du temps

- **Source de vérité : la base**, via `today_paris()`. Le front n'utilise jamais l'horloge du téléphone pour décider quelle question est « la question du jour ».
- `pg_cron` fonctionne en **UTC**. Pour gérer proprement les passages heure d'été / heure d'hiver, on planifie **un job toutes les heures** qui teste l'heure locale de Paris :

```sql
select cron.schedule('hourly-tick', '0 * * * *', $$ select public.hourly_tick() $$);
```

```sql
-- hourly_tick() :
--   heure Paris = 0 → assign_daily_question()   (banque de secours si besoin)
--   heure Paris = 9 → appel HTTP (pg_net) de l'Edge Function send-daily-push
```

- `assign_daily_question()` est **idempotente** : elle ne fait rien si une question existe déjà pour `today_paris()`. Tirage : `where is_fallback and scheduled_date is null order by random() limit 1`.
- Si la banque de secours est vide, la journée reste sans question et l'admin est alerté (via la notification push).

---

## 7. Notifications push

1. **Abonnement (front)** : après la connexion, un bouton « Activer les notifications » appelle `Notification.requestPermission()`, puis `pushManager.subscribe({ applicationServerKey: VAPID_PUBLIC_KEY })`, et enregistre l'abonnement dans `push_subscriptions`.
2. **Envoi** : `hourly_tick()` à 9 h appelle l'Edge Function `send-daily-push` via `pg_net`, avec un **secret partagé** stocké dans **Supabase Vault** et vérifié par la fonction.
3. **Edge Function** (Deno + `npm:web-push`) : lit les abonnements avec la service role, envoie le message et **supprime les abonnements expirés** (réponses HTTP 404/410).
4. **Service worker** : `push` → `showNotification()` ; `notificationclick` → ouvre/focalise l'app sur `/`.
5. Évolutions possibles : rappel le soir pour ceux qui n'ont pas voté, notification quand une de tes questions est publiée.

> ⚠️ **iOS** : les push web ne fonctionnent que si la PWA est **ajoutée à l'écran d'accueil** (iOS ≥ 16.4). L'app affiche un tutoriel d'installation sur iPhone. Sur Android/desktop, ça fonctionne directement.

---

## 8. Frontend

### 8.1 Écrans

| Route         | Contenu                                                                                                                                                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/login`      | Bouton « Se connecter avec Google ». Message clair si l'email n'est pas autorisé.                                                                                                                                                                |
| `/`           | Question du jour avec son **auteur** (nom et avatar). **Avant le vote** : grille d'avatars (ou de binômes), sélection, confirmation. **Après** : animation de révélation, classement, détail « qui a voté pour qui », mise à jour en temps réel. |
| `/historique` | Liste paginée (scroll infini) des jours passés, avec l'auteur de chaque question et un badge « À voter » si pas encore voté.                                                                                                                     |
| `/q/:date`    | Une question passée, même logique que `/`.                                                                                                                                                                                                       |
| `/creer`      | Formulaire : texte, type, sélection des binômes (`pair_fixed`), calendrier avec les dates prises grisées. En dessous : **mes questions programmées** (modifiables jusqu'au jour J).                                                              |
| `/profil`     | Mon avatar, notifications on/off, installation de la PWA. Plus tard : stats perso.                                                                                                                                                               |
| `/admin`      | (admin) Gestion des membres / emails autorisés, banque de secours (CRUD, import en masse), vue du calendrier.                                                                                                                                    |

### 8.2 Données et état

- **TanStack Query** pour toutes les lectures, avec des query keys par domaine (`['question', date]`, `['votes', questionId]`, `['history']`…).
- **Vote optimiste** : on bascule immédiatement sur l'écran résultats, avec rollback si la RPC échoue.
- **Realtime** : une fois qu'on a voté, abonnement `postgres_changes` sur `votes` filtré par `question_id` (Realtime respecte la RLS), ce qui invalide la query des résultats.
- **Agrégation des résultats côté client** : avec < 20 votes, c'est trivial et ça évite une couche SQL en plus. Fonction pure `computeResults(question, votes, pairs)` testée unitairement.
- **Auth** : `AuthProvider` basé sur `supabase.auth.onAuthStateChange`, routes protégées par un `RequireMember`.

### 8.3 PWA

- Manifest (nom, icônes, `display: standalone`, couleurs).
- Service worker custom (`injectManifest`) : précache de l'app shell, stratégie `NetworkFirst` pour l'API, gestion des événements push.
- Invite d'installation (`beforeinstallprompt` sur Android, tutoriel sur iOS).

---

## 9. Structure du repo

```
AskUs/
├─ ARCHITECTURE.md
├─ CLAUDE.md                     # conventions pour Claude Code
├─ package.json
├─ vite.config.ts
├─ index.html
├─ public/                       # icônes PWA, manifest assets
├─ src/
│  ├─ main.tsx
│  ├─ app/                       # router, providers (Query, Auth, Theme)
│  ├─ lib/
│  │  ├─ supabase.ts             # client typé
│  │  ├─ database.types.ts       # GÉNÉRÉ (supabase gen types)
│  │  └─ results.ts              # computeResults() — logique pure
│  ├─ features/
│  │  ├─ auth/
│  │  ├─ today/
│  │  ├─ history/
│  │  ├─ create/
│  │  ├─ admin/
│  │  └─ push/
│  ├─ components/ui/             # shadcn/ui
│  └─ sw.ts                      # service worker
├─ supabase/
│  ├─ config.jsonc
│  ├─ migrations/                # schéma versionné (SQL)
│  ├─ seed.sql                   # données de dev locales (membres, historique)
│  ├─ tests/                     # pgTAP : database/*.test.sql + fixtures/setup.psql
│  └─ functions/
│     └─ send-daily-push/index.ts
├─ e2e/                          # Playwright
└─ .github/workflows/
   ├─ ci.yml                     # lint, typecheck, vitest, pgTAP (supabase start), playwright
   └─ backup.yml                 # pg_dump hebdomadaire → artefact / repo privé
```

---

## 10. Qualité et tests

| Niveau          | Outil                                          | Ce qu'on teste en priorité                                                                                                                                                                                                                                                         |
| --------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base de données | **pgTAP** (`supabase test db`)                 | Un non-membre ne voit rien. On ne voit pas une question future d'un autre. On ne voit pas les votes avant d'avoir voté. Double vote impossible. Vote incohérent avec le type refusé. Création à une date prise ou passée refusée. Assignation de la banque de secours idempotente. |
| Logique front   | **Vitest**                                     | `computeResults` (single, pair_free canonique, pair_fixed, égalités), helpers de date.                                                                                                                                                                                             |
| Composants      | **Testing Library**                            | Flux vote → résultats, formulaire de création.                                                                                                                                                                                                                                     |
| E2E             | **Playwright** contre la stack Supabase locale | Parcours complet avec 2 utilisateurs de test.                                                                                                                                                                                                                                      |
| Statique        | oxlint, Prettier, `tsc -b` (TypeScript 7)      | —                                                                                                                                                                                                                                                                                  |

**Les tests RLS sont le filet de sécurité principal** : toute la confidentialité repose sur eux.

---

## 11. Environnements et déploiement

| Environnement | Backend                                                                                                          | Front                                                     |
| ------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Local         | `supabase start` (Docker), auth Google remplacée par des utilisateurs seed (email/mot de passe local)            | `vite dev`                                                |
| Production    | Projet Supabase Free « Ask Us Coloc » (ref `xpdhttthhbnmedkkepyv`, région `eu-central-1` Francfort, Postgres 17) | Vercel (déploiement auto sur `main`, previews sur les PR) |

- **Migrations** : écrites en local (`supabase migration new`), testées, puis appliquées en prod par la CI (`supabase db push`) au merge sur `main`.
- **Secrets** : `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (clé `sb_publishable_…`), `VITE_VAPID_PUBLIC_KEY` (front, publics) ; `VAPID_PRIVATE_KEY` et le secret du cron dans les secrets Edge Functions / Vault ; `SUPABASE_ACCESS_TOKEN` et `SUPABASE_DB_PASSWORD` dans les secrets GitHub.
- **Google OAuth** : client OAuth créé dans Google Cloud Console, avec en redirect URI le callback Supabase.

---

## 12. Limites du gratuit et risques

| Risque                                                            | Impact                             | Parade                                                                    |
| ----------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------- |
| Projet Supabase Free **mis en pause après 7 jours sans activité** | App indisponible                   | Usage quotidien = pas de pause. En plus, un ping hebdo via GitHub Action. |
| Pas de restauration à un instant donné en Free                    | Perte de données                   | `pg_dump` hebdomadaire via GitHub Action.                                 |
| 500 Mo de DB, 2 projets max                                       | Aucun (quelques Mo/an)             | —                                                                         |
| Push iOS limités                                                  | Certains ne reçoivent pas la notif | Tutoriel d'installation PWA, fallback via le groupe de discussion.        |
| Banque de secours épuisée                                         | Jour sans question                 | Alerte admin quand il reste < 7 questions.                                |

---

## 13. Roadmap

1. ✅ **Fondations** : init Vite/React/TS/Tailwind, Supabase local, CLAUDE.md, CI de base, migration « baseline » des droits par défaut + tests pgTAP des invariants globaux.
2. ✅ **Schéma et sécurité** : migrations (tables, RLS, fonctions, hook d'auth, banque de secours) + tests pgTAP.
3. **Auth** : Google OAuth, liste blanche, `RequireMember`.
4. **Question du jour** : affichage, vote (3 types), résultats + Realtime.
5. **Historique** : liste paginée, vote rattrapé.
6. **Création** : formulaire, calendrier, mes questions programmées.
7. **Automatisation** : `pg_cron`, banque de secours, admin.
8. **PWA et push** : manifest, service worker, VAPID, Edge Function.
9. **Production** : projet Supabase prod, Vercel, Google OAuth prod, backups.
10. **Bonus** : stats perso (« choisi 12 fois »), réactions/commentaires sur les résultats, badges.

---

## 14. Décisions validées

- [x] Questions passées : il faut **voter pour voir les résultats**, comme pour la question du jour.
- [x] Notification quotidienne à **9 h** (heure de Paris).
- [x] L'auteur d'une question **peut voter** sur sa propre question.
- [x] L'**auteur de chaque question est visible** par tous dès sa publication.
