# Yobou Brand Guide

## Brand Essence
Yobou is a premium digital marketplace brand designed to feel modern, trustworthy, and upscale. The identity combines a strong commerce signal with a refined luxury aesthetic.

## Core Brand Colors
- Primary Blue: #0034B9
- Deep Navy: #091F52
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
### Main Mark — M1 "colis-route" (identité validée 2026-12-04)
Le symbole M1 est le logo principal de Yobou Market. Il se lit en une seconde :
- **Le Y** aux bras en pics = le toit d'un étal de marché. « Yobou » veut dire « marché » en songhaï.
- **Le panier tressé** au centre de la fourche du Y, avec un losange d'or dedans = le produit.
- **Le sourire-flèche** en dessous, à la Amazon = le client heureux + la flèche du n°1 (leader du e-commerce).
- **Le colis sur la route** + le point de localisation = la livraison / logistique.
- Couleurs : bleu nuit #091F52, or fin #D9A21C. Classe, minimaliste, luxe discret.

### Répartition par plateforme (M1 = identité principale)
| Plateforme | Modèle | Fichiers |
|---|---|---|
| App acheteur (`com.yobou.market`) | **M1** colis-route | `APP_shopper_and_buyer/public/yobou-logo-m1-icon-*.png`, `android/.../mipmap-*/ic_launcher*.png` |
| Web | **M1** horizontal | `APP_shopper_and_buyer/public/yobou-logo-m1-horizontal-*.png`, `favicon.ico`, `web-manifest.json` (voir note ci-dessous) |
| App vendeur / Partner (`com.yobou.partner`) | **M1 + pastille PARTNER** | `Partner_Web_Vendor/public/yobou-partner-icon-*.png`, `android/.../mipmap-*/ic_launcher*.png` |
| Portail admin | **M1 sobre** | `Internal_Web_Admin/public/yobou-admin-logo-horizontal-*.png`, `yobou-admin-icon-*.png` |
| Réseaux sociaux | **M1** avatar | `branding/yobou-social-avatar-*.png` |
| Livraison / coursier | **M2** colis ailé | `branding/yobou-livraison-m2-icon-*.png` |
| Marketing / bannière | **M3** arc-route | `branding/yobou-marketing-banniere-*.png` |

Note : `Web_Version_APP` n'a pas de dossier `public/` propre — sa config Vite
(`publicDir`) sert les assets de `APP_shopper_and_buyer/public/`. Les assets
web (logo horizontal, favicon, `web-manifest.json`) vivent donc là, et c'est
aussi ce dossier que sert le build web. Ne pas créer un `Web_Version_APP/public/`
orphelin : il serait ignoré par le build.

### Wordmark
Yobou Market
- Yobou in bold modern sans-serif
- Market in uppercase tracking for a stronger retail signal

## Recommended Usage
- Use the M1 icon for mobile launchers, favicons and app headers
- Use the M1 horizontal logo for web/admin headers
- Use the M2 delivery icon only for courier/delivery contexts
- Use the M3 banner only for marketing (it tells the market → customer journey)
- At 16 px, use the simplified mark `branding/yobou-logo-m1-mark.svg` (Y + panier + sourire) — the full M1 symbol is too detailed at that size

## Files
- Master vectoriel M1 (symbole complet) : `branding/yobou-logo-m1.svg`
- Marque simplifiée M1 (Y + panier + sourire, petits formats) : `branding/yobou-logo-m1-mark.svg`
- App icon M1 : `APP_shopper_and_buyer/public/yobou-logo-m1-icon-512.png` (192 / 96 / adaptative / ronde)
- Logo horizontal M1 : `APP_shopper_and_buyer/public/yobou-logo-m1-horizontal-1200.png` (2240 / 800)
- Favicon : `APP_shopper_and_buyer/public/favicon.ico` (48/32/16) + `favicon-512.png`
- Web manifest : `APP_shopper_and_buyer/public/web-manifest.json` (`theme_color` #091F52)
- Partner icon : `Partner_Web_Vendor/public/yobou-partner-icon-512.png`
- Admin : `Internal_Web_Admin/public/yobou-admin-logo-horizontal-1200.png`, `yobou-admin-icon-512.png`
- Livraison M2 : `branding/yobou-livraison-m2-icon-512.png`
- Social M1 : `branding/yobou-social-avatar-round-1080.png`
- Marketing M3 : `branding/yobou-marketing-banniere-2400x800.png`
- Anciens SVG (conservés, ne pas supprimer sans vérifier les références) : `branding/yobou-logo-premium.svg`, `yobou-logo-luxury.svg`, `yobou-logo-minimal.svg`, `yobou-logo-icon.svg`, `yobou-logo-wordmark.svg`, `APP_shopper_and_buyer/public/yobou-logo-*.svg`

## Recommended Official Identity
Use the M1 logo as the primary brand identity for the app, website, and marketplace materials.
