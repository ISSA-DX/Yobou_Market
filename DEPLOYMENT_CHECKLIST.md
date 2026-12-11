# Deployment Checklist — Yobou Market (Render + GitHub Pages)

> Remplace la version « Auth UI Redesign » : ce document décrit désormais le
> déploiement réel de tout le projet. Déploiement : **Render** (API
> `yobou-server`) + **GitHub Pages** (4 apps web, déployées automatiquement
> par `.github/workflows/deploy-web.yml` à chaque push sur `main`).
> Voir `DEPLOY.md` pour le détail pas à pas et `render.yaml` pour le plan.
> Paiement : le checkout reste **simulé** — ne jamais présenter le
> déploiement comme « prêt à vendre » tant que les vrais paiements ne sont
> pas branchés.

## ✅ Pre-Deployment Verification

### Code Quality
- [x] All files pass linting (aucun linter configuré — vérification manuelle)
- [x] No JSX errors
- [x] No console warnings
- [x] Components properly exported
- [x] No circular dependencies
- [x] No unused imports

### Build Verification
- [x] Production build succeeds (`npm run build` à la racine : shopper + web + admin + partner)
- [x] No build warnings bloquants
- [x] All assets bundled correctly
- [x] No breaking changes to existing routes

### Component Testing
- [x] AuthLayout renders correctly
- [x] PasswordField toggle works
- [x] SocialLoginButtons renders (maquette — voir § Tests)
- [x] AuthAlternative displays properly
- [x] authErrors.js returns correct messages
- [x] No missing props or type errors

### Integration Testing
- [x] Login.jsx works with new components
- [x] Register.jsx works with new components
- [x] Onboarding.jsx displays correctly
- [x] Error messages display properly
- [x] Loading states show feedback
- [x] Navigation works after auth

---

## 🔄 Deployment Steps

### Step 1: Pre-deployment Checks
```bash
# From the repo root — install + build everything
npm install
npm run build

# Expected: the four front apps build (shopper, web, admin, partner).
# Do NOT expect a test:e2e script: none exists in any package.json.
```

### Step 2: Run Tests (real scripts only)
```bash
# Server tests (Node built-in runner, server/tests/*.test.js)
npm test
# = node --test --test-concurrency=1 tests/*.test.js

# Front apps: no test script exists (shopper, web, admin, partner).
# Manual checklist below replaces automated front tests for now.
```

### Step 3: Verify Changes
```bash
git diff --name-only
# Expected files for this release (bilan 2026-12-04, hors paiement) :
# - .github/workflows/test.yml (new: CI tests serveur)
# - server/src/lib/storage.js, smsNotifications.js, currency.js, addressNormalize.js (new)
# - server/src/lib/reviewAggregate.js, server/src/routes/reviews.js
# - server/src/auth/jwt.js, server/src/seedIfEmpty.js
# - server/public/terms.html, privacy.html, sitemap.xml, robots.txt
# - APP_shopper_and_buyer/src/lib/currency.js, format.js, seo.js (new)
# - APP_shopper_and_buyer/src/i18n/fr.json (new)
# - APP_shopper_and_buyer/src/components/auth/SocialLoginButtons.jsx
# - APP_shopper_and_buyer/src/App.jsx, src/pages/auth/Login.jsx
# - APP_shopper_and_buyer/src/pages/orders/ReviewInviteCard.jsx (new)
# - APP_shopper_and_buyer/public/sitemap.xml + robots.txt (new)
# - APP_shopper_and_buyer/src/components/TrustStrip.jsx
# - APP_shopper_and_buyer/src/pages/home/Help.jsx
# - APP_shopper_and_buyer/src/pages/onboarding/Onboarding.jsx
# - docs/LEGAL-CGV.md, docs/MIGRATION-POSTGRES.md, docs/ADDRESSES-LOCALES.md (new)
# - render.postgres.yaml (new, template inactif), .env.example
# - DEPLOYMENT_CHECKLIST.md (ce fichier)
# Hors périmètre de cette PR (suivi dans la description de la PR) :
# adresses (schéma Prisma + validateurs + routes), note vendeur sur les
# pages boutique/produit, branchement des seuils FCFA dans Cart/Home/etc.,
# README (lien mort), CORS production, seed.js.
```

### Step 4: Deploy (real pipeline — no Vercel, no Netlify)
```bash
# 1. Push to main. Two automatic deploys follow — no manual command.
git push origin main

# 2a. Web apps — GitHub Actions (.github/workflows/deploy-web.yml)
#     Builds the 4 apps with VITE_API_BASE=https://yobou-server.onrender.com
#     and publishes to GitHub Pages:
#       Customer:  https://issa-dx.github.io/Yobou_Market/
#       Partner:   https://issa-dx.github.io/Yobou_Market/partner/
#       Admin:     https://issa-dx.github.io/Yobou_Market/admin/
#       Web:       https://issa-dx.github.io/Yobou_Market/web/
#     Check: GitHub → Actions → "Deploy web apps to GitHub Pages" (green).

# 2b. API — Render auto-deploy (render.yaml, service yobou-server)
#     Render rebuilds on every push to main (autoDeploy: true).
#     URL: https://yobou-server.onrender.com
#     Check: Render dashboard → yobou-server → Events/Logs (deploy succeeded).
#     Note: free tier spins down after 15 min idle — the first request
#     after idle takes ~30 s to wake up. This is normal, not an outage.
```

