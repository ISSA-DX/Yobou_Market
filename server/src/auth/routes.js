const express = require('express');
const bcrypt = require('bcrypt');
const { z } = require('zod');
const { prisma } = require('../prisma');
const { signAccess, verifyRefresh, refreshTtlMs } = require('./jwt');
const { issueRefreshSession, findRefreshSession, revokeFamily, revokeRefreshToken, revokeAllUserSessions } = require('../lib/refreshSessions');
const { registerCustomer, login } = require('../lib/validators');
const { requireAuth } = require('./middleware');
const { rateLimit, loginGuard } = require('../lib/rateLimit');
const { issueResetLink, consumeResetToken, issuedBeforePasswordChange } = require('../lib/passwordReset');
const { claimMainAdminIfEligible, hashKey } = require('../lib/adminAccess');
const { issueVerificationLink, consumeVerificationToken } = require('../lib/emailVerification');

const router = express.Router();

// Current Terms of Service version (see server/public/terms.html).
const TERMS_VERSION = '2026-10';

// Brute-force / spam protection on the public endpoints.
// Generous per IP: many phones share one carrier IP (CGNAT). Brute force on
// a single account is stopped by loginGuard instead.
const authLimiter = rateLimit({ name: 'auth', windowMs: 15 * 60 * 1000, max: 100 });
const resetLimiter = rateLimit({ name: 'reset', windowMs: 60 * 60 * 1000, max: 10 });
const guestLimiter = rateLimit({ name: 'guest', windowMs: 60 * 60 * 1000, max: 60 });
// Admin direct registration is a privileged bootstrap path: keep it
// much tighter than ordinary auth to slow allowlist probing.
const adminRegisterLimiter = rateLimit({ name: 'admin-register', windowMs: 60 * 60 * 1000, max: 10 });

const REFRESH_COOKIE = 'yobou_rt';

// Transfer a guest user's cart into a freshly-logged-in user's cart.
// Keeps the (productId, variantId) row count minimal: existing identical
// rows are incremented (capped at 99 to match cartAdd's validator) and
// the guest rows are deleted. Called from /login when the request had
// a guest refresh cookie. No-op when the cookie sub equals the new
// user.id (the visitor re-logged-in as themselves, not as a new user).
async function transferGuestCart(guestId, newId) {
  if (!guestId || guestId === newId) return 0;
  const items = await prisma.cartItem.findMany({
    where: { userId: guestId },
    include: { variant: { select: { active: true } } },
  });
  if (items.length === 0) return 0;
  for (const item of items) {
    // A variant deactivated since the guest carted it must not enter
    // the signed-in cart (same rule as POST /api/cart).
    if (item.variant && item.variant.active === false) continue;
    const existing = await prisma.cartItem.findFirst({
      where: {
        userId: newId,
        productId: item.productId,
        variantId: item.variantId || null,
        variantKey: item.variantId || '',
      },
    });
    const mergedQty = Math.min(99, (existing?.quantity || 0) + item.quantity);
    if (existing) {
      await prisma.cartItem.update({
        where: { id: existing.id },
        data: {
          quantity: mergedQty,
          // The destination user's existing selection intent ALWAYS wins.
          // If they had this row unchecked (saved-for-later), it stays
          // unchecked even when the guest's copy was selected — we never
          // silently flip a customer's saved-for-later decision because
          // a guest with a different mind touched the same SKU. An
          // earlier version used `existing.selectedForCheckout ||
          // item.selectedForCheckout`, which had the opposite effect:
          // any checked guest copy would force-check the destination's
          // saved-for-later row. The merge-existing test in
          // cart-selection.test.js guards against the regression.
          selectedForCheckout: existing.selectedForCheckout,
        },
      });
    } else {
      await prisma.cartItem.create({
        data: {
          userId: newId,
          productId: item.productId,
          variantId: item.variantId || null,
          variantKey: item.variantId || '',
          quantity: Math.min(99, item.quantity),
          // Carry over the guest's selection intent — if they
          // deliberately unchecked the row before logging in, the
          // destination cart row stays unchecked.
          selectedForCheckout: item.selectedForCheckout,
        },
      });
    }
  }
  await prisma.cartItem.deleteMany({ where: { userId: guestId } });
  return items.length;
}

