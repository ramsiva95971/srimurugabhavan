import dotenv from 'dotenv';

dotenv.config();

const DEFAULT_TEST_DB_URL =
  'postgresql://restaurantos:restaurantos_dev_password@127.0.0.1:5433/restaurantos_test?schema=public';

const targetDbUrl = process.env.TEST_DATABASE_URL || DEFAULT_TEST_DB_URL;

// Startup safety check: refuse to start if pointing to production/dev DB or anything other than restaurantos_test
const parsedUrl = new URL(targetDbUrl);
const dbName = parsedUrl.pathname.replace(/^\//, '');
if (dbName !== 'restaurantos_test' || targetDbUrl.includes('restaurantos_db')) {
  console.error(
    `[E2E-BACKEND] SAFETY ABORT: Refusing to start E2E backend against non-test database "${dbName}". Expected "restaurantos_test".`,
  );
  process.exit(1);
}

process.env.NODE_ENV = 'test';
process.env.HOST = '127.0.0.1';
process.env.PORT = process.env.E2E_BACKEND_PORT || '3001';
process.env.DATABASE_URL = targetDbUrl;
const extraOrigins = 'http://localhost:4174,http://127.0.0.1:4174';
process.env.CORS_ORIGINS = process.env.CORS_ORIGINS
  ? `${process.env.CORS_ORIGINS},${extraOrigins}`
  : extraOrigins;
process.env.SERVE_FRONTEND = 'false';

async function start() {
  const { createApp } = await import('../src/app');
  const { prisma } = await import('../src/database/prisma');

  const rows = await prisma.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`;
  const activeDb = rows[0]?.db;
  if (activeDb !== 'restaurantos_test') {
    console.error(
      `[E2E-BACKEND] SAFETY ABORT: Live PostgreSQL current_database() is "${activeDb}", expected "restaurantos_test".`,
    );
    await prisma.$disconnect();
    process.exit(1);
  }

  console.log(`[E2E-BACKEND] Verified current_database() = "${activeDb}"`);
  const app = createApp();
  const port = Number(process.env.PORT);
  app.listen(port, '127.0.0.1', () => {
    console.log(`[E2E-BACKEND] Isolated test backend listening on http://127.0.0.1:${port}`);
  });
}

start().catch((err) => {
  console.error('[E2E-BACKEND] Failed to start:', err);
  process.exit(1);
});
