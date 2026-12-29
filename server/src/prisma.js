// Singleton PrismaClient — avoids exhausting connections in dev with hot reload.
const { PrismaClient } = require('@prisma/client');

const prisma = global.__prisma || new PrismaClient();
if (process.env.NODE_ENV !== 'production') global.__prisma = prisma;
if (!prisma.__instanceId) prisma.__instanceId = Math.random().toString(36).slice(2,8);

// Text search filter. SQLite's LIKE ignores case, PostgreSQL's does not:
// without `mode` a search for "bazin" misses "Bazin riche" in production.
// (`mode` is rejected by the SQLite client, so it is only added on Postgres.)
const isPostgres = () => /^postgres(ql)?:\/\//.test(process.env.DATABASE_URL || '');
const containsText = (term) => (isPostgres() ? { contains: term, mode: 'insensitive' } : { contains: term });

module.exports = { prisma, containsText };
