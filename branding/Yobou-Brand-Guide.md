# Yobou Brand Guide

## Brand Essence
Yobou is a premium digital marketplace brand designed to feel modern, trustworthy, and upscale. The identity combines a strong commerce signal with a refined luxury aesthetic.

## Core Brand Colors
- Primary Blue: #0034B9
- Deep Navy: #091F52
- Yobou Express Blue (Y): #1E63A6
- Express Orange (arrow / parcel): #F58220
- Premium Gold: #D9A21C
- Soft Gold: #F7D777
- Light Gold: #FFF1B0
- White: #FFFFFF
- Dark Text: #0B1C30

## Typography
- Headline: Be Vietnam Pro / Poppins / Segoe UI Bold
- Secondary: Segoe UI / Inter / system sans-serif
- Style: modern, condensed, confident, premium

## Logo System
### Main Mark — Yobou Express (identité principale depuis 2026-12-04, remplace M1)
Le logo Yobou Express est le logo principal de Yobou Market. Il se lit en une seconde :
- **Le Y bleu** = la marque Yobou. « Yobou » veut dire « marché » en songhaï.
- **La flèche orange ascendante** = la croissance, le n°1 (leader du e-commerce) et la livraison qui monte vers le client.
- **Le panier, le colis et le camion** = l'achat, la commande et la livraison / logistique.
- **Tagline** : « E-commerce, Logistics, Transport ».
- Couleurs : Y bleu #1E63A6, orange #F58220, fond bleu nuit #091F52. Le Y bleu étant illisible posé directement sur bleu nuit, le symbole est toujours posé sur une **carte blanche** (icônes, avatars, bannières).
- Source : logo fourni par Issa (JPEG, pas de vectoriel d'origine). Les versions vectorielles du repo sont des interprétations simplifiées fidèles ; une vraie vectorisation par un graphiste reste souhaitable pour le print / très grand format.

### M1 archivé (ancienne identité principale, validée 2026-12-04, remplacée le même jour)
Le symbole M1 « colis-route » (Y aux bras en pics, panier tressé, sourire-flèche, colis sur la route, or fin #D9A21C) n'est plus l'identité principale. Ses fichiers restent dans le repo pour mémoire (`branding/yobou-logo-m1.svg`, `branding/yobou-logo-m1-mark.svg`, anciens PNG) mais ne sont plus référencés par l'app, le web ou les manifests. Ne pas les réutiliser pour de nouveaux supports.

### Répartition par plateforme (Express = identité principale)
| Plateforme | Modèle | Fichiers |
|---|---|---|
| App acheteur (`com.yobou.market`) | **Express** | `APP_shopper_and_buyer/public/yobou-logo-express-icon-*.png`, `android/.../mipmap-*/ic_launcher*.png` |
| Web | **Express** horizontal | `APP_shopper_and_buyer/public/yobou-logo-express-horizontal-*.png`, `favicon.ico`, `web-manifest.json` (voir note ci-dessous) |
| App vendeur / Partner (`com.yobou.partner`) | **Express + pastille PARTNER** | `Partner_Web_Vendor/public/yobou-partner-express-icon-*.png`, `android/.../mipmap-*/ic_launcher*.png` |
| Portail admin | **Express sobre** | `Internal_Web_Admin/public/yobou-admin-express-horizontal-*.png`, `yobou-admin-express-icon-*.png` |
| Réseaux sociaux | **Express** avatar | `branding/yobou-express-social-avatar-*.png` |
| Livraison / coursier | **M2** colis ailé (inchangé) | `branding/yobou-livraison-m2-icon-*.png` |
| Marketing / bannière | **Express** bannière (M3 inchangé, conservé) | `branding/yobou-express-marketing-banniere-*.png` |

Note : `Web_Version_APP` n'a pas de dossier `public/` propre — sa config Vite
(`publicDir`) sert les assets de `APP_shopper_and_buyer/public/`. Les assets
web (logo horizontal, favicon, `web-manifest.json`) vivent donc là, et c'est
aussi ce dossier que sert le build web. Ne pas créer un `Web_Version_APP/public/`
orphelin : il serait ignoré par le build.

### Wordmark
Yobou Express
- YOBOU in bold modern sans-serif (white on navy, or blue on white)
- EXPRESS in orange, letterspaced
- Tagline : E-commerce, Logistics, Transport

## Recommended Usage
- Use the Express icon for mobile launchers, favicons and app headers
- Use the Express horizontal logo for web/admin headers
- Always put the Express symbol on a white card over the navy background — never the blue Y directly on navy
- Use the M2 delivery icon only for courier/delivery contexts
- At 16 px, use the simplified mark `branding/yobou-logo-express-mark.svg` (Y + flèche + colis) — the full Express symbol is too detailed at that size (panier / camion illisibles sous 96 px)
- Do not reuse the archived M1 for new materials

## Files
- Master vectoriel Express (horizontal) : `branding/yobou-logo-express.svg`
- Marque simplifiée Express (Y + flèche + colis, petits formats) : `branding/yobou-logo-express-mark.svg`
- Favicon SVG : `APP_shopper_and_buyer/public/favicon.svg`
- App icon Express : `APP_shopper_and_buyer/public/yobou-logo-express-icon-512.png` (192 / 96 / adaptative / ronde)
- Logo horizontal Express : `APP_shopper_and_buyer/public/yobou-logo-express-horizontal-1200.png` (2240 / 800)
- Favicon : `APP_shopper_and_buyer/public/favicon.ico` (48/32/16) + `favicon-512.png`
- Web manifest : `APP_shopper_and_buyer/public/web-manifest.json` (`theme_color` #091F52)
- Partner icon : `Partner_Web_Vendor/public/yobou-partner-express-icon-512.png`
- Admin : `Internal_Web_Admin/public/yobou-admin-express-horizontal-1200.png`, `yobou-admin-express-icon-512.png`
- Livraison M2 (inchangé) : `branding/yobou-livraison-m2-icon-512.png`
- Social Express : `branding/yobou-express-social-avatar-round-1080.png`
- Marketing Express : `branding/yobou-express-marketing-banniere-2400x800.png`
- M1 archivé : `branding/yobou-logo-m1.svg`, `branding/yobou-logo-m1-mark.svg` (ne plus utiliser)
- Anciens SVG (conservés, ne pas supprimer sans vérifier les références) : `branding/yobou-logo-premium.svg`, `yobou-logo-luxury.svg`, `yobou-logo-minimal.svg`, `yobou-logo-icon.svg`, `yobou-logo-wordmark.svg`, `APP_shopper_and_buyer/public/yobou-logo-*.svg`
- Animation d'assemblage du logo (12 s, hors repo) : `~/workspace/yobou-logos-express/yobou-express-logo-animation-12s.mp4`

## Recommended Official Identity
Use the Yobou Express logo as the primary brand identity for the app, website, and marketplace materials.
