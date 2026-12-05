import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/db';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-must-be-at-least-32-characters';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-must-be-at-least-32-characters';

vi.mock('../../src/database/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    owner: { findUnique: vi.fn() },
  },
}));

import { createApp } from '../../src/app';

const app = createApp();

describe('HTTP API security & health integration', () => {
  it('GET /api/v1/health returns 200 and requestId header', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('rejects unauthenticated access to protected business endpoints with 401', async () => {
    const endpoints = [
      { method: 'get' as const, path: '/api/v1/auth/me' },
      { method: 'get' as const, path: '/api/v1/food-items' },
      { method: 'get' as const, path: '/api/v1/meal-types' },
      { method: 'post' as const, path: '/api/v1/meal-sessions' },
      { method: 'get' as const, path: '/api/v1/reports/food/daily' },
    ];

    for (const ep of endpoints) {
      const res = await request(app)[ep.method](ep.path);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('MISSING_TOKEN');
    }
  });

  it('rejects malformed login payload with 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'not-an-email', password: '' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 ROUTE_NOT_FOUND for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });

  it('allows configured dev and preview origins and rejects untrusted origins via CORS', async () => {
    const allowed5173 = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowed5173.status).toBe(200);
    expect(allowed5173.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowed5173.headers['access-control-allow-credentials']).toBe('true');

    const allowed4173 = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:4173');
    expect(allowed4173.status).toBe(200);
    expect(allowed4173.headers['access-control-allow-origin']).toBe('http://localhost:4173');
    expect(allowed4173.headers['access-control-allow-credentials']).toBe('true');

    const rejected = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example.com');
    expect(rejected.status).toBe(500);
    expect(rejected.headers['access-control-allow-origin']).toBeUndefined();
  });
});
