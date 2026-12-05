import 'dotenv/config';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/database/prisma';

const isLiveDbEnabled = process.env.RUN_LIVE_DB_TESTS === 'true';

describe.runIf(isLiveDbEnabled)('Live PostgreSQL Phase 10 Multi-Item Purchase & Return Tests', () => {
  const app = createApp();
  let accessToken = '';
  let refreshToken = '';
  let riceId = '';
  let oilId = '';
  let supplierId = '';
  let billId = '';

  afterAll(async () => {
    const ingIds = [riceId, oilId].filter(Boolean);
    if (ingIds.length > 0) {
      await prisma.stockTransaction.deleteMany({ where: { ingredientId: { in: ingIds } } });
    }
    if (billId) {
      await prisma.purchaseReturn.deleteMany({ where: { purchaseBillId: billId } });
      await prisma.purchasePayment.deleteMany({ where: { purchaseBillId: billId } });
      await prisma.purchaseItem.deleteMany({ where: { purchaseBillId: billId } });
      await prisma.purchaseBill.deleteMany({ where: { id: billId } });
    }
    if (supplierId) {
      await prisma.supplier.deleteMany({ where: { id: supplierId } });
    }
    if (ingIds.length > 0) {
      await prisma.ingredient.deleteMany({ where: { id: { in: ingIds } } });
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

  it('Records multi-item purchase bill with unit conversion, prevents duplicate via Idempotency-Key, and handles return', async () => {
    const suffix = Date.now();

    const riceRes = await request(app)
      .post('/api/v1/inventory/ingredients')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: `P10 Rice ${suffix}`, baseUnit: 'KILOGRAMS', lastUnitCost: '60' });
    expect(riceRes.status).toBe(201);
    riceId = riceRes.body.data.id;

    const oilRes = await request(app)
      .post('/api/v1/inventory/ingredients')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: `P10 Oil ${suffix}`, baseUnit: 'LITRES', lastUnitCost: '150' });
    expect(oilRes.status).toBe(201);
    oilId = oilRes.body.data.id;

    const supRes = await request(app)
      .post('/api/v1/purchases/suppliers')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: `P10 Wholesale ${suffix}` });
    expect(supRes.status).toBe(201);
    supplierId = supRes.body.data.id;

    const idemKey = `p10-bill-${suffix}`;
    const payload = {
      supplierId,
      billNumber: `P10-${suffix}`,
      billDate: '2099-06-01',
      items: [
        {
          ingredientId: riceId,
          inputUnit: 'GRAMS',
          itemName: 'Rice',
          quantity: '5000', // 5.000 KG
          unitLabel: 'GRAMS',
          unitPrice: '0.06', // 300.00
        },
        {
          ingredientId: oilId,
          inputUnit: 'MILLILITRES',
          itemName: 'Oil',
          quantity: '2500', // 2.500 L
          unitLabel: 'MILLILITRES',
          unitPrice: '0.16', // 400.00
        },
        {
          ingredientId: null,
          inputUnit: null,
          itemName: 'Packing Covers',
          quantity: '10',
          unitLabel: 'PACKS',
          unitPrice: '20.00', // 200.00
        },
      ],
    };

    const billRes1 = await request(app)
      .post('/api/v1/purchases/bills')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(billRes1.status).toBe(201);
    billId = billRes1.body.data.id;
    expect(Number(billRes1.body.data.totalAmount)).toBe(900);
    expect(billRes1.body.data.items).toHaveLength(3);

    // Replay same Idempotency-Key -> must return cached response without doubling stock
    const billRes2 = await request(app)
      .post('/api/v1/purchases/bills')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(billRes2.status).toBe(201);
    expect(billRes2.headers['x-idempotent-replay']).toBe('true');

    const [riceAfterBill, oilAfterBill] = await Promise.all([
      prisma.ingredient.findUnique({ where: { id: riceId } }),
      prisma.ingredient.findUnique({ where: { id: oilId } }),
    ]);
    expect(riceAfterBill!.currentStock.toFixed(3)).toBe('5.000');
    expect(oilAfterBill!.currentStock.toFixed(3)).toBe('2.500');

    // Return 1000 GRAMS (= 1.000 KG) Rice -> Rice stock = 4.000 KG, bill outstanding = 840.00
    const retRes = await request(app)
      .post(`/api/v1/purchases/bills/${billId}/returns`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        returnDate: '2099-06-02',
        returnAmount: '60.00',
        ingredientId: riceId,
        returnQuantity: '1000',
        inputUnit: 'GRAMS',
        reason: '1 kg torn bag',
      });
    expect(retRes.status).toBe(201);
    expect(Number(retRes.body.data.outstandingBalance)).toBe(840);

    const riceAfterReturn = await prisma.ingredient.findUnique({ where: { id: riceId } });
    expect(riceAfterReturn!.currentStock.toFixed(3)).toBe('4.000');

    await request(app).post('/api/v1/auth/logout').send({ refreshToken });
  });
});
