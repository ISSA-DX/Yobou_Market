# Yobou Express v4 — icônes adaptatives agrandies (Y +91 %)

## Pourquoi la 0.4.10 affichait encore l'ancien logo

L'APK 0.4.10 contenait bien les nouveaux PNG legacy + round (v3), mais après
installation Issa voyait toujours l'ancienne icône. Cause : le lanceur Pixel
affiche l'**icône adaptative** (`mipmap-anydpi-v26/ic_launcher.xml` →
`@drawable/ic_launcher_foreground`), et ce **vecteur n'avait jamais été
agrandi par la v3** — seul le motif des PNG avait été retravaillé. La v4
corrige le vecteur lui-même, pour les deux variantes (shopper et Partner).

## Nouvelle géométrie (viewport 108×108 dp, centre 54,54)

| Élément | v4 | v3 (0.4.10) |
|---|---|---|
| Carte blanche arrondie | x 9..99, y 9..99 (90 dp), rayon 16 | x 21..87 (66 dp), rayon 14 |
| Y bleu `#1E63A6` (shopper) | x 23..85, y 40..88 — **62,0 dp de large = 68,9 % de la carte** | x 37,76..70,24 — 32,5 dp = 49,2 % de la carte |
| Y bleu (Partner) | x 24..84, y 38..80 — **60,0 dp = 66,7 % de la carte** | identique au shopper (aucune distinction) |
| Flèche orange `#F58220` | courbe `M32,78 C45,67 59,53 76,42`, trait 4,8 dp, pointe (82,34) | trait 3,8 dp |
| Colis orange | x 62,5..76, y 67,5..79,5 (13,5×12 dp), bandes bleu nuit `#091F52` | x 60,43..70,98, y 61,59..71,30 |
| Pastille PARTNER | or `#D9A21C`, x 39..68,5, y 79,5..88, rayon 4,25 ; texte PARTNER bleu nuit `#091F52` en lettres-traits (5,8 dp de haut) | absente — le vecteur Partner sur main était **byte-identique** au shopper (même SHA `940574ae…`) |

Soit un Y **+91 % en largeur** (32,5 → 62 dp shopper ; surface bleue ~×2).
Couleurs inchangées ; fond dégradé bleu nuit `#0F1F45 → #091F52` non touché ;
panier et camion toujours omis (illisibles en petit, comme en v3).

## Masque circulaire du Pixel 9a : 72 dp, pas 66 dp

