# Yobou Express v3 — icônes launcher agrandies (motif 85 %)

## Pourquoi

L'APK 0.4.9 avait une icône launcher **pixel-identique à la 0.4.8** (diff 0.0 à
192/144/96 px, vérifié sur l'APK renvoyé par Issa — c'était bien la 0.4.9,
versionCode 15, SHA-256 `7f1b2463…`). Cause : la PR #9 avait corrigé le cadrage
des grands formats et les splash, mais les mipmaps launcher n'avaient jamais été
régénérés depuis le master corrigé v2. Le « nouveau » logo envoyé par Issa est
aussi byte-identique à l'ancien, donc seul le motif agrandi dans l'icône peut
changer visiblement.

## Ce qui change

- **Motif agrandi : 75,5 % → 85,0 %** de la largeur du canvas (+9,5 points),
  centré, rien de coupé (queue du Y, panier, camion, colis tous visibles ;
  marges minimales 3–4 px).
- **Diff pixel vs icônes 0.4.9 : ~35** (34,6–36,9) sur launcher et round à
  chaque densité — environ 5× la première passe v3 (4,5–7,3), qui aurait encore
  ressemblé à l'ancienne icône sur un écran d'accueil.
- **Pastille dorée « PARTNER »** ajoutée aux icônes Partner (elle manquait :
  le foreground Partner 0.4.9 était identique au shopper, diff 0.0). Texte
  lisible dès xhdpi, pastille sans texte en mdpi/hdpi. Le launcher Partner
  reste distinct du shopper (diff 3,4–4,0).
- **Foregrounds adaptatifs non agrandis** : zone de sécurité 66dp respectée
  (motif shopper 65,2–66,4 dp ; l'ancien 70,8 dp la dépassait).
- **Icônes 512 non agrandies** dans cette passe (motif toujours ~76 %) —
  cohérence Play Store / écran d'accueil à décider plus tard.

## Fichiers (35 PNG, poussés via le site GitHub, jamais par API)

- Shopper : 15 mipmaps (`APP_shopper_and_buyer/android/app/src/main/res/mipmap-*/ic_launcher.png`, `ic_launcher_foreground.png`, `ic_launcher_round.png`) + 3 icônes 512.
- Partner : 15 mipmaps (`Partner_Web_Vendor/android/app/src/main/res/mipmap-*/…`) + 2 icônes 512.
- Staging local : `~/workspace/yobou-express-v3-delivery/` (liste
  `PNG-A-POUSSER-VIA-NAVIGATEUR.md`), planche ancien/nouveau :
  `~/workspace/yobou-express-v3-planche-ancien-nouveau.png`.

## Limites honnêtes

- Frange pâle de la pointe de flèche dépassant le disque round de ~1 px en
  xxxhdpi uniquement (invisible à taille d'affichage réelle).
- Pas de contrôle visuel sur appareil réel avant l'APK 0.4.10 — à confirmer
  après intégration (l'icône extraite de l'APK doit différer de la 0.4.9).

M2 (livraison) et M3 (marketing) intacts. PR #6 intacte.
