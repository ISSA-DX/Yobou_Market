# Adresses locales — NS-007 (préparation, schéma NON appliqué dans cette PR)

> Statut : **document de préparation**. Le helper de normalisation
> (`server/src/lib/addressNormalize.js`) est livré dans cette PR, mais
> le changement de schéma Prisma, la mise à jour des validateurs et
> des routes ne sont **pas** appliqués ici : ils touchent
> `server/prisma/schema.prisma` (1524 lignes) et
> `server/src/lib/validators.js`, et exigent un backfill des adresses
> existantes avant d'activer l'unicité. Les extraits ci-dessous sont
> prêts à appliquer dans une PR suivante, après vérification sur staging.

## État actuel (vérifié, head e1a5fa0)

`Address` : `id, userId, recipientName?, line1, city, state, postal,
isDefault`, `@@index([userId])` — pas de quartier, repère, téléphone,
lat/lng, `createdAt`/`updatedAt`, ni clé de déduplication.
Validateur (`validators.js`, `address`) : `recipientName?`, `line1`,
`city`, `state`, `postal` obligatoires, `isDefault?` (champs US).
`POST /api/addresses` : aucun contrôle de doublon. Pas de `PATCH /:id`.
Snapshot commande : `snapshotName/Line1/City/State/Postal` seulement.

## 1. Schéma Prisma à ajouter — `server/prisma/schema.prisma`

```prisma
model Address {
  id            String  @id @default(cuid())
  userId        String
  user          User    @relation(fields: [userId], references: [id], onDelete: Cascade)
  recipientName String?
  line1         String
  neighborhood  String? // quartier (ex. : Hamdallaye, Badalabougou)
  landmark      String? // point de repère (ex. : près de la pharmacie, face au marché)
  city          String
  state         String // région — libellé front « Région »
  postal        String? // facultatif : pas de code postal systématique au Mali
  phone         String? // téléphone du destinataire (livraison / coursier)
  latitude      Float? // pin carte (position épinglée par le client)
  longitude     Float? // pin carte
  normalizedKey String  @default("") // clé de déduplication, calculée serveur
  isDefault     Boolean @default(false)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  orders        Order[]

  @@index([userId])
  @@unique([userId, normalizedKey]) // un seul exemplaire d'une même adresse par utilisateur
}

model Order {
  // ... champs existants inchangés ...
  snapshotName         String?
  snapshotLine1        String?
  snapshotNeighborhood String? // ajouté
  snapshotLandmark     String? // ajouté
  snapshotCity         String?
  snapshotState        String?
  snapshotPostal       String?
  snapshotPhone        String? // ajouté
  // ... reste inchangé ...
}
```

⚠️ `normalizedKey` `NOT NULL` avec `@default("")` pour que
`prisma db push` n'échoue pas sur les lignes existantes.
**Backfill obligatoire** avant d'activer l'unicité en production :
recalculer la clé pour chaque adresse existante (sinon toutes
partagent `""` et violent `@@unique`).

## 2. Validateur — `server/src/lib/validators.js` (`address`)

```js
const address = z.object({
  recipientName: z.string().trim().min(1).max(120).optional(),
  line1: z.string().trim().min(1).max(300),
  neighborhood: z.string().trim().min(1).max(120).optional(), // quartier
  landmark: z.string().trim().min(1).max(300).optional(), // point de repère
  city: z.string().trim().min(1).max(120),
  state: z.string().trim().min(1).max(120), // région
  postal: z.string().trim().min(1).max(40).optional(), // facultatif au Mali
  phone: z.string().trim().min(8).max(20).optional(),
  latitude: z.number().min(-90).max(90).optional(), // pin carte
  longitude: z.number().min(-180).max(180).optional(), // pin carte
  isDefault: z.boolean().optional(),
});
```

## 3. Route `POST /` — `server/src/routes/addresses.js` (déduplication)

Ajouter en tête : `const { normalizeAddressKey } = require('../lib/addressNormalize');`

```js
router.post('/', async (req, res, next) => {
  try {
    const data = address.parse(req.body);
    const normalizedKey = normalizeAddressKey(data);
    // Déduplication : même utilisateur + même adresse normalisée =
    // refus avec l'adresse existante (le front propose « Utiliser cette
    // adresse » au lieu de créer un doublon).
    const existing = await prisma.address.findUnique({
      where: { userId_normalizedKey: { userId: req.user.id, normalizedKey } },
    });
    if (existing) {
      return res.status(409).json({ error: 'ADDRESS_DUPLICATE', existingAddressId: existing.id, address: existing });
    }
    const created = await prisma.address.create({
      data: { ...data, normalizedKey, userId: req.user.id },
    });
    if (data.isDefault) {
      await prisma.address.updateMany({
        where: { userId: req.user.id, id: { not: created.id } },
        data: { isDefault: false },
      });
    }
    res.status(201).json({ address: created });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});
```

## 4. Nouvelle route `PATCH /:id` (insérer avant `PATCH /:id/default`)

⚠️ Correction par rapport à la première version : la lecture de
l'adresse courante utilise `findFirst` (et non `findUnique`), car
`{ id, userId }` n'est pas une contrainte unique Prisma.

```js
// Mise à jour d'une adresse (quartier, repère, téléphone, pin carte…).
// Recalcule la clé de déduplication ; un conflit avec une AUTRE adresse
// du même utilisateur est refusé en 409 ADDRESS_DUPLICATE.
router.patch('/:id', async (req, res, next) => {
  try {
    const data = address.partial().parse(req.body);
    const current = await prisma.address.findFirst({ where: { id: req.params.id, userId: req.user.id } });
    if (!current) return res.status(404).json({ error: 'NOT_FOUND' });
    const merged = { ...current, ...data };
    const normalizedKey = normalizeAddressKey(merged);
    const clash = await prisma.address.findUnique({
      where: { userId_normalizedKey: { userId: req.user.id, normalizedKey } },
    });
    if (clash && clash.id !== current.id) {
      return res.status(409).json({ error: 'ADDRESS_DUPLICATE', existingAddressId: clash.id, address: clash });
    }
    const updated = await prisma.address.update({
      where: { id: current.id },
      data: { ...data, normalizedKey },
    });
    res.json({ address: updated });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});
```

## 5. Snapshot commande — `server/src/routes/orders.js`

```js
snapshotName: address.recipientName || req.user.name,
snapshotLine1: address.line1,
snapshotNeighborhood: address.neighborhood || null,
snapshotLandmark: address.landmark || null,
snapshotCity: address.city,
snapshotState: address.state,
snapshotPostal: address.postal,
snapshotPhone: address.phone || null,
```

## 6. Front — `ProfileAddresses.jsx` et `CheckoutShipping.jsx`

Champs à ajouter au formulaire : quartier, point de repère, téléphone,
bouton « Utiliser ma position » (géolocalisation navigateur, facultatif,
`latitude`/`longitude`), libellés FR (« Nom du destinataire »,
« Rue et numéro », « Région », « Code postal (facultatif) »,
« Définir par défaut »). Le `save()` doit gérer le `409
ADDRESS_DUPLICATE` (« Cette adresse existe déjà dans vos adresses
enregistrées. »). Mêmes ajouts dans `CheckoutShipping.jsx` (état
initial, pré-remplissage, envoi POST). Flux de paiement non touché.