// Guest users are real User rows with a generated address — see
// POST /guest. This is the one place that defines what "guest" means.
const GUEST_EMAIL = /^guest-[0-9a-f]+@guest\.local$/;
function isGuestUser(user) {
  return Boolean(user && user.role === 'CUSTOMER' && GUEST_EMAIL.test(user.email || ''));
}

// Move a guest's saved addresses to the account they just signed in to
// or created. The account's own default address stays the default.
async function transferGuestAddresses(guestId, newId) {
  if (!guestId || guestId === newId) return 0;
  const hasOwn = (await prisma.address.count({ where: { userId: newId } })) > 0;
  const moved = await prisma.address.updateMany({
    where: { userId: guestId },
    data: { userId: newId, ...(hasOwn ? { isDefault: false } : {}) },
  });
  return moved.count;
}

// The visitor's current session, read from the refresh cookie. Returns
// null when there is no cookie, it is invalid/expired, or it was revoked
// by a password change.
async function sessionUserFromCookie(req) {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) return null;
  try {
    const payload = verifyRefresh(token);
    const user = await prisma.user.findUnique({ where: { id: payload.sub }, include: { vendor: true } });
    if (!user || user.disabledAt || issuedBeforePasswordChange(user, payload.iat)) return null;
    return user;
  } catch {
    return null;
  }
}

// When a guest signs in or registers, carry their cart and addresses
// into the account. Only a GUEST's data is ever merged — signing in as
// a second real account on a shared phone must not mix two customers.
async function mergeGuestInto(req, user) {
  const prior = await sessionUserFromCookie(req);
  if (!prior || prior.id === user.id || !isGuestUser(prior)) return;
  await transferGuestCart(prior.id, user.id);
  await transferGuestAddresses(prior.id, user.id);
}

function refreshCookieOptions(remember=false) {
  // Cross-site cookie policy. When the refresh cookie is issued, every
  // subsequent XHR/fetch from a real client has to carry it back so
  // /api/auth/refresh can mint a new access token before page-level
  // requests 401. On the Android Capacitor WebView the document origin
  // is `https://localhost/` while the API host is
  // `https://yobou-server.onrender.com/` — a CROSS-SITE request from the
  // browser's perspective. With `SameSite=Lax` the browser silently
  // strips the refresh cookie on programmatic fetch() calls (Lax only
  // permits top-level navigation GETs), so the refresh round-trip
  // always returns `BAD_REFRESH` and the user is kicked back to the
  // login screen mid-session. The Yobou fix: in production (or when an
  // explicit CORS_ORIGIN is set) emit `SameSite=None; Secure` which is
  // universally accepted for cross-site XHR/fetch. The HTTP-only +
  // /api/auth path-scoped + 7-day TTL keeps the cookie's blast radius
  // identical to the original `Lax` cookie — only the cross-site
  // delivery rule changes.
  //
  // Browsers reject `SameSite=None` unless the cookie is also `Secure`
  // (HTTPS). So the cross-site policy is only used in production (or a
  // staging host on HTTPS that opts in with CROSS_SITE_COOKIES=1). Local
  // development goes through the Vite proxy — same-site — where `Lax`
  // over plain http is correct. (Previously any CORS_ORIGIN switched dev
  // to `None` without `Secure`, which browsers silently dropped: every
  // page refresh signed the user out.)
  const isProduction = process.env.NODE_ENV === 'production';
  const crossOrigin = isProduction || process.env.CROSS_SITE_COOKIES === '1';
  return {
    httpOnly: true,
    sameSite: crossOrigin ? 'none' : 'lax',
    secure: crossOrigin,
    maxAge: refreshTtlMs(remember),
    path: '/api/auth',
  };
}
async function issueSession(req, res, user, remember=false) {
  const { token } = await issueRefreshSession(user, { remember, userAgent: req.headers?.['user-agent'] });
  res.cookie(REFRESH_COOKIE, token, refreshCookieOptions(remember));
}
function clearRefreshCookie(res) {
  const { maxAge, ...opts } = refreshCookieOptions(false);
  res.clearCookie(REFRESH_COOKIE, opts);
}

