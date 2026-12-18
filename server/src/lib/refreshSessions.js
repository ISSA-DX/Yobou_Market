const crypto = require('crypto');
const { prisma } = require('../prisma');
const { signRefresh, refreshTtlMs } = require('../auth/jwt');
const hash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
async function issueRefreshSession(user, { remember=false, familyId, userAgent } = {}) {
  const jti = crypto.randomUUID();
  const fam = familyId || crypto.randomUUID();
  const token = signRefresh(user, { remember, familyId: fam, jti });
  const session = await prisma.refreshSession.create({ data: {
    userId: user.id, tokenHash: hash(token), familyId: fam, remember: !!remember,
    expiresAt: new Date(Date.now() + refreshTtlMs(remember)),
    userAgent: userAgent ? String(userAgent).slice(0,300) : null,
  }});
  return { token, session };
}
async function findRefreshSession(token) {
  if (!token) return null;
  return prisma.refreshSession.findUnique({ where: { tokenHash: hash(token) } });
}
async function revokeFamily(familyId) {
  if (!familyId) return;
  await prisma.refreshSession.updateMany({ where:{familyId, revokedAt:null}, data:{revokedAt:new Date()} });
}
async function revokeRefreshToken(token) {
  const s = await findRefreshSession(token).catch(()=>null);
  if (s) await revokeFamily(s.familyId);
}
async function revokeAllUserSessions(userId) {
  await prisma.refreshSession.updateMany({ where:{userId, revokedAt:null}, data:{revokedAt:new Date()} });
}
module.exports = { issueRefreshSession, findRefreshSession, revokeFamily, revokeRefreshToken, revokeAllUserSessions, hashRefreshToken: hash };