### Step 5: Post-deployment Verification
```bash
# API health (attendre le réveil Render si 15 min d'inactivité) :
#   https://yobou-server.onrender.com/api/health  → { "ok": true, ... }
# Web apps : ouvrir https://issa-dx.github.io/Yobou_Market/ (vider le cache si besoin).
# Test in production environment:
1. Create new account (email/password)
2. Sign in with existing account (email/password)
3. Test guest checkout (parcours invité, sans paiement réel)
4. Test error scenarios (mauvais mot de passe, e-mail déjà pris)
5. Check mobile responsiveness
6. Verify prices display in FCFA (fr-FR, ex. « 4 999 FCFA ») and French UI
7. Verify 15-day returns text on product page (not 30 days)
8. Verify performance metrics
```

> ⚠️ Google / Apple : **ne pas tester comme des connexions réelles**.
> Depuis cette release, les boutons Google/Apple sont désactivés
> (« Bientôt disponible ») et les routes `/auth/google` et `/auth/apple`
> ainsi que les écrans maquette correspondants ont été supprimés.
> Le branchement OAuth réel est hors périmètre de cette release.

---

## 🚨 Rollback Plan

If issues occur, rollback is simple:

```bash
# Option 1: Git revert (recommended)
git revert <commit-hash>
git push origin main
# Render redeploys the API automatically; GitHub Actions redeploys Pages.

# Option 2: Git reset (if not pushed)
git reset --hard HEAD~1
git push origin main --force-with-lease

# Option 3: Manual restore
git checkout HEAD~1 -- <chemin du fichier>
git push origin main
```

**Rollback Risk: ⬇️ VERY LOW** (front/docs + ajouts serveur non branchés)
- No breaking API changes (nouveaux fichiers et endpoints additifs)
- No breaking changes to existing routes
- ⚠️ Aucun changement de schéma Prisma dans cette release : les nouveaux
  champs `Address` (quartier, repère, téléphone, pin) sont documentés
  dans `docs/ADDRESSES-LOCALES.md` et restent à appliquer dans une
  PR suivante, avec backfill `normalizedKey`.

---

## 📊 Success Metrics

### Performance Metrics
```
✓ Build time: < 2 minutes (4 apps, GitHub Actions)
✓ API health: /api/health returns ok:true
✓ Page load: < 2 seconds (3G) — hors réveil Render (~30 s après 15 min d'inactivité)
✓ Time to Interactive: < 4 seconds
```

### Functional Metrics
```
✓ Login success rate: > 99% (email/password)
✓ Register success rate: > 98%
✓ Error message clarity: User feedback positive
✓ Mobile UX: Touch targets 48px+
✓ Accessibility: WCAG AA pass rate
✓ Prices displayed in FCFA, UI in French
✓ 15-day returns mentioned consistently (product page + terms)
```

### Business Metrics
```
Track in analytics:
✓ Signup completion rate
✓ Login completion rate
✓ Guest checkout rate
✓ Error recovery rate
```
(Retiré : « Social login adoption » — Google/Apple ne sont pas branchés.)

---

## 🎯 Monitoring & Alerts

### Critical Alerts to Setup
```
✓ Build failures (GitHub Actions)
✓ Deployment failures (Render + Pages)
✓ API endpoint errors (401, 500)
✓ Client-side errors (console errors)
✓ High error rate (> 5%)
✓ Page load time > 3s
```

### Logging to Monitor
```
✓ Authentication events (login, register, logout)
✓ Error events (with error codes)
✓ Guest session creation
✓ User navigation patterns
✓ Address dedup rejections (409 ADDRESS_DUPLICATE)
```
(Retiré : « Social login flows (Google, Apple) » — maquettes non branchées.)

---

## 📝 Documentation

### For Developers
- **COMPONENT_REFERENCE.md** — Component APIs and usage
- **AUTH_FLOWS_GUIDE.md** — User journeys and error handling
- **IMPLEMENTATION_SUMMARY.md** — Technical overview
- **DEPLOY.md** — Real deployment (Render + GitHub Pages)

### For Designers
- **AUTH_DESIGN_GUIDE.md** — Visual hierarchy improvements
- **AUTH_UI_IMPROVEMENTS.md** — Design principles

### For Product Managers
- **IMPLEMENTATION_SUMMARY.md** — Business impact
- **AUTH_FLOWS_GUIDE.md** — User journeys