const rememberFrom = (req, fallback=false) => req.body?.remember === undefined ? fallback : req.body.remember === true;
function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    emailVerified: Boolean(user.emailVerifiedAt),
    language: user.language,
    currency: user.currency,
    theme: user.theme,
    isGuest: isGuestUser(user),
    notifyOrderUpdates: user.notifyOrderUpdates,
    notifyPromotions: user.notifyPromotions,
    notifyShipping: user.notifyShipping,
    marketingConsent: user.marketingConsent,
    // Extended vendor summary so the partner profile page can render
    // businessName / phone / categories / licenseUrl without an extra
    // round-trip. `categories` is stored as a JSON string in SQLite —
    // we parse it on the way out so the SPA gets a real array.
    vendor: user.vendor
      ? {
          id: user.vendor.id,
          businessName: user.vendor.businessName,
          status: user.vendor.status,
          phone: user.vendor.phone || null,
          licenseUrl: user.vendor.licenseUrl || null,
          categories: parseCategories(user.vendor.categories),
        }
      : null,
  };
}

function parseCategories(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

// checkVendorStatus gates a vendor's session. PENDING is intentionally
// NOT blocked — newly-registered vendors need to log in so they can see
// the "awaiting approval" status page. REJECTED and SUSPENDED are still
// hard blocks: those are terminal statuses that the admin uses to take
// access away.
function checkVendorStatus(user, res) {
  if (user.role === 'VENDOR') {
    if (!user.vendor) return res.status(403).json({ error: 'VENDOR_RECORD_MISSING' });
    if (user.vendor.status === 'REJECTED') return res.status(403).json({ error: 'VENDOR_REJECTED' });
    if (user.vendor.status === 'SUSPENDED') return res.status(403).json({ error: 'VENDOR_SUSPENDED' });
  }
  return null;
}

// True when checkVendorStatus would refuse this vendor a session.
function isBlockedVendor(user) {
  return user.role === 'VENDOR' && (!user.vendor || ['REJECTED', 'SUSPENDED'].includes(user.vendor.status));
}

function checkAccountDisabled(user, res) {
  if (user.disabledAt) {
    return res.status(403).json({ error: 'ACCOUNT_DISABLED' });
  }
  return null;
}

router.post('/register', authLimiter, async (req, res, next) => {
  try {
    const raw = registerCustomer.parse(req.body);
    const data = { ...raw, email: normalizeEmail(raw.email) };
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) return res.status(409).json({ error: 'EMAIL_TAKEN' });
    const passwordHash = await bcrypt.hash(data.password, 12);
    let user = await prisma.user.create({
      data: {
        email: data.email,
        name: data.name,
        passwordHash,
        role: 'CUSTOMER',
        // Consent is recorded when the client sends it (current apps make
        // the checkbox mandatory; older app versions don't send it).
        ...(req.body?.acceptTerms === true ? { acceptedTermsAt: new Date(), termsVersion: TERMS_VERSION } : {}),
      },
      include: { vendor: true },
    });
    // P0: registration never grants admin. Email verification is issued;
    // the main-admin claim (verified email only) happens on login/verify.
    await issueVerificationLink(user).catch(() => {});
    await mergeGuestInto(req, user);
    await issueSession(req, res, user, rememberFrom(req, true));
    res.status(201).json({ accessToken: signAccess(user), user: publicUser(user) });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    if (err.code === 'P2002') return res.status(409).json({ error: 'ACCOUNT_EXISTS_USE_LOGIN' });
    next(err);
  }
});

