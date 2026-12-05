import 'dotenv/config';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/database/prisma';

const isLiveDbEnabled = process.env.RUN_LIVE_DB_TESTS === 'true';

describe.runIf(isLiveDbEnabled)('Live PostgreSQL Phase 8 Recipe Consumption Integration Tests', () => {
  const app = createApp();
  const testDate = '2099-05-10';
  let accessToken = '';
  let refreshToken = '';

  let foodItemId = '';
  let riceId = '';
  let chickenId = '';
  let oilId = '';
  let sessionId = '';

  afterAll(async () => {
    if (sessionId) {
      await prisma.foodEntry.deleteMany({ where: { mealSessionId: sessionId } });
      await prisma.mealSession.deleteMany({ where: { id: sessionId } });
    }
    const ingIds = [riceId, chickenId, oilId].filter(Boolean);
    if (ingIds.length > 0) {
      await prisma.stockTransaction.deleteMany({ where: { ingredientId: { in: ingIds } } });
      await prisma.foodRecipeItem.deleteMany({ where: { ingredientId: { in: ingIds } } });
      await prisma.ingredient.deleteMany({ where: { id: { in: ingIds } } });
    }
    if (foodItemId) {
      await prisma.mealFoodAssignment.deleteMany({ where: { foodItemId } });
      await prisma.foodItem.deleteMany({ where: { id: foodItemId } });
    }
    await prisma.$disconnect();
  });

  it('Authenticates owner', async () => {
    const email = process.env.SEED_OWNER_EMAIL ?? 'owner@srimurugabhavan.local';
    const password = process.env.SEED_OWNER_PASSWORD ?? 'ChangeMeImmediately!123';
    const res = await request(app).post('/api/v1/auth/login').send({ email, password });
    expect(res.status).toBe(200);
    accessToken = res.body.data.accessToken;
    refreshToken = res.body.data.refreshToken;
  });

  it('Maps Chicken Biryani recipe, keeps DRAFT stock untouched, deducts on CLOSE, reverses on REOPEN, and reports consumption', async () => {
    const suffix = Date.now();

    // 1. Create FoodItem (Chicken Biryani in PLATES)
    const foodRes = await request(app)
      .post('/api/v1/food-items')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        tamilName: `சிக்கன் பிரியாணி ${suffix}`,
        englishName: 'Chicken Biryani',
        unitType: 'PLATES',
        mealCodes: ['LUNCH'],
      });
    expect(foodRes.status).toBe(201);
    foodItemId = foodRes.body.data.id;

    // 2. Create Rice (KG), Chicken (KG), Oil (LITRES) with opening stock
    const mkIng = async (name: string, baseUnit: string, qty: string) => {
      const r = await request(app)
        .post('/api/v1/inventory/ingredients')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ name: `${name} ${suffix}`, baseUnit, reorderLevel: '2', lastUnitCost: '100' });
      expect(r.status).toBe(201);
      const id = r.body.data.id as string;
      const op = await request(app)
        .post('/api/v1/inventory/opening-stock')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ ingredientId: id, quantity: qty, unit: baseUnit, transactionDate: testDate });
      expect(op.status).toBe(201);
      return id;
    };

    riceId = await mkIng('Basmati Rice', 'KILOGRAMS', '20');
    chickenId = await mkIng('Chicken', 'KILOGRAMS', '15');
    oilId = await mkIng('Cooking Oil', 'LITRES', '5');

    // 3. Map Recipe: 250g Rice, 200g Chicken, 20ml Oil per plate
    for (const r of [
      { ingredientId: riceId, quantityPerFoodUnit: '250', unitType: 'GRAMS' },
      { ingredientId: chickenId, quantityPerFoodUnit: '200', unitType: 'GRAMS' },
      { ingredientId: oilId, quantityPerFoodUnit: '20', unitType: 'MILLILITRES' },
    ]) {
      const recRes = await request(app)
        .post('/api/v1/inventory/recipes')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ foodItemId, ...r });
      expect(recRes.status).toBe(201);
    }

    // 4. Create LUNCH session (DRAFT) and add 20 plates -> NO stock deducted yet!
    const sessRes = await request(app)
      .post('/api/v1/meal-sessions')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ businessDate: testDate, mealCode: 'LUNCH' });
    expect(sessRes.status).toBe(201);
    sessionId = sessRes.body.data.id;

    const entryRes = await request(app)
      .post(`/api/v1/meal-sessions/${sessionId}/entries`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ foodItemId, cookedQty: '20', remainingQty: '0', wastageQty: '0' });
    expect(entryRes.status).toBe(201);

    const riceBeforeClose = await prisma.ingredient.findUnique({ where: { id: riceId } });
    expect(riceBeforeClose!.currentStock.toFixed(3)).toBe('20.000');

    // 5. Close session -> deducts 5 KG Rice, 4 KG Chicken, 0.400 L Oil
    const closeRes = await request(app)
      .post(`/api/v1/meal-sessions/${sessionId}/close`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({});
    expect(closeRes.status).toBe(200);

    const [riceAfter, chickenAfter, oilAfter] = await Promise.all([
      prisma.ingredient.findUnique({ where: { id: riceId } }),
      prisma.ingredient.findUnique({ where: { id: chickenId } }),
      prisma.ingredient.findUnique({ where: { id: oilId } }),
    ]);
    expect(riceAfter!.currentStock.toFixed(3)).toBe('15.000');
    expect(chickenAfter!.currentStock.toFixed(3)).toBe('11.000');
    expect(oilAfter!.currentStock.toFixed(3)).toBe('4.600');

    // 6. Reopen session -> reverses exact deductions back to 20, 15, 5
    const reopenRes = await request(app)
      .post(`/api/v1/meal-sessions/${sessionId}/reopen`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ reason: 'Testing safe reversal' });
    expect(reopenRes.status).toBe(200);

    const riceReopened = await prisma.ingredient.findUnique({ where: { id: riceId } });
    expect(riceReopened!.currentStock.toFixed(3)).toBe('20.000');

    // 7. Re-close session -> deducts cleanly again (v2) and verify consumption report
    const recloseRes = await request(app)
      .post(`/api/v1/meal-sessions/${sessionId}/close`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({});
    expect(recloseRes.status).toBe(200);

    const reportRes = await request(app)
      .get(`/api/v1/inventory/reports/consumption?fromDate=${testDate}&toDate=${testDate}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.data.byMeal.length).toBeGreaterThanOrEqual(3);
    expect(reportRes.body.data.byFoodItem.length).toBeGreaterThanOrEqual(3);

    await request(app).post('/api/v1/auth/logout').send({ refreshToken });
  });
});
