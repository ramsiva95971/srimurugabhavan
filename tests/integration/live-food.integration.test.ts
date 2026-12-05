import 'dotenv/config';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/database/prisma';

const isLiveDbEnabled = process.env.RUN_LIVE_DB_TESTS === 'true';

describe.runIf(isLiveDbEnabled)('Live PostgreSQL Food Tracking Integration Tests', () => {
  const app = createApp();
  const testDate = '2099-01-15';
  let accessToken = '';
  let refreshToken = '';
  let restaurantId = '';
  let breakfastSessionId = '';
  let idliItemId = '';
  let sambarItemId = '';
  let rasamItemId = ''; // Lunch-only item
  let idliEntryId = '';

  beforeAll(async () => {
    // Clean up any leftover test session for 2099-01-15 before running
    const existingSessions = await prisma.mealSession.findMany({
      where: { businessDate: new Date(`${testDate}T00:00:00.000Z`) },
      select: { id: true },
    });
    const sessionIds = existingSessions.map((s) => s.id);
    if (sessionIds.length > 0) {
      await prisma.foodEntry.deleteMany({ where: { mealSessionId: { in: sessionIds } } });
      await prisma.mealSession.deleteMany({ where: { id: { in: sessionIds } } });
    }
  });

  afterAll(async () => {
    // Clean up test session & entries created during the live test run
    if (breakfastSessionId) {
      await prisma.foodEntry.deleteMany({ where: { mealSessionId: breakfastSessionId } });
      await prisma.mealSession.deleteMany({ where: { id: breakfastSessionId } });
    }
    // Restore configured units on seeded items so seeded state remains clean
    if (idliItemId) {
      await prisma.foodItem.update({
        where: { id: idliItemId },
        data: { unitType: null, customUnitName: null },
      });
    }
    if (sambarItemId) {
      await prisma.foodItem.update({
        where: { id: sambarItemId },
        data: { unitType: null, customUnitName: null },
      });
    }
    await prisma.$disconnect();
  });

  it('1. Owner login succeeds and returns JWT access + refresh tokens', async () => {
    const email = process.env.SEED_OWNER_EMAIL ?? 'owner@srimurugabhavan.local';
    const password = process.env.SEED_OWNER_PASSWORD ?? 'ChangeMeImmediately!123';

    const res = await request(app).post('/api/v1/auth/login').send({ email, password });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.body.data.refreshToken).toBeTruthy();

    accessToken = res.body.data.accessToken;
    refreshToken = res.body.data.refreshToken;
    restaurantId = res.body.data.restaurant.id;
    expect(restaurantId).toBeTruthy();
  });

  it('2. Rejects unauthorized API access without token', async () => {
    const res = await request(app).get('/api/v1/food-items');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('3. Fetches all 3 meal types with 26 total assignments', async () => {
    const res = await request(app)
      .get('/api/v1/meal-types')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(3);

    const breakfast = res.body.data.find((m: { code: string }) => m.code === 'BREAKFAST');
    const lunch = res.body.data.find((m: { code: string }) => m.code === 'LUNCH');
    const dinner = res.body.data.find((m: { code: string }) => m.code === 'DINNER');

    expect(breakfast.foodAssignments).toHaveLength(9);
    expect(lunch.foodAssignments).toHaveLength(9);
    expect(dinner.foodAssignments).toHaveLength(8);
  });

  it('4. Fetches 21 unique master food items', async () => {
    const res = await request(app)
      .get('/api/v1/food-items?limit=50')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    const items = res.body.data as Array<{ id: string; tamilName: string }>;
    idliItemId = items.find((i) => i.tamilName === 'இட்லி')!.id;
    sambarItemId = items.find((i) => i.tamilName === 'சாம்பார்')!.id;
    rasamItemId = items.find((i) => i.tamilName === 'ரசம்')!.id;

    expect(idliItemId).toBeTruthy();
    expect(sambarItemId).toBeTruthy();
    expect(rasamItemId).toBeTruthy();
    expect(res.body.meta.total).toBe(21);
  });

  it('5. Fetches breakfast menu items via mealCode filter', async () => {
    const res = await request(app)
      .get('/api/v1/food-items?mealCode=BREAKFAST&limit=50')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(9);
  });

  it('7. Creates a breakfast session for test date', async () => {
    const res = await request(app)
      .post('/api/v1/meal-sessions')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ businessDate: testDate, mealCode: 'BREAKFAST' });

    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('DRAFT');
    breakfastSessionId = res.body.data.id;
  });

  it('15. Rejects food entry when item unit is not configured', async () => {
    const res = await request(app)
      .post(`/api/v1/meal-sessions/${breakfastSessionId}/entries`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        foodItemId: idliItemId,
        cookedQty: '100',
        remainingQty: '20',
        wastageQty: '5',
      });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('UNIT_NOT_CONFIGURED');
  });

  it('6. Configures units for Idli (PIECES) and Sambar (LITRES)', async () => {
    const res1 = await request(app)
      .patch(`/api/v1/food-items/${idliItemId}/unit`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ unitType: 'PIECES' });
    expect(res1.status).toBe(200);
    expect(res1.body.data.unitType).toBe('PIECES');

    const res2 = await request(app)
      .patch(`/api/v1/food-items/${sambarItemId}/unit`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ unitType: 'LITRES' });
    expect(res2.status).toBe(200);
    expect(res2.body.data.unitType).toBe('LITRES');
  });

  it('16. Rejects food item not assigned to the selected meal (Rasam in Breakfast)', async () => {
    // Configure unit for Rasam temporarily so unit check doesn't mask assignment check
    await request(app)
      .patch(`/api/v1/food-items/${rasamItemId}/unit`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ unitType: 'LITRES' });

    const res = await request(app)
      .post(`/api/v1/meal-sessions/${breakfastSessionId}/entries`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        foodItemId: rasamItemId,
        cookedQty: '10',
        remainingQty: '2',
        wastageQty: '0',
      });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('FOOD_ITEM_NOT_ASSIGNED_TO_MEAL');

    await prisma.foodItem.update({
      where: { id: rasamItemId },
      data: { unitType: null },
    });
  });

  it('12-14. Rejects negative quantities, remaining > cooked, and remaining + wastage > cooked', async () => {
    const negRes = await request(app)
      .post(`/api/v1/meal-sessions/${breakfastSessionId}/entries`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ foodItemId: idliItemId, cookedQty: '-5', remainingQty: '0', wastageQty: '0' });
    expect(negRes.status).toBe(400);

    const remGtRes = await request(app)
      .post(`/api/v1/meal-sessions/${breakfastSessionId}/entries`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ foodItemId: idliItemId, cookedQty: '50', remainingQty: '60', wastageQty: '0' });
    expect(remGtRes.status).toBe(400);

    const sumGtRes = await request(app)
      .post(`/api/v1/meal-sessions/${breakfastSessionId}/entries`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ foodItemId: idliItemId, cookedQty: '100', remainingQty: '70', wastageQty: '40' });
    expect(sumGtRes.status).toBe(400);
  });

  it('8-11. Records cooked, remaining, wastage quantities and calculates soldQty on backend', async () => {
    const res1 = await request(app)
      .post(`/api/v1/meal-sessions/${breakfastSessionId}/entries`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        foodItemId: idliItemId,
        cookedQty: '100',
        remainingQty: '20',
        wastageQty: '5',
      });

    expect(res1.status).toBe(201);
    expect(Number(res1.body.data.soldQty)).toBe(75);
    idliEntryId = res1.body.data.id;

    // Add Sambar in LITRES to verify unit-separated reporting
    const res2 = await request(app)
      .post(`/api/v1/meal-sessions/${breakfastSessionId}/entries`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        foodItemId: sambarItemId,
        cookedQty: '15.500',
        remainingQty: '2.250',
        wastageQty: '0.250',
      });
    expect(res2.status).toBe(201);
    expect(Number(res2.body.data.soldQty)).toBe(13);
  });

  it('17-18. Rejects duplicate meal sessions and duplicate food entries', async () => {
    const dupSession = await request(app)
      .post('/api/v1/meal-sessions')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ businessDate: testDate, mealCode: 'BREAKFAST' });
    expect(dupSession.status).toBe(409);
    expect(dupSession.body.error.code).toBe('DUPLICATE_MEAL_SESSION');

    const dupEntry = await request(app)
      .post(`/api/v1/meal-sessions/${breakfastSessionId}/entries`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ foodItemId: idliItemId, cookedQty: '10', remainingQty: '0', wastageQty: '0' });
    expect(dupEntry.status).toBe(409);
    expect(dupEntry.body.error.code).toBe('DUPLICATE_FOOD_ENTRY');
  });

  it('19-20. Closes session and rejects updates to closed session', async () => {
    const closeRes = await request(app)
      .post(`/api/v1/meal-sessions/${breakfastSessionId}/close`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ notes: 'Breakfast closed' });
    expect(closeRes.status).toBe(200);
    expect(closeRes.body.data.status).toBe('CLOSED');

    const updateClosedRes = await request(app)
      .patch(`/api/v1/meal-sessions/${breakfastSessionId}/entries/${idliEntryId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ remainingQty: '10' });
    expect(updateClosedRes.status).toBe(409);
    expect(updateClosedRes.body.error.code).toBe('SESSION_CLOSED');
  });

  it('21-22. Reopens session with reason and verifies audit records in DB', async () => {
    const reopenRes = await request(app)
      .post(`/api/v1/meal-sessions/${breakfastSessionId}/reopen`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ reason: 'Correcting morning count' });

    expect(reopenRes.status).toBe(200);
    expect(reopenRes.body.data.status).toBe('DRAFT');

    const auditLogs = await prisma.auditLog.findMany({
      where: {
        entityType: 'MealSession',
        entityId: breakfastSessionId,
      },
      orderBy: { createdAt: 'asc' },
    });

    const actions = auditLogs.map((a) => a.action);
    expect(actions).toContain('MEAL_SESSION_CREATE');
    expect(actions).toContain('MEAL_SESSION_CLOSE');
    expect(actions).toContain('MEAL_SESSION_REOPEN');
  });

  it('23-24. Verifies daily food report and unit-separated aggregation', async () => {
    const dailyRes = await request(app)
      .get(`/api/v1/reports/food/daily?date=${testDate}`)
      .set('Authorization', `Bearer ${accessToken}`);

    expect(dailyRes.status).toBe(200);
    const totals = dailyRes.body.data.dailyTotalsByUnit as Array<{
      unitType: string;
      soldQty: string;
    }>;

    // Must have 2 separate unit buckets: PIECES (75.000) and LITRES (13.000), never summed together
    expect(totals).toHaveLength(2);
    expect(totals.find((t) => t.unitType === 'PIECES')?.soldQty).toBe('75.000');
    expect(totals.find((t) => t.unitType === 'LITRES')?.soldQty).toBe('13.000');

    const historyRes = await request(app)
      .get(`/api/v1/reports/food/history?fromDate=${testDate}&toDate=${testDate}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.meta.total).toBe(2);

    const wastageRes = await request(app)
      .get(`/api/v1/reports/food/wastage?fromDate=${testDate}&toDate=${testDate}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(wastageRes.status).toBe(200);
    expect(wastageRes.body.data.totalsByUnit).toHaveLength(2);

    // Cleanly logout refresh token
    const logoutRes = await request(app).post('/api/v1/auth/logout').send({ refreshToken });
    expect(logoutRes.status).toBe(200);
  });
});