// POST /api/auth/admin/register — create an ADMIN account directly
// from the admin portal (no shopping account first). Protected by the
// BOOTSTRAP_ADMIN_EMAILS allowlist: only a listed email may register
// here, and it is created as ADMIN with an audit row. Unlisted emails
// are refused and NO account is created. Existing accounts are never
// modified by this endpoint (use login, which promotes listed users,
// or forgot-password). Security note (same as bootstrap promotion):
// whoever registers a listed email first gets admin — list only
// emails you control, register promptly, remove the env once in.
router.post('/admin/register', adminRegisterLimiter, (_req, res) => {
  // P0: public admin registration is closed. Admins exist only via a
  // main-admin invite key (POST /api/auth/admin-invite/accept). Generic
  // response — no allowlist/existence oracle.
  return res.status(403).json({ error: 'ADMIN_INVITE_REQUIRED' });
});

// POST /api/auth/admin-invite/accept { email, key, name?, password }
// Email-bound, single-use, expiring key created by MAIN. Existing
// account: password must match. New account: password >= 12 chars.
// Grant activates only after email verification.
const inviteAccept = z.object({
  email: z.string().trim().email().max(200),
  key: z.string().trim().min(10).max(200),
  name: z.string().trim().min(1).max(120).optional(),
  password: z.string().min(8).max(128),
  remember: z.boolean().optional(),
});
router.post('/admin-invite/accept', adminRegisterLimiter, async (req, res, next) => {
  try {
    const data = inviteAccept.parse(req.body || {});
    const email = normalizeEmail(data.email);
    const invite = await prisma.adminInvite.findUnique({ where: { keyHash: hashKey(data.key) } });
    const invalid = () => res.status(400).json({ error: 'INVITE_INVALID' });
    if (!invite || invite.status !== 'PENDING' || invite.expiresAt < new Date()
        || invite.email !== email) return invalid();
    let user = await prisma.user.findUnique({ where: { email }, include: { vendor: true } });
    if (user) {
      if (user.disabledAt) return invalid();
      if (!(await bcrypt.compare(data.password, user.passwordHash))) return invalid();
      const existingGrant = await prisma.adminGrant.findUnique({ where: { userId: user.id } });
      if (existingGrant && existingGrant.status === 'ACTIVE') return invalid();
    } else {
      if (data.password.length < 12) {
        return res.status(400).json({ error: 'ADMIN_PASSWORD_TOO_SHORT', minLength: 12 });
      }
      user = await prisma.user.create({
        data: {
          email, name: data.name || invite.name || email.split('@')[0],
          passwordHash: await bcrypt.hash(data.password, 12), role: 'CUSTOMER',
        },
        include: { vendor: true },
      });
    }
    const verified = Boolean(user.emailVerifiedAt);
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.adminInvite.updateMany({
        where: { id: invite.id, status: 'PENDING', expiresAt: { gte: new Date() } },
        data: { status: 'ACCEPTED', acceptedAt: new Date(), acceptedByUserId: user.id },
      });
      if (claimed.count === 0) { const e = new Error('INVITE_INVALID'); e.code = 'INVITE_INVALID'; throw e; }
      await tx.adminGrant.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id, tier: 'DELEGATE', permissions: invite.permissions,
          status: verified ? 'ACTIVE' : 'PENDING', grantedById: invite.createdById,
          expiresAt: invite.grantExpiresAt,
        },
        update: {
          tier: 'DELEGATE', permissions: invite.permissions,
          status: verified ? 'ACTIVE' : 'PENDING', grantedById: invite.createdById,
          expiresAt: invite.grantExpiresAt, revokedAt: null, revokeReason: null,
        },
      });
      if (verified) await tx.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
    });
    await prisma.adminAuditLog.create({
      data: {
        actorId: user.id, action: 'admin.invite.accepted', entityType: 'user', entityId: user.id,
        meta: JSON.stringify({ email, verified, permissions: invite.permissions }),
      },
    }).catch(() => {});
    if (!verified) await issueVerificationLink(user).catch(() => {});
    const fresh = await prisma.user.findUnique({ where: { id: user.id }, include: { vendor: true } });
    await issueSession(req, res, fresh, rememberFrom(req, true));
    return res.status(201).json({
      accessToken: signAccess(fresh), user: publicUser(fresh),
      adminGrant: verified ? 'ACTIVE' : 'PENDING_EMAIL_VERIFICATION',
    });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    if (err.code === 'INVITE_INVALID') return res.status(400).json({ error: 'INVITE_INVALID' });
    return next(err);
  }
});

