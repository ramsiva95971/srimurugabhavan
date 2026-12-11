import { PrismaClient } from '@prisma/client';
import { env } from '../config/env';

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

function buildDatasourceUrl(rawUrl: string): string {
  // Supabase Session Pooler limits total clients (pool_size: 15 on free tier).
  // Cap Prisma's per-instance pool size so concurrent requests & zero-downtime deploys don't exhaust it.
  if (rawUrl.includes('pooler.supabase.com') && !rawUrl.includes('connection_limit=')) {
    const sep = rawUrl.includes('?') ? '&' : '?';
    return `${rawUrl}${sep}connection_limit=5&pool_timeout=20`;
  }
  return rawUrl;
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: {
      db: {
        url: buildDatasourceUrl(env.DATABASE_URL),
      },
    },
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
