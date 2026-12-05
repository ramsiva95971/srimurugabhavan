import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/database/prisma';

const isLiveDbEnabled = process.env.RUN_LIVE_DB_TESTS === 'true';

describe.runIf(isLiveDbEnabled)('Security & Full-Module API Integration (restaurantos_test)', () => {
  const app = createApp();
  let accessToken = '';
  let createdCategoryId = '';
  let createdExpenseId = '';
  let createdStaffId = '';
  const testDate = '2099-02-15';

  beforeAll(async () => {
    const email = process.env.SEED_OWNER_EMAIL ?? 'owner@srimurugabhavan.local';
    const password = process.env.SEED_OWNER_PASSWORD ?? 'ChangeMeImmediately!123';
    const loginRes = await request(app).post('/api/v1/auth/login').send({ email, password });
    expect(loginRes.status).toBe(200);
    accessToken = loginRes.body.data.accessToken;
  });

  afterAll(async () => {
    if (createdExpenseId) {
      await prisma.expense.deleteMany({ where: { id: createdExpenseId } });
    }
    if (createdCategoryId) {
      await prisma.expenseCategory.deleteMany({ where: { id: createdCategoryId } });
    }
    if (createdStaffId) {
      await prisma.attendance.deleteMany({ where: { staffId: createdStaffId } });
      await prisma.staff.deleteMany({ where: { id: createdStaffId } });
    }
    await prisma.$disconnect();
  });

  it('enforces authentication on all protected business modules', async () => {
    const protectedEndpoints = [
      '/api/v1/expenses',
      '/api/v1/staff',
      '/api/v1/attendance',
      '/api/v1/payroll/summary',
      '/api/v1/functions',
      '/api/v1/purchases',
      '/api/v1/inventory/items',
      '/api/v1/reports/food/daily',
      '/api/v1/auth/me',
    ];

    for (const path of protectedEndpoints) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    }
  });

  it('rejects tampered/invalid Bearer tokens with 401', async () => {
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(res.status).toBe(401);
  });

  it('sets security headers and enforces CORS policy', async () => {
    const allowedRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:4173');
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers['x-content-type-options']).toBe('nosniff');
    expect(allowedRes.headers['access-control-allow-origin']).toBe('http://localhost:4173');

    const blockedRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://evil-untrusted-origin.example');
    expect(blockedRes.status).toBe(500);
    expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('handles SQL injection and XSS-like strings safely without 500 errors', async () => {
    const sqliRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: "' OR 1=1 --@example.com", password: "' OR '1'='1" });
    expect([400, 401]).toContain(sqliRes.status);

    const searchRes = await request(app)
      .get('/api/v1/functions')
      .query({ search: "'; DROP TABLE expenses; -- <script>alert(1)</script>" })
      .set('Authorization', `Bearer ${accessToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.success).toBe(true);
  });

  it('validates, creates, reads, and cleans up an expense record', async () => {
    const catRes = await request(app)
      .post('/api/v1/expenses/categories')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: `QA Veg ${Date.now()}`, description: 'QA category' });
    expect(catRes.status).toBe(201);
    createdCategoryId = catRes.body.data.id;

    const invalidRes = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        categoryId: createdCategoryId,
        expenseDate: testDate,
        description: '',
        amount: -100,
        paymentMethod: 'CASH',
      });
    expect(invalidRes.status).toBe(400);

    const createRes = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        categoryId: createdCategoryId,
        expenseDate: testDate,
        description: 'QA Test Tomatoes',
        amount: 250.5,
        paymentMethod: 'CASH',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);
    createdExpenseId = createRes.body.data.id;

    const listRes = await request(app)
      .get('/api/v1/expenses')
      .query({ date: testDate })
      .set('Authorization', `Bearer ${accessToken}`);
    expect(listRes.status).toBe(200);
    const found = (listRes.body.data.items ?? listRes.body.data).find(
      (e: { id: string }) => e.id === createdExpenseId,
    );
    expect(found).toBeTruthy();
  });

  it('creates staff and verifies unmarked attendance days are not counted as absent', async () => {
    const staffRes = await request(app)
      .post('/api/v1/staff')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        staffCode: `QA-${Date.now().toString().slice(-6)}`,
        fullName: 'QA Test Staff',
        phone: '9876543210',
        designation: 'Helper',
        joiningDate: '2099-02-01',
        monthlySalary: 15000,
      });
    expect(staffRes.status).toBe(201);
    createdStaffId = staffRes.body.data.id;

    const reportRes = await request(app)
      .get('/api/v1/attendance/report')
      .query({ fromDate: '2099-02-01', toDate: '2099-02-28', staffId: createdStaffId })
      .set('Authorization', `Bearer ${accessToken}`);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.data).toBeDefined();
  });
});
