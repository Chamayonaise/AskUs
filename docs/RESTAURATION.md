# Restaurer une sauvegarde

Le workflow **Sauvegarde** (`.github/workflows/backup.yml`) fait chaque nuit un dump de la base de prod. Il vérifie que les données se rechargent, puis publie un artefact chiffré `askus-AAAA-MM-JJ.tar.gz.age`, gardé 30 jours.

Le dépôt est public : l'artefact est chiffré avec [age](https://age-encryption.org) pour la clé publique inscrite dans le workflow. **Sans la clé privée** (`AGE-SECRET-KEY-1…`, gardée hors ligne par l'admin), la sauvegarde est inutilisable.

## 1. Récupérer et déchiffrer

1. GitHub → onglet **Actions** → workflow **Sauvegarde** → run du jour voulu → section **Artifacts** : télécharger l'archive (GitHub la livre dans un `.zip`).
2. Dans le dossier du projet (après `npm ci`) :

   ```bash
   unzip askus-AAAA-MM-JJ.zip
   node scripts/backup-crypt.mjs decrypt /chemin/vers/cle-privee askus-AAAA-MM-JJ.tar.gz.age askus.tar.gz
   mkdir restauration && tar xzf askus.tar.gz -C restauration
   # restauration/ contient roles.sql, schema.sql, data.sql.
   # On ne se sert que de data.sql : le schéma vient des migrations du dépôt. roles.sql et
   # schema.sql sont une roue de secours (guide officiel « Backup and restore » de Supabase).
   ```

   La CLI officielle marche aussi : `age -d -i cle-privee askus-AAAA-MM-JJ.tar.gz.age > askus.tar.gz`.

Ces fichiers contiennent les données personnelles du groupe (emails, comptes, votes). Il ne faut jamais les committer, et il faut les supprimer après usage.

## 2. Recharger les données

Il faut l'URL de connexion de la base cible : Dashboard Supabase → **Connect** → **Session pooler** (le mot de passe de la base est demandé). Il faut aussi `psql` (paquet `postgresql-client`). Si besoin, on peut passer par Docker : `docker run --rm -it -v "$PWD:/w" -w /w postgres:17 psql …`.

### Cas A : le projet existe toujours (données abîmées ou supprimées)

Cette commande remplace **toutes** les données (membres, questions, votes, comptes) par l'état de la sauvegarde. Le schéma ne bouge pas :

```bash
psql "$DB_URL" --single-transaction -v ON_ERROR_STOP=1 \
  -c 'set session_replication_role = replica' \
  -f scripts/restore-prepare.sql \
  -f restauration/data.sql
```

En cas d'erreur, rien n'est modifié : tout se fait dans une seule transaction.

### Cas B : nouveau projet Supabase (projet perdu)

1. Créer le projet (offre gratuite, région `eu-central-1`), puis noter sa référence et son mot de passe.
2. Remplacer l'ancienne référence `xpdhttthhbnmedkkepyv` dans `.github/workflows/ci.yml`, `.github/workflows/backup.yml` et `vercel.json` (Content-Security-Policy). Mettre aussi à jour le secret GitHub `SUPABASE_DB_PASSWORD`, et `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` sur Vercel.
3. Appliquer le schéma par la CI (push sur `main`), ou à la main : `npx supabase db push --remote=<nouvelle-ref> --password '<mdp>'`.
4. Recharger les données avec la commande du cas A, sur l'URL du nouveau projet.
   La sauvegarde contient l'URL des Edge Functions de l'ancien projet. Il faut la corriger :

   ```sql
   update private.settings s
      set functions_url = 'https://<nouvelle-ref>.supabase.co/functions/v1'
    where s.id;
   ```

5. Refaire la configuration manuelle du Dashboard et des services :
   - provider Google (et l'URL de redirection dans Google Cloud) ;
   - Site URL et URL de redirection de l'auth ;
   - hook `private.before_user_created_hook` ;
   - secrets VAPID des Edge Functions et déploiement de `send-daily-push`.

## Vérifier

```sql
select name from private.groups;
select count(*) from public.members;
select max(scheduled_date) from public.questions where not is_fallback;
select count(*) from auth.users;
```

Puis se connecter à l'app. Les sessions sauvegardées sont restaurées aussi, mais en cas de doute, chacun se reconnecte simplement avec Google.