Mesuré sur la capture réelle d'Issa (dialogue « Install this app ? », APK
0.4.10) : la carte blanche v3 (21..87 dp) y apparaît sur 81 px de haut ; le
cercle de l'icône fait 88 px de diamètre → **88 / (81/66) = 71,7 dp ≈ 72 dp
de diamètre (r = 36 dp)**. La doc Android (« zone de sécurité 66 dp ») est la
zone garantie pour *tous* les masques ; le cercle Pixel réel montre 72 dp. La
v4 est donc dimensionnée pour **r ≤ 35,5 dp** (marge 1,5 dp sous le cercle
réel), et non pour r = 33 dp, qui aurait plafonné le Y à ~45 dp (+39 % —
insuffisant vu la plainte « c'est toujours la même icône »).

Rayons max mesurés (distance au centre 54,54 ; masque circulaire r = 36 dp) :
Y 34,30 dp (shopper) / 34,00 dp (Partner), flèche 34,96 dp, colis 33,68 dp,
pastille 35,88 dp, texte PARTNER 35,80 dp — tout le motif tient entier dans le
masque. Seuls les coins de la carte blanche sont rognés (normal pour une
adaptive icon : la carte dépasse volontairement la zone). Vérification faite
par rendu logiciel (fond dégradé + foreground, masque circulaire Ø 72 dp et
squirculaire) comparé à l'ancien vecteur récupéré sur main (head `279a7a12`) :
le Y v4 est évidemment plus grand d'un coup d'œil dans les deux masques.

Planche avant/après : `~/workspace/yobou-express-v4-planche-avant-apres.png`
(archive locale ; script de génération/vérification : `build_v4.py` dans le
dossier de livraison v4).

## PNG foreground mipmap v4 (à pousser via le site GitHub)

Les 10 PNG `mipmap-*/ic_launcher_foreground.png` (fond transparent, même
géométrie que les vecteurs) ne sont **pas** dans ce commit — les binaires ne
partent pas par API. Ils seront poussés via le site GitHub sur cette même
branche, aux chemins :

- `APP_shopper_and_buyer/android/app/src/main/res/mipmap-mdpi/ic_launcher_foreground.png`
- `APP_shopper_and_buyer/android/app/src/main/res/mipmap-hdpi/ic_launcher_foreground.png`
- `APP_shopper_and_buyer/android/app/src/main/res/mipmap-xhdpi/ic_launcher_foreground.png`
- `APP_shopper_and_buyer/android/app/src/main/res/mipmap-xxhdpi/ic_launcher_foreground.png`
- `APP_shopper_and_buyer/android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png`
- `Partner_Web_Vendor/android/app/src/main/res/mipmap-mdpi/ic_launcher_foreground.png`
- `Partner_Web_Vendor/android/app/src/main/res/mipmap-hdpi/ic_launcher_foreground.png`
- `Partner_Web_Vendor/android/app/src/main/res/mipmap-xhdpi/ic_launcher_foreground.png`
- `Partner_Web_Vendor/android/app/src/main/res/mipmap-xxhdpi/ic_launcher_foreground.png`
- `Partner_Web_Vendor/android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png`

Y mesuré à xxxhdpi : 61,9 dp shopper (68,8 % de la carte) / 59,6 dp Partner
(66,3 %) — conforme à la géométrie des vecteurs (62 / 60 dp). Vérifications
passées : magie PNG + dimensions exactes 10/10, fond transparent hors carte,
rien de coupé (pastille or et texte PARTNER entiers).

## Limites honnêtes

- **Zone stricte 66 dp (r = 33)** : le Y v4 la dépasse d'~1,3 dp à ses coins
  extrêmes (rayon 34,3). Sous un hypothétique masque circulaire de 66 dp,
  les pointes des bras et le bas de la tige seraient rognés d'~1 dp —
  invisible à taille d'affichage réelle, et le masque Pixel mesuré est
  72 dp, pas 66 dp.
- **Parallaxe** : le lanceur peut décaler le foreground de quelques dp ;
  avec 1,0–1,7 dp de marge, un décalage de ~2 dp pourrait effleurer un coin
  du Y ou la queue de la flèche. C'est le prix du remplissage du masque ;
  la v3, avec 3,4 dp de marge, avait le problème inverse (motif trop petit,
  invisible).
- **Texte PARTNER à taille lanceur** : 5,8 dp ≈ 2,6 px sur une icône de
  48 dp — le mot n'est pas lisible à cette taille, mais la **pastille dorée
  est visible** et distingue Partner du shopper au premier coup d'œil. Le
  badge lisible en grand reste celui des PNG legacy (round/launcher v3).
  Aucun texte plus grand ne tient dans le cercle de 72 dp en bas de
  l'icône (à y=85, la demi-largeur du cercle n'est que de 18 dp).
- **Squirculaire** : approximation (superellipse exposant 4, demi-largeur
  37,5 dp) ; le vrai squirculaire Pixel est légèrement plus large — le
  rendu est donc conservateur, et tout y est entier aussi.
- Les rendus sont des compositions logicielles (PIL), pas un vrai rendu
  Android : la preuve définitive reste l'installation de l'APK 0.4.11 sur
  le Pixel 9a et la comparaison avec la capture 0.4.10.

## Ce qui n'a PAS été touché

- `ic_launcher_background.xml` (dégradé bleu nuit) : inchangé.
- `mipmap-anydpi-v26/ic_launcher.xml` : inchangé.
- PNG legacy `ic_launcher.png` / `ic_launcher_round.png` et icônes 512 :
  intacts.
- M2/M3, PR #6 (draft `improvements/bilan-2026-12-04`), reste du repo :
  intacts.