// Email verification: confirm link token / resend (generic response).
router.post('/verify-email', resetLimiter, async (req, res, next) => {
  try {
    const { token } = z.object({ token: z.string().min(10).max(200) }).parse(req.body || {});
    let user = await consumeVerificationToken(token);
    user = await claimMainAdminIfEligible(user, 'verify-email');
    return res.json({ ok: true, email: user.email, role: user.role, emailVerified: true });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    if (err.message === 'EMAIL_TOKEN_INVALID') return res.status(400).json({ error: 'EMAIL_TOKEN_INVALID' });
    return next(err);
  }
});
router.post('/resend-verification', resetLimiter, async (req, res, next) => {
  try {
    const { email } = z.object({ email: z.string().trim().email().max(200) }).parse(req.body || {});
    const user = await prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
    if (user && !user.disabledAt && !user.emailVerifiedAt) {
      await await issueVerificationLink(user).catch(() => {});
    }
    return res.json({ ok: true });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT' });
    return next(err);
  }
});

router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const raw = login.parse(req.body);
    const data = { ...raw, email: normalizeEmail(raw.email) };
    const lockedFor = loginGuard.isLocked(data.email);
    if (lockedFor) {
      res.set('Retry-After', String(lockedFor));
      return res.status(429).json({ error: 'TOO_MANY_ATTEMPTS', retryAfterSec: lockedFor });
    }
    let user = await prisma.user.findUnique({
      where: { email: data.email },
      include: { vendor: true },
    });
    if (!user) {
      loginGuard.fail(data.email);
      return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    }
    const ok = await bcrypt.compare(data.password, user.passwordHash);
    if (!ok) {
      loginGuard.fail(data.email);
      return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
    }
    loginGuard.succeed(data.email);

    const disabledError = checkAccountDisabled(user, res);
    if (disabledError) return disabledError;

    // P0 main-admin claim: verified main email + no MAIN grant yet
    // (or legacy pre-model ADMIN). Never promotes anyone else.
    user = await claimMainAdminIfEligible(user, 'login');

    const vendorError = checkVendorStatus(user, res);
    if (vendorError) return vendorError;

    // Carry the guest's cart and addresses into this account (guest
    // sessions only — see mergeGuestInto). After the account checks:
    // a refused login must not mutate the account.
    await mergeGuestInto(req, user);

    await issueSession(req, res, user, rememberFrom(req, user.role === 'ADMIN'));
    res.json({ accessToken: signAccess(user), user: publicUser(user) });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

