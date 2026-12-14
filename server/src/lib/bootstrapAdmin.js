'use strict';

// BOOTSTRAP_ADMIN_EMAILS — comma-separated list of emails that are
// promoted to ADMIN automatically when they register or log in.
//
// Why this exists: production has no demo/seed admin (seedIfEmpty
// leaves an empty production DB empty) and there is no public
// promotion endpoint, so the owner had no way to become admin on the
// live server. Setting e.g.
//   BOOTSTRAP_ADMIN_EMAILS=owner@example.com,second@example.com
// in the host environment (Render dashboard → Environment) and then
// registering/logging in with one of those emails grants ADMIN.
//
// Security note: whoever registers a listed email first gets admin,
// so list only emails you control, register promptly after setting
// the variable, and remove it once you are in and hosting/DB is
// persistent. Promotion is idempotent and audit-logged; existing
// ADMINs are left untouched, unlisted users are never changed.

function bootstrapAdminEmails(env = process.env) {
  return new Set(
    String(env.BOOTSTRAP_ADMIN_EMAILS || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

function isBootstrapAdminEmail(email, env = process.env) {
  if (!email) return false;
  return bootstrapAdminEmails(env).has(String(email).trim().toLowerCase());
}

// Promote `user` to ADMIN if their email is listed. Returns the
// (possibly updated) user. No-op for unlisted emails and for users
// who are already ADMIN (idempotent — safe on every login).
async function promoteBootstrapAdmin(prisma, user, source) {
  if (!user || user.role === 'ADMIN' || !isBootstrapAdminEmail(user.email)) {
    return user;
  }
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { role: 'ADMIN' },
    include: { vendor: true },
  });
  await prisma.adminAuditLog.create({
    data: {
      actorId: user.id,
      action: 'user.role.bootstrap',
      entityType: 'user',
      entityId: user.id,
      meta: JSON.stringify({
        email: user.email,
        from: user.role,
        to: 'ADMIN',
        source: source || 'unknown',
        via: 'BOOTSTRAP_ADMIN_EMAILS',
      }),
    },
  });
  console.log(
    `[bootstrap-admin] promoted ${user.email} ${user.role} -> ADMIN (${source || 'unknown'})`,
  );
  return updated;
}

module.exports = { bootstrapAdminEmails, isBootstrapAdminEmail, promoteBootstrapAdmin };
