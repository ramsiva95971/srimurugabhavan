import dotenv from 'dotenv';

dotenv.config();

process.env.NODE_ENV = 'test';

const DEFAULT_TEST_DB_URL =
  'postgresql://restaurantos:restaurantos_dev_password@127.0.0.1:5433/restaurantos_test?schema=public';

const configuredUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || '';
if (!configuredUrl || configuredUrl.includes('/restaurantos_db')) {
  process.env.DATABASE_URL = DEFAULT_TEST_DB_URL;
} else {
  process.env.DATABASE_URL = configuredUrl;
}

process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ?? 'test-access-secret-must-be-at-least-32-characters';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ?? 'test-refresh-secret-must-be-at-least-32-characters';