// POST /api/auth/guest — mint a silent guest user so visitors can
// browse, add-to-cart, and reach checkout without an account. We
// auto-create a User row with role=CUSTOMER, a randomly-generated
// email (`guest-<hex>@guest.local`), and an unusable password hash
// (random bytes through bcrypt — bcrypt.compare against a wrong password
// rejects). The refresh cookie is set so subsequent page loads stay
// signed in to the same guest.
//
// Why a real User row (vs. a token-only session): the cart, orders,
// and checkout endpoints all key off `req.user.id`. Creating a row
// means zero frontend branching for the cart flow — guest add-to-cart
// uses the same code path as a logged-in customer. The cost is empty
// User rows in the DB; a 30-day cleanup cron for role=CUSTOMER users
// with no orders is a Phase-2 follow-up.
router.post('/guest', guestLimiter, async (req, res, next) => {
  try {
    // Never replace a live session. A page that asks for a guest before
    // the app has finished restoring its session (or two pages asking at
    // once) gets the visitor's CURRENT user back — guest or signed in —
    // instead of a fresh guest that would overwrite the cookie and strand
    // their cart.
    const current = await sessionUserFromCookie(req);
    if (current && !current.disabledAt && !isBlockedVendor(current)) {
      await issueSession(req, res, current, true);
      return res.json({
        accessToken: signAccess(current),
        user: publicUser(current),
        isGuest: isGuestUser(current),
        resumed: true,
      });
    }

    const crypto = require('crypto');
    const guestId = crypto.randomBytes(12).toString('hex');
    const email = `guest-${guestId}@guest.local`;
    const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
    const user = await prisma.user.create({
      data: { email, name: 'Guest', passwordHash, role: 'CUSTOMER' },
      include: { vendor: true },
    });
    await issueSession(req, res, user, true);
    res.status(201).json({
      accessToken: signAccess(user),
      user: publicUser(user),
      isGuest: true,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE];
  if (!token) return res.status(401).json({ error: 'NO_REFRESH' });
  try {
    const payload = verifyRefresh(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      include: { vendor: true },
    });
    if (!user) return res.status(401).json({ error: 'USER_GONE' });
    // A password change/reset signs out every older session.
    if (issuedBeforePasswordChange(user, payload.iat)) {
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'SESSION_REVOKED' });
    }
    // DB-backed rotation. Legacy (pre-session-table) tokens have no
    // jti: accept once and migrate them into a tracked family.
    const session = payload.jti ? await findRefreshSession(token) : null;
    if (payload.jti) {
      if (!session || session.userId !== user.id || session.expiresAt <= new Date()) {
        clearRefreshCookie(res);
        return res.status(401).json({ error: 'SESSION_EXPIRED' });
      }
      if (session.revokedAt) {
        await revokeFamily(session.familyId);
        clearRefreshCookie(res);
        return res.status(401).json({ error: 'SESSION_REUSED' });
      }
    }

    const disabledError = checkAccountDisabled(user, res);
    if (disabledError) return disabledError;

    const vendorError = checkVendorStatus(user, res);
    if (vendorError) return vendorError;

    const remember = session ? session.remember : payload.rem !== false;
    const issued = await issueRefreshSession(user, { remember, familyId: session?.familyId || payload.fam, userAgent: req.headers?.['user-agent'] });
    if (session) await prisma.refreshSession.update({ where:{id:session.id}, data:{revokedAt:new Date(), replacedById:issued.session.id, lastUsedAt:new Date()} });
    res.cookie(REFRESH_COOKIE, issued.token, refreshCookieOptions(remember));
    res.json({ accessToken: signAccess(user), user: publicUser(user) });
  } catch {
    res.status(401).json({ error: 'BAD_REFRESH' });
  }
});

router.post('/logout', async (req, res) => {
  await revokeRefreshToken(req.cookies?.[REFRESH_COOKIE]).catch(()=>{});
  clearRefreshCookie(res);
  res.json({ ok: true });
});

const updateProfile = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  email: z.string().email().optional(),
  currentPassword: z.string().min(1).max(128).optional(),
  language: z.enum(['en', 'fr', 'es', 'de', 'zh']).optional(),
  currency: z.enum(['USD', 'EUR', 'GBP', 'CAD', 'XOF', 'CNY']).optional(),
  theme: z.enum(['light', 'dark', 'system']).optional(),
  notifyOrderUpdates: z.boolean().optional(),
  notifyPromotions: z.boolean().optional(),
  notifyShipping: z.boolean().optional(),
  marketingConsent: z.boolean().optional(),
});

