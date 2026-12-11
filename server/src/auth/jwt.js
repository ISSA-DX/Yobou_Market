const jwt = require('jsonwebtoken');

const isProd = process.env.NODE_ENV === 'production';
const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || (isProd ? null : 'dev-access-secret-change-me');
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || (isProd ? null : 'dev-refresh-secret-change-me');

if (!ACCESS_SECRET || !REFRESH_SECRET) {
  throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set in production');
}

// Les deux secrets doivent faire au moins 32 caractères et être distincts.
// En production c'est une erreur fatale au démarrage ; en développement un
// avertissement (les fallbacks dev ci-dessus font 27 et 28 caractères :
// l'avertissement s'affichera à chaque démarrage en dev tant que de vrais
// secrets ne sont pas définis dans server/.env — c'est le comportement
// voulu, voir .env.example).
const MIN_JWT_SECRET_LENGTH = 32;
const jwtSecretProblems = [];
if (ACCESS_SECRET.length < MIN_JWT_SECRET_LENGTH) {
  jwtSecretProblems.push(`JWT_ACCESS_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters (got ${ACCESS_SECRET.length})`);
}
if (REFRESH_SECRET.length < MIN_JWT_SECRET_LENGTH) {
  jwtSecretProblems.push(`JWT_REFRESH_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters (got ${REFRESH_SECRET.length})`);
}
if (ACCESS_SECRET === REFRESH_SECRET) {
  jwtSecretProblems.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different');
}
if (jwtSecretProblems.length > 0) {
  const message = `Invalid JWT secret configuration: ${jwtSecretProblems.join('; ')}`;
  if (isProd) throw new Error(message);
  console.warn(`[auth] WARNING (development only): ${message} — set long random secrets in server/.env (see .env.example).`);
}

function signAccess(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role },
    ACCESS_SECRET,
    { expiresIn: process.env.JWT_ACCESS_TTL || '15m' }
  );
}

function signRefresh(user) {
  return jwt.sign(
    { sub: user.id, type: 'refresh' },
    REFRESH_SECRET,
    { expiresIn: process.env.JWT_REFRESH_TTL || '7d' }
  );
}

function verifyAccess(token) {
  return jwt.verify(token, ACCESS_SECRET);
}

function verifyRefresh(token) {
  return jwt.verify(token, REFRESH_SECRET);
}

module.exports = { signAccess, signRefresh, verifyAccess, verifyRefresh };
