import 'dotenv/config';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/database/prisma';

const isLiveDbEnabled = process.env.RUN_LIVE_DB_TESTS === 'true';

describe.runIf(isLiveDbEnabled)('Live PostgreSQL Phase 7 Inventory Integration Tests', () => {
  const app = createApp();
  let accessToken = '';
  let refreshToken = '';
  let ingredientId = '';
  let supplierId = '';
  let billId = '';

  afterAll(async () => {
    if (billId) {
      await prisma.stockTransaction.deleteMany({
        where: { ingredientId },
      });
      await prisma.purchaseReturn.deleteMany({ where: { purchaseBillId: billId } });
      await prisma.purchasePayment.deleteMany({ where: { purchaseBillId: billId } });
      await prisma.purchaseItem.deleteMany({ where: { purchaseBillId: billId } });
      await prisma.purchaseBill.deleteMany({ where: { id: billId } });
    }
    if (supplierId) {
      await prisma.supplier.deleteMany({ where: { id: supplierId } });
    }
    if (ingredientId) {
      await prisma.stockTransaction.deleteMany({ where: { ingredientId } });
      await prisma.foodRecipeItem.deleteMany({ where: { ingredientId } });
      await prisma.ingredient.deleteMany({ where: { id: ingredientId } });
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

  it('Creates ingredient, records opening stock, purchase in GRAMS->KG, return, consumption, wastage & prevents negative stock', async () => {
    // 1. Create Ingredient in KILOGRAMS
    const ingRes = await request(app)
      .post('/api/v1/inventory/ingredients')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name: `Test Toor Dal ${Date.now()}`,
        tamilName: 'துவரம் பருப்பு',
        baseUnit: 'KILOGRAMS',
        reorderLevel: '5',
        lastUnitCost: '140.00',
      });
    expect(ingRes.status).toBe(201);
    ingredientId = ingRes.body.data.id;

    // 2. Opening Stock: 10 KG
    const openRes = await request(app)
      .post('/api/v1/inventory/opening-stock')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        ingredientId,
        quantity: '10',
        unit: 'KILOGRAMS',
        unitCost: '140.00',
        transactionDate: '2099-04-01',
      });
    expect(openRes.status).toBe(201);
    expect(Number(openRes.body.data.ingredient.currentStock)).toBe(10);

    // 3. Purchase Bill linked to Ingredient: 5000 GRAMS (= 5 KG) -> Stock = 15 KG
    const supRes = await request(app)
      .post('/api/v1/purchases/suppliers')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: `Test Dal Supplier ${Date.now()}` });
    expect(supRes.status).toBe(201);
    supplierId = supRes.body.data.id;

    const billRes = await request(app)
      .post('/api/v1/purchases/bills')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        supplierId,
        billNumber: `INV-P7-${Date.now()}`,
        billDate: '2099-04-02',
        items: [
          {
            ingredientId,
            inputUnit: 'GRAMS',
            itemName: 'Toor Dal',
            quantity: '5000',
            unitLabel: 'GRAMS',
            unitPrice: '0.15',
          },
        ],
      });
    expect(billRes.status).toBe(201);
    billId = billRes.body.data.id;

    // 4. Purchase Return: 1000 GRAMS (= 1 KG) -> Stock = 14 KG
    const retRes = await request(app)
      .post(`/api/v1/purchases/bills/${billId}/returns`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        returnDate: '2099-04-03',
        returnAmount: '150.00',
        ingredientId,
        returnQuantity: '1000',
        inputUnit: 'GRAMS',
        reason: '1 kg wet pack returned',
      });
    expect(retRes.status).toBe(201);

    // 5. Manual Consumption: 3.5 KG -> Stock = 10.5 KG
    const consRes = await request(app)
      .post('/api/v1/inventory/consumption')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        ingredientId,
        quantity: '3.5',
        unit: 'KILOGRAMS',
        transactionDate: '2099-04-04',
      });
    expect(consRes.status).toBe(201);
    expect(Number(consRes.body.data.ingredient.currentStock)).toBe(10.5);

    // 6. Wastage without reason rejected (400), with reason accepted (0.5 KG -> Stock = 10 KG)
    const badWaste = await request(app)
      .post('/api/v1/inventory/wastage')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        ingredientId,
        quantity: '0.5',
        transactionDate: '2099-04-04',
        reason: '',
      });
    expect(badWaste.status).toBe(400);

    const wasteRes = await request(app)
      .post('/api/v1/inventory/wastage')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        ingredientId,
        quantity: '0.5',
        transactionDate: '2099-04-04',
        reason: 'Spilled during prep',
      });
    expect(wasteRes.status).toBe(201);
    expect(Number(wasteRes.body.data.ingredient.currentStock)).toBe(10);

    // 7. Reject negative stock on over-consumption
    const overConsume = await request(app)
      .post('/api/v1/inventory/consumption')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        ingredientId,
        quantity: '50',
        transactionDate: '2099-04-04',
      });
    expect(overConsume.status).toBe(422);
    expect(overConsume.body.error.code).toBe('INSUFFICIENT_STOCK');

    // 8. Verify Stock Dashboard
    const dashRes = await request(app)
      .get('/api/v1/inventory/dashboard')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(dashRes.status).toBe(200);
    const item = dashRes.body.data.items.find((i: { id: string }) => i.id === ingredientId);
    expect(item.openingQty).toBe('10.000');
    expect(item.purchasedQty).toBe('5.000');
    expect(item.returnedQty).toBe('1.000');
    expect(item.consumedQty).toBe('3.500');
    expect(item.wastageQty).toBe('0.500');
    expect(item.currentStock).toBe('10.000');

    await request(app).post('/api/v1/auth/logout').send({ refreshToken });
  });
});