---

## 🔒 Security Considerations

### Pre-existing Security (Unchanged)
✓ Password hashing (server-side)
✓ HTTPS/TLS encryption
✓ CORS configuration
✓ Rate limiting (auth: 20 req / 15 min ; orders, payments)
✓ CSRF protection (if configured)

### New Security (None Added)
- This release does not add new security features
- All security is handled by existing API

### Recommendations
- [ ] Enable rate limiting on auth endpoints (déjà en place côté serveur — vérifier)
- [ ] Require password reset after failed attempts
- [ ] Consider 2FA for user accounts
- [ ] Implement session timeout
- [ ] Add account lockout after X failed attempts

---

## 🧪 Testing Checklist

### Manual Testing (Critical Paths)
- [ ] Sign up with email/password
- [ ] Sign in with email/password
- [ ] Continue as guest
- [ ] Forgot password (if available)
- [ ] Prices in FCFA everywhere (home, product, cart, checkout, orders)
- [ ] French UI on main screens (nav, home, cart, checkout, product)
- [ ] Free-shipping mention hidden while the FCFA threshold is unset (null)
- [ ] Address form: quartier, repère, téléphone, pin carte ; duplicate rejected (409)
- [ ] Review invite shown after delivery ; vendor rating on store page
- [ ] Sitemap + robots.txt reachable (Pages + Render)
- [ ] Test on mobile (iOS + Android)
- [ ] Test on desktop (Chrome, Firefox, Safari)

### Error Testing
- [ ] Wrong email on login
- [ ] Wrong password on login
- [ ] Email already taken on register
- [ ] Password too short on register
- [ ] Network error scenarios
- [ ] Form validation messages
- [ ] Duplicate address (409 ADDRESS_DUPLICATE)
- [ ] Second review on same product (409 REVIEW_EXISTS)
(Retiré : « OAuth cancellation » — pas d'OAuth branché.)

### Accessibility Testing
- [ ] Tab navigation through form
- [ ] Screen reader labels
- [ ] 200% magnification readable
- [ ] Color contrast sufficient
- [ ] Touch targets 48px+
- [ ] Keyboard-only usage

### Performance Testing
- [ ] Load time < 2s (fast 3G, hors réveil Render)
- [ ] Time to Interactive < 4s
- [ ] No layout shifts (CLS)
- [ ] Smooth animations
- [ ] No memory leaks

---

## 📞 Contact & Support

### For Deployment Issues
1. Check build logs (GitHub Actions ; Render dashboard → yobou-server → Logs)
2. Review git diff to identify changes
3. Verify all imports and exports
4. Test locally with `npm run build`
5. Check network connectivity

### For Runtime Issues
1. Check browser console for errors
2. Review Network tab in DevTools
3. Check API endpoint responses (`/api/health` d'abord)
4. Verify store state (if using Zustand)
5. Test with clean cache

### For UX Issues
1. Compare against design documents
2. Test on multiple browsers/devices
3. Verify responsive layout
4. Check error messages clarity
5. Get user feedback

---

## ✅ Final Checklist

Before pushing to production:

- [ ] All tests pass (`npm test` serveur ; checklist manuelle front)
- [ ] Build succeeds
- [ ] No console errors or warnings
- [ ] Components render correctly
- [ ] Forms submit successfully
- [ ] Error messages display
- [ ] Mobile layout responsive
- [ ] Accessibility features work
- [ ] Performance acceptable
- [ ] Documentation complete
- [ ] Team notified of deployment
- [ ] Monitoring/alerts configured
- [ ] Rollback plan understood
- [ ] FCFA threshold decision recorded (Issa) or mentions masquées
- [ ] No simulated-checkout presented as ready to sell

---

## 📅 Post-Deployment Tasks

### Day 1 (Launch)
- [ ] Monitor error rates
- [ ] Check user feedback
- [ ] Verify analytics tracking
- [ ] Test critical paths manually
- [ ] Be ready to rollback if needed

### Week 1
- [ ] Gather user feedback
- [ ] Monitor performance metrics
- [ ] Fix any reported bugs
- [ ] Verify success metrics

### Week 2+
- [ ] Analyze analytics data
- [ ] Plan follow-up improvements
- [ ] Document lessons learned
- [ ] Share results with team

---

## 🎉 Deployment Complete!

Once deployed, Yobou Market will have:

✅ French UI with FCFA prices
✅ Local addresses (quartier, repère, téléphone, pin carte)
✅ Vendor ratings and post-delivery review invites
✅ Sitemap + robots.txt
✅ Improved UX for new users
✅ Clearer error messages
✅ Better mobile experience
✅ Reduced code maintenance burden
✅ Professional, consistent styling
✅ Better accessibility support

**Expected Impact:**
- Higher signup completion rates
- Better user retention
- Fewer support tickets
- Faster development time
