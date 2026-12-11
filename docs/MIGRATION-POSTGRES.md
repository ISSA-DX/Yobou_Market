# Migration SQLite → Postgres hébergé + stockage cloud (NS-001)

> **Préparation seulement.** Cette PR ne provisionne aucune base, ne
> change pas la `DATABASE_URL` de production et ne supprime aucune
> donnée. Elle prépare le code et documente les étapes. La bascule
> réelle se fait ensuite, sur un environnement de staging, avec une
> sauvegarde — voir « Ordre des opérations » ci-dessous.

## Pourquoi

- Aujourd'hui la production est SQLite (`provider = "sqlite"` dans
  `server/prisma/schema.prisma`) sur un disque Render gratuit qui peut
  être effacé à chaque redéploiement : comptes, commandes et images
  peuvent disparaître. C'est le risque n° 1 du bilan.
- Les images sont stockées localement (`./uploads`, multer) : même
  risque de perte.

## Ce que cette PR apporte

1. **`server/src/lib/storage.js`** — abstraction du stockage :
   `local` par défaut (comportement actuel, inchangé), `cloudinary` /
   `s3` sélectionnables par `STORAGE_PROVIDER` mais non câblés : sans
   identifiants, l'upload lève une erreur explicite « not configured »
   au lieu de prétendre réussir.
2. **`render.postgres.yaml`** — modèle de blueprint Render avec une
   base Postgres gérée + le service API. Fichier **inactif** : Render
   ne lit que `render.yaml`. Il ne devient actif que si on le renomme
   en `render.yaml`, après vérification sur staging.
3. **Ce guide** — étapes de bascule.
4. **`.env.example`** — variables documentées (`DATABASE_URL`
   Postgres, `STORAGE_PROVIDER`, `CLOUDINARY_*`, `S3_*`).

## Ce qui n'est PAS dans cette PR (bloqué, faute d'identifiants)

- Aucune base Postgres créée (ni Render, ni ailleurs).
- Aucune clé Cloudinary / S3.
- Aucune migration des données SQLite existantes vers Postgres.
- Le schéma Prisma de production reste `sqlite` tant que la bascule
  n'est pas vérifiée sur staging.

## Différences de schéma SQLite → Postgres

Le schéma actuel (`server/prisma/schema.prisma`, 30 modèles) utilise
des `String` avec des jeux de valeurs documentés au lieu d'ENUM
(SQLite n'a pas d'ENUM natif) — voir le commentaire en tête du schéma.
Pour Postgres :

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

- Les champs `String @default("[]")` (JSON encodé en texte) et les
  `cuid()` fonctionnent tels quels sous Postgres.
- Les `String` documentés (`role`, `status`, …) peuvent rester des
  `String` (changement minimal, recommandé) ou devenir de vrais ENUM
  Postgres dans un second temps.
- **Valeurs par défaut à changer au moment de la bascule** (marché
  cible) : `User.language` passe de `"en"` à `"fr"`, `User.currency`
  de `"USD"` à `"XOF"`. Ne pas le faire avant, pour ne pas casser le
  développement local.
- Les migrations du dossier `server/prisma/migrations/` sont en retard
  sur le schéma (voir `render.yaml` : `MIGRATIONS_ENABLED=0`). Avant
  la bascule, régénérer une migration de référence sur staging :
  `npx prisma migrate dev --name init-postgres` contre une base
  Postgres vide, puis vérifier que `prisma db push` et le client
  généré sont d'accord.

## Ordre des opérations (le jour de la bascule)

1. **Sauvegarde** : copier le fichier SQLite de production et le
   dossier `uploads/` hors du serveur.
2. **Créer la base Postgres hébergée** (Render : base gratuite
   `yobou-db`, ou autre hébergeur) et noter son `DATABASE_URL`
   (jamais dans le code, uniquement dans les variables
   d'environnement Render / `.env`).
3. **Staging** : déployer la branche avec `DATABASE_URL` Postgres sur
   un service de staging, lancer `npx prisma migrate deploy` (ou
   `db push` si les migrations sont toujours en retard), lancer la
   suite de tests (`npm test` dans `server/`), vérifier qu'un compte,
   une commande et une image survivent à un redéploiement.
4. **Données** : migrer les données SQLite → Postgres (export /
   script d'import dédié — à écrire au moment de la bascule, après
   inventaire des tables ; ne pas improviser un copier-coller).
5. **Images** : choisir Cloudinary ou S3, renseigner les clés,
   passer `STORAGE_PROVIDER` à la valeur choisie, vérifier un upload
   et sa suppression, puis seulement migrer les fichiers `uploads/`
   existants.
6. **Production** : renommer `render.postgres.yaml` en `render.yaml`
   (ou appliquer les mêmes réglages dans le dashboard Render),
   redéployer, vérifier `/api/health` puis un parcours complet
   (inscription, commande, livraison), et garder la sauvegarde
   SQLite + `uploads/` pendant au moins 30 jours.
7. **Après bascule vérifiée** : retirer le disque persistant SQLite
   de `render.yaml` et archiver l'ancienne base.

## Vérification après bascule

- [ ] Redéploiement Render : comptes, commandes et photos toujours là.
- [ ] Upload d'une image produit : URL publique, visible sur la boutique.
- [ ] Tests serveur verts en CI.
- [ ] Aucun compte démo recréé en production (`SEED_DEMO_ACCOUNTS=0`).
