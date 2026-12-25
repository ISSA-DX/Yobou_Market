# Yobou — 20 protections audit (2026-12-25)

Checklist from Issa's screenshots, audited against main `15d3a90`.
Status: OK = verified in code, FIXED = this PR, FLAG = Issa/ops action.

## Connexion et données (1-4)
1. Vraie connexion — OK: real auth, MAIN admin + invite-only delegates, email verification.
2. Mots de passe chiffrés — OK: bcrypt cost 12 everywhere (auth, vendors, deliveries, reset).
3. Clés API sur le serveur — OK: secrets via env; no live-key patterns in current tree; .env gitignored. FLAG: rotate screenshot-visible password; remove BOOTSTRAP_ADMIN_EMAILS after MAIN claimed.
4. Chacun ne voit que ses données — OK: requireAuth/requireRole, per-user queries.

## Formulaires et failles (5-8)
5. HTTPS partout — OK: Render/Cloudflare/GitHub Pages TLS + securityHeaders/HSTS.
6. Formulaires vérifiés côté serveur — OK: zod schemas on auth/profile/reset/invite.
7. Failles XSS bloquées — OK: no dangerouslySetInnerHTML in customer/admin/partner apps; uploads served nosniff + CSP sandbox.
8. Requêtes sécurisées (anti-SQL) — OK: Prisma parameterised; zero $queryRaw/$executeRaw in server/src.

## Sessions (9-12)
9. Tentatives limitées — OK: auth/reset/guest/admin-register/vendor/coupon/photo rate limits + loginGuard.
10. Protection CSRF — FIXED (partial): credentialed CORS no longer trusts LAN/loopback origins outside development/test; state-changing APIs require Bearer header; disallowed Origin gets 403 before routing. Remaining: cookie-only refresh/logout rely on Origin check — acceptable, monitor.
11. Cookies de session sécurisés — OK: httpOnly refresh cookie, SameSite=None+Secure cross-origin / Lax same-site, path-scoped, DB-backed rotating sessions, revocation on password change.
12. Liens de réinitialisation qui expirent — OK: SHA-256 hashed, 30 min, single-use conditional claim, newest-only.

## Fichiers et admin (13-16)
13. Fichiers envoyés limités — OK: multer memory, size+count limits, image re-encode path, 413 mapping.
14. Pages d'admin verrouillées — OK: router.use(requireAuth, requireRole('ADMIN')).
15. Prix revérifiés sur le serveur — OK: order totals recomputed from DB variant/product prices, zero-price guard, coupon evaluated server-side; delivery fee excluded (« à confirmer »), COD only.
16. Mode debug désactivé — FIXED: error stack/message only when NODE_ENV=development explicitly (previously leaked whenever NODE_ENV was unset). Unused helmet import removed.

## Paquets et historique (17-20)
17. Paquets à risque mis à jour — FLAG: multer ^1.4.5-lts.1 and prisma ^5.22 should be upgraded with lockfile regeneration + full test run (not done here: no local install/test execution in this session).
18. Paquets inutiles supprimés — FLAG: `cors` and `helmet` deps appear unused (custom CORS + securityHeaders); remove with lockfile regen.
19. Historique Git analysé — PARTIAL: current tree scanned for live-key/private-key/token patterns (none found); full-history scan still recommended (e.g. gitleaks in CI).
20. Clés qui ont fuité remplacées — FLAG ONLY: rotate screenshot-visible password, remove bootstrap env after MAIN claim, rotate any key ever pasted in chat/screenshots. No values recorded here.

## Tests
New server/tests/security-20.test.js covers LAN-origin CORS gating by
NODE_ENV. Full suite must run in CI before merge (not executed locally
in the audit session).
