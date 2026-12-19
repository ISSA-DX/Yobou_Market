'use strict';
// DEPRECATED (P0): BOOTSTRAP_ADMIN_EMAILS no longer promotes anyone.
// It only names the main-admin email (first entry) when MAIN_ADMIN_EMAIL
// is unset; the one-time MAIN claim requires a verified email and no
// existing MAIN grant — see lib/adminAccess.js. Kept for import compat.
const { mainAdminEmail, isMainAdminEmail, claimMainAdminIfEligible } = require('./adminAccess');
const bootstrapAdminEmails = (env = process.env) =>
  new Set([mainAdminEmail(env)].filter(Boolean));
module.exports = {
  bootstrapAdminEmails,
  isBootstrapAdminEmail: isMainAdminEmail,
  promoteBootstrapAdmin: (_prisma, user, source) => claimMainAdminIfEligible(user, source),
};