router.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, ...data } = updateProfile.parse(req.body);
    let emailChanged = false;
    if (data.email) {
      data.email = normalizeEmail(data.email);
      if (data.email !== req.user.email) {
        // P0: email change needs password proof, resets verification,
        // and suspends any delegate grant until re-verified. This
        // closes the change-email-to-main-address squat.
        const me = await prisma.user.findUnique({ where: { id: req.user.id } });
        if (!currentPassword || !(await bcrypt.compare(currentPassword, me.passwordHash))) {
          return res.status(400).json({ error: 'CURRENT_PASSWORD_REQUIRED' });
        }
        const existing = await prisma.user.findFirst({
          where: { email: data.email, id: { not: req.user.id } },
        });
        if (existing) return res.status(409).json({ error: 'EMAIL_TAKEN' });
        emailChanged = true;
      } else {
        delete data.email;
      }
    }
    const user = await prisma.user.update({
      where: { id: req.user.id },
      data: { ...data, ...(emailChanged ? { emailVerifiedAt: null } : {}) },
      include: { vendor: true },
    });
    if (emailChanged) {
      await prisma.adminGrant.updateMany({
        where: { userId: user.id, tier: 'DELEGATE', status: 'ACTIVE' },
        data: { status: 'PENDING' },
      }).catch(() => {});
      await issueVerificationLink(user).catch(() => {});
    }
    res.json({ accessToken: signAccess(user), user: publicUser(user) });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    if (err.code === 'P2002') return res.status(409).json({ error: 'EMAIL_TAKEN' });
    next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

const changePassword = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const data = changePassword.parse(req.body);
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) return res.status(401).json({ error: 'UNAUTHENTICATED' });
    const ok = await bcrypt.compare(data.currentPassword, user.passwordHash);
    if (!ok) return res.status(400).json({ error: 'INVALID_CURRENT_PASSWORD' });
    if (data.currentPassword === data.newPassword) {
      return res.status(400).json({ error: 'PASSWORD_UNCHANGED' });
    }
    const passwordHash = await bcrypt.hash(data.newPassword, 12);
    const updated = await prisma.user.update({
      where: { id: req.user.id },
      // Revokes sessions on other devices; this one gets fresh tokens below.
      data: { passwordHash, passwordChangedAt: new Date() },
      include: { vendor: true },
    });
    await revokeAllUserSessions(updated.id);
    await issueSession(req, res, updated, true);
    res.json({ ok: true, accessToken: signAccess(updated) });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Forgot / reset password. The response never reveals whether an email is
// registered. Links go to the app matching the account's role.
// ---------------------------------------------------------------------------
router.post('/forgot-password', resetLimiter, async (req, res, next) => {
  try {
    const { email } = z.object({ email: z.string().trim().email().max(200) }).parse(req.body || {});
    const user = await prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
    if (user && !user.disabledAt && !/@guest\.local$/i.test(user.email)) {
      await issueResetLink(user);
    }
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    next(err);
  }
});

router.post('/reset-password', resetLimiter, async (req, res, next) => {
  try {
    const { token, password } = z.object({
      token: z.string().min(10).max(200),
      password: z.string().min(8).max(128),
    }).parse(req.body || {});
    const user = await consumeResetToken(token, password);
    loginGuard.succeed(user.email); // lift any lockout
    res.json({ ok: true, email: user.email, role: user.role });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: 'INVALID_INPUT', issues: err.issues });
    if (err.message === 'RESET_TOKEN_INVALID') return res.status(400).json({ error: 'RESET_TOKEN_INVALID' });
    next(err);
  }
});

module.exports = router;
