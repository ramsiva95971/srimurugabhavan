import 'dotenv/config';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/database/prisma';

const isLiveDbEnabled = process.env.RUN_LIVE_DB_TESTS === 'true';

/**
 * Data-integrity regressions: concurrent balance writers, base-unit stock costing,
 * calendar-date validation, idempotent retries and append-only function payments.
 */
describe.runIf(isLiveDbEnabled)('Live PostgreSQL data-integrity safeguards', () => {
  const app = createApp();
  const suffix = Date.now();
  let accessToken = '';
  let supplierId = '';
  let ingredientId = '';
  let billId = '';
  let functionOrderId = '';
  const expenseDescriptions: string[] = [];

  const auth = () => ({ Authorization: `Bearer ${accessToken}` });

  afterAll(async () => {
    if (ingredientId) {
      await prisma.stockTransaction.deleteMany({ where: { ingredientId } });
    }
    if (billId) {
      await prisma.purchasePayment.deleteMany({ where: { purchaseBillId: billId } });
      await prisma.purchaseItem.deleteMany({ where: { purchaseBillId: billId } });
      await prisma.purchaseBill.deleteMany({ where: { id: billId } });
    }
    if (supplierId) await prisma.supplier.deleteMany({ where: { id: supplierId } });
    if (ingredientId) await prisma.ingredient.deleteMany({ where: { id: ingredientId } });
    if (functionOrderId) {
      await prisma.functionPayment.deleteMany({ where: { functionOrderId } });
      await prisma.functionItem.deleteMany({ where: { functionOrderId } });
      await prisma.functionOrder.deleteMany({ where: { id: functionOrderId } });
    }
    if (expenseDescriptions.length > 0) {
      await prisma.expense.deleteMany({ where: { description: { in: expenseDescriptions } } });
    }
    await prisma.$disconnect();
  });

  it('authenticates owner', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: process.env.SEED_OWNER_EMAIL ?? 'owner@srimurugabhavan.local',
        password: process.env.SEED_OWNER_PASSWORD ?? 'ChangeMeImmediately!123',
      });
    expect(res.status).toBe(200);
    accessToken = res.body.data.accessToken;
  });

  it('values purchased stock per base unit, not per purchase unit', async () => {
    const ingRes = await request(app)
      .post('/api/v1/inventory/ingredients')
      .set(auth())
      .send({ name: `INT Dal ${suffix}`, baseUnit: 'GRAMS' });
    expect(ingRes.status).toBe(201);
    ingredientId = ingRes.body.data.id;

    const supRes = await request(app)
      .post('/api/v1/purchases/suppliers')
      .set(auth())
      .send({ name: `INT Supplier ${suffix}` });
    expect(supRes.status).toBe(201);
    supplierId = supRes.body.data.id;

    // 5 kg at ₹60/kg into a GRAMS ingredient → 5000 g at ₹0.06/g (line total ₹300).
    const billRes = await request(app)
      .post('/api/v1/purchases/bills')
      .set(auth())
      .send({
        supplierId,
        billNumber: `INT-${suffix}`,
        billDate: '2099-07-01',
        items: [
          {
            ingredientId,
            inputUnit: 'KILOGRAMS',
            itemName: 'Toor dal',
            quantity: '5',
            unitLabel: 'kg',
            unitPrice: '60',
          },
        ],
      });
    expect(billRes.status).toBe(201);
    billId = billRes.body.data.id;
    expect(billRes.body.data.totalAmount).toBe('300');

    const ingredient = await prisma.ingredient.findUniqueOrThrow({ where: { id: ingredientId } });
    expect(ingredient.currentStock.toFixed(3)).toBe('5000.000');
    expect(ingredient.lastUnitCost.toFixed(2)).toBe('0.06');
  });

  it('keeps bill and supplier balances consistent under concurrent payments', async () => {
    const before = await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } });

    // Three ₹100 payments fired at once against a ₹300 bill.
    const results = await Promise.all(
      [1, 2, 3].map((n) =>
        request(app)
          .post(`/api/v1/purchases/bills/${billId}/payments`)
          .set(auth())
          .set('Idempotency-Key', `int-pay-${suffix}-${n}`)
          .send({ amount: '100', paymentDate: '2099-07-02', paymentMethod: 'CASH' }),
      ),
    );
    results.forEach((r) => expect(r.status).toBe(201));

    const bill = await prisma.purchaseBill.findUniqueOrThrow({
      where: { id: billId },
      include: { payments: true },
    });
    const paymentRowsTotal = bill.payments.reduce((sum, p) => sum + Number(p.amount), 0);
    expect(paymentRowsTotal).toBe(300);
    expect(bill.totalPaid.toFixed(2)).toBe('300.00');
    expect(bill.outstandingBalance.toFixed(2)).toBe('0.00');
    expect(bill.status).toBe('PAID');

    const after = await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId } });
    expect(before.outstandingBalance.minus(after.outstandingBalance).toFixed(2)).toBe('300.00');
  });

  it('rejects impossible calendar dates instead of shifting them', async () => {
    const res = await request(app).get('/api/v1/reports/food/daily?date=2026-02-31').set(auth());
    expect(res.status).toBe(400);
  });

  it('runs a double-submitted expense only once', async () => {
    const categories = await request(app).get('/api/v1/expenses/categories').set(auth());
    let categoryId = categories.body.data.find((c: { isActive: boolean }) => c.isActive)?.id;
    if (!categoryId) {
      const created = await request(app)
        .post('/api/v1/expenses/categories')
        .set(auth())
        .send({ name: `INT Category ${suffix}` });
      categoryId = created.body.data.id;
    }

    const description = `INT-IDEM-${suffix}`;
    expenseDescriptions.push(description);
    const payload = {
      categoryId,
      expenseDate: '2099-07-03',
      amount: '250',
      paymentMethod: 'CASH',
      description,
    };
    const key = `int-expense-${suffix}`;

    const results = await Promise.all(
      [1, 2].map(() =>
        request(app).post('/api/v1/expenses').set(auth()).set('Idempotency-Key', key).send(payload),
      ),
    );
    const statuses = results.map((r) => r.status).sort();
    // One request runs; the concurrent duplicate is either told it is in progress or replayed.
    expect(statuses[0]).toBe(201);
    expect([201, 409]).toContain(statuses[1]);
    expect(await prisma.expense.count({ where: { description } })).toBe(1);
  });

  it('refuses to delete a function order that has payments', async () => {
    const orderRes = await request(app)
      .post('/api/v1/functions')
      .set(auth())
      .send({
        customerName: `INT Customer ${suffix}`,
        customerPhone: '9876543210',
        eventType: 'BIRTHDAY',
        eventDate: '2099-07-10',
        eventLocation: 'Hall',
        guestCount: 50,
        agreedTotal: '10000',
      });
    expect(orderRes.status).toBe(201);
    functionOrderId = orderRes.body.data.id;

    const payRes = await request(app)
      .post(`/api/v1/functions/${functionOrderId}/payments`)
      .set(auth())
      .send({
        amount: '2000',
        paymentType: 'ADVANCE',
        paymentDate: '2099-07-01',
        paymentMethod: 'UPI',
      });
    expect(payRes.status).toBe(201);

    const delRes = await request(app).delete(`/api/v1/functions/${functionOrderId}`).set(auth());
    expect(delRes.status).toBe(409);
    expect(delRes.body.error.code).toBe('ORDER_HAS_PAYMENTS');
    expect(await prisma.functionPayment.count({ where: { functionOrderId } })).toBe(1);
  });
});
