# Yobou Express v5 — icône adaptative avec le logo complet (0.4.12)

## Ce qui change

L'icône adaptative affichait le Y simplifié (v3/v4 : Y plat `#1E63A6` +
flèche orange + colis ; panier et camion omis). La v5 affiche le **VRAI
logo Express complet** : Y bleu dégradé + flèche orange ascendante +
panier + camion + colis, en grand, rien de coupé dans le masque
circulaire Ø 72 dp du Pixel 9a.

## Voie retenue : foreground PNG pleine marque

Le foreground de `mipmap-anydpi-v26/ic_launcher.xml` pointe désormais
sur le PNG `@mipmap/ic_launcher_foreground` (bitmap autorisé par la doc
officielle Adaptive icons : les couches « can be either vectors or
bitmaps »). Partner le faisait déjà sur main depuis la v4 ; seul le
shopper pointait encore sur le vecteur `@drawable`.

Les PNG foreground v4 étaient en fait le vecteur simplifié rendu en
PNG, en tailles legacy 48..192 px (flous ×2,25). La v5 régénère les
10 PNG **depuis le vrai symbole officiel** (détouré du JPEG source),
aux vraies tailles de couche 108 dp : 108 / 162 / 216 / 324 / 432 px
(mdpi / hdpi / xhdpi / xxhdpi / xxxhdpi).

## Fichiers concernés

| Fichier | Changement |
|---|---|
| `APP_shopper_and_buyer/.../mipmap-anydpi-v26/ic_launcher.xml` | foreground `@drawable` → `@mipmap` |
| `APP_shopper_and_buyer/.../mipmap-anydpi-v26/ic_launcher_round.xml` | idem |
| `APP_shopper_and_buyer/.../mipmap-*/ic_launcher_foreground.png` (×5) | nouveau : symbole complet, 108..432 px |
| `Partner_Web_Vendor/.../mipmap-*/ic_launcher_foreground.png` (×5) | nouveau : symbole complet + pastille or PARTNER |
| `APP_shopper_and_buyer/.../drawable-v24/ic_launcher_foreground.xml` | **supprimé** (vecteur mort) |
| `Partner_Web_Vendor/.../drawable-v24/ic_launcher_foreground.xml` | **supprimé** (vecteur mort) |

`ic_launcher.xml` / `ic_launcher_round.xml` de Partner : inchangés
(pointaient déjà sur `@mipmap`). `ic_launcher_background.xml`
(dégradé bleu nuit) inchangé. PNG legacy `ic_launcher.png` /
`ic_launcher_round.png` (v3, Y simplifié, Android < 8.0) non
régénérés — passe ultérieure si demandé. M2/M3 inchangés.

## Géométrie (viewport 108×108 dp, cercle r = 36 dp)

- Shopper : symbole 66 dp, Y **~36 dp** (rayon max d'encre 34,90 dp).
- Partner : symbole 58 dp + pastille or PARTNER (`#D9A21C`,
  texte bleu nuit `#091F52`), Y **~31,4 dp** (rayon max 32,40 dp ;
  pastille 35,88 dp, texte 35,80 dp).
- Les 5 éléments sont présents et entiers dans les deux masques
  (circulaire et squirculaire), shopper et Partner : rien de coupé.

## Compromis assumé

Le Y v5 est **plus petit qu'en v4** (62 dp → 36 dp shopper,
60 dp → 31,4 dp Partner). Ce n'est pas une erreur : dans un cercle
de 72 dp, le symbole complet ne peut pas dépasser ~67 dp de large
sans couper la pointe de flèche ou les filets de vitesse du panier ;
un Y de 62 dp exigerait un symbole de ~114 dp de large. La v4
(Y 62 dp) n'était possible qu'en simplifiant la marque. La v5 honore
la demande d'Issa (le vrai logo complet) : Y 36 dp soit +11 % vs v3
(32,5 dp), avec panier + camion + colis en plus.

## Vérification attendue

Installer l'APK 0.4.12 sur le Pixel 9a et comparer avec la capture
0.4.10. Planche avant/après : `~/workspace/yobou-express-v5-planche-avant-apres.png`.
Script de génération/vérification reproductible : `build_v5.py`
(dossier de livraison v5).
