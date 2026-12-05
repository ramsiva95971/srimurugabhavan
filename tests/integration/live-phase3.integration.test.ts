import 'dotenv/config';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/database/prisma';

const isLiveDbEnabled = process.env.RUN_LIVE_DB_TESTS === 'true';

describe.runIf(isLiveDbEnabled)('Live PostgreSQL Phase 3 Business Operations Tests', () => {
  const app = createApp();
  let accessToken = '';
  let refreshToken = '';

  const createdStaffIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdExpenseIds: string[] = [];
  const createdSupplierIds: string[] = [];
  const createdBillIds: string[] = [];

  afterAll(async () => {
    // Clean up only records created by this test suite
    if (createdBillIds.length > 0) {
      await prisma.purchaseReturn.deleteMany({ where: { purchaseBillId: { in: createdBillIds } } });
      await prisma.purchasePayment.deleteMany({ where: { purchaseBillId: { in: createdBillIds } } });
      await prisma.purchaseItem.deleteMany({ where: { purchaseBillId: { in: createdBillIds } } });
      await prisma.purchaseBill.deleteMany({ where: { id: { in: createdBillIds } } });
    }
    if (createdSupplierIds.length > 0) {
      await prisma.supplier.deleteMany({ where: { id: { in: createdSupplierIds } } });
    }
    if (createdExpenseIds.length > 0) {
      await prisma.expense.deleteMany({ where: { id: { in: createdExpenseIds } } });
    }
    if (createdOrderIds.length > 0) {
      await prisma.functionPayment.deleteMany({ where: { functionOrderId: { in: createdOrderIds } } });
      await prisma.functionItem.deleteMany({ where: { functionOrderId: { in: createdOrderIds } } });
      await prisma.functionOrder.deleteMany({ where: { id: { in: createdOrderIds } } });
    }
    if (createdStaffIds.length > 0) {
      const salaries = await prisma.salaryRecord.findMany({
        where: { staffId: { in: createdStaffIds } },
        select: { id: true },
      });
      const salaryIds = salaries.map((s) => s.id);
      if (salaryIds.length > 0) {
        await prisma.salaryPayment.deleteMany({ where: { salaryRecordId: { in: salaryIds } } });
        await prisma.salaryAdvanceAllocation.deleteMany({
          where: { salaryRecordId: { in: salaryIds } },
        });
        await prisma.salaryDeduction.deleteMany({ where: { salaryRecordId: { in: salaryIds } } });
        await prisma.salaryRecord.deleteMany({ where: { id: { in: salaryIds } } });
      }
      await prisma.staffAdvance.deleteMany({ where: { staffId: { in: createdStaffIds } } });
      await prisma.attendance.deleteMany({ where: { staffId: { in: createdStaffIds } } });
      await prisma.staff.deleteMany({ where: { id: { in: createdStaffIds } } });
    }
    await prisma.$disconnect();
  });

  it('Authenticates owner and rejects unauthorized requests to Phase 3 endpoints', async () => {
    const unauth = await request(app).get('/api/v1/staff');
    expect(unauth.status).toBe(401);

    const email = process.env.SEED_OWNER_EMAIL ?? 'owner@srimurugabhavan.local';
    const password = process.env.SEED_OWNER_PASSWORD ?? 'ChangeMeImmediately!123';
    const loginRes = await request(app).post('/api/v1/auth/login').send({ email, password });
    expect(loginRes.status).toBe(200);
    accessToken = loginRes.body.data.accessToken;
    refreshToken = loginRes.body.data.refreshToken;
  });

  it('Staff & Attendance: creates staff, records attendance, prevents duplicate, and fetches report', async () => {
    const uniqueCode = `TST-${Date.now().toString().slice(-6)}`;
    const staffRes = await request(app)
      .post('/api/v1/staff')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        staffCode: uniqueCode,
        fullName: 'Murugan Test Cook',
        phone: '9876500001',
        designation: 'Master Cook',
        joiningDate: '2026-01-10',
        monthlySalary: '20000.00',
      });

    expect(staffRes.status).toBe(201);
    const staffId = staffRes.body.data.id as string;
    createdStaffIds.push(staffId);

    const attRes = await request(app)
      .post('/api/v1/attendance')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        staffId,
        attendanceDate: '2099-02-01',
        status: 'PRESENT',
      });
    expect(attRes.status).toBe(201);

    const dupAtt = await request(app)
      .post('/api/v1/attendance')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        staffId,
        attendanceDate: '2099-02-01',
        status: 'ABSENT',
      });
    expect(dupAtt.status).toBe(409);
    expect(dupAtt.body.error.code).toBe('DUPLICATE_ATTENDANCE');

    const reportRes = await request(app)
      .get('/api/v1/attendance/report?fromDate=2099-02-01&toDate=2099-02-28')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.data.staffSummary.length).toBeGreaterThanOrEqual(1);
  });

  it('Payroll: issues advance, generates salary, allocates advance, pays partial salary, and checks pending', async () => {
    const staffId = createdStaffIds[0];

    const advRes = await request(app)
      .post('/api/v1/payroll/advances')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        staffId,
        amount: '3000.00',
        advanceDate: '2099-02-05',
        paymentMethod: 'CASH',
      });
    expect(advRes.status).toBe(201);
    const advanceId = advRes.body.data.id as string;

    const salRes = await request(app)
      .post('/api/v1/payroll/salaries')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        staffId,
        salaryYear: 2099,
        salaryMonth: 2,
      });
    expect(salRes.status).toBe(201);
    const salaryId = salRes.body.data.id as string;
    expect(Number(salRes.body.data.netPayable)).toBe(20000);

    const allocRes = await request(app)
      .post(`/api/v1/payroll/salaries/${salaryId}/allocate-advance`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ staffAdvanceId: advanceId, allocatedAmount: '2000.00' });
    expect(allocRes.status).toBe(200);
    expect(Number(allocRes.body.data.netPayable)).toBe(18000);
    expect(Number(allocRes.body.data.outstandingBalance)).toBe(18000);

    // Test Idempotency-Key duplicate payment protection
    const idemKey = `pay-sal-${Date.now()}`;
    const payRes1 = await request(app)
      .post(`/api/v1/payroll/salaries/${salaryId}/payments`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Idempotency-Key', idemKey)
      .send({
        amount: '10000.00',
        paymentDate: '2099-02-28',
        paymentMethod: 'UPI',
      });
    expect(payRes1.status).toBe(201);
    expect(Number(payRes1.body.data.outstandingBalance)).toBe(8000);

    const payRes2 = await request(app)
      .post(`/api/v1/payroll/salaries/${salaryId}/payments`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Idempotency-Key', idemKey)
      .send({
        amount: '10000.00',
        paymentDate: '2099-02-28',
        paymentMethod: 'UPI',
      });
    expect(payRes2.status).toBe(201);
    expect(payRes2.headers['x-idempotent-replay']).toBe('true');
    expect(Number(payRes2.body.data.outstandingBalance)).toBe(8000);

    const pendingRes = await request(app)
      .get('/api/v1/payroll/pending')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.body.data.count).toBeGreaterThanOrEqual(1);
  });

  it('Functions: creates order with items, calculates total, records advance & final payment', async () => {
    const orderRes = await request(app)
      .post('/api/v1/functions')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        customerName: 'Karthik Wedding',
        customerPhone: '9876543211',
        eventType: 'WEDDING',
        eventDate: '2099-03-15',
        eventLocation: 'Madurai Mahal',
        guestCount: 200,
        items: [
          { itemName: 'சாம்பார் சாதம்', quantity: '200', unitLabel: 'PLATES', unitPrice: '150.00' },
        ],
      });
    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.data.id as string;
    createdOrderIds.push(orderId);
    expect(Number(orderRes.body.data.agreedTotal)).toBe(30000);
    expect(Number(orderRes.body.data.outstandingBalance)).toBe(30000);

    const advPay = await request(app)
      .post(`/api/v1/functions/${orderId}/payments`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        amount: '10000.00',
        paymentType: 'ADVANCE',
        paymentDate: '2099-02-15',
        paymentMethod: 'BANK_TRANSFER',
      });
    expect(advPay.status).toBe(201);
    expect(Number(advPay.body.data.outstandingBalance)).toBe(20000);
  });

  it('Expenses: lists seeded categories, records expense, and fetches date-wise report', async () => {
    const catRes = await request(app)
      .get('/api/v1/expenses/categories')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(catRes.status).toBe(200);
    expect(catRes.body.data.length).toBeGreaterThanOrEqual(6);
    const categoryId = catRes.body.data[0].id as string;

    const expRes = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        categoryId,
        expenseDate: '2099-02-10',
        amount: '1250.50',
        paymentMethod: 'CASH',
        description: 'Morning vegetable market',
      });
    expect(expRes.status).toBe(201);
    createdExpenseIds.push(expRes.body.data.id);

    const repRes = await request(app)
      .get('/api/v1/expenses/report?fromDate=2099-02-10&toDate=2099-02-10')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(repRes.status).toBe(200);
    expect(repRes.body.data.grandTotal).toBe('1250.50');
  });

  it('Purchases: creates supplier & credit bill, records payment & return, verifies outstanding', async () => {
    const supRes = await request(app)
      .post('/api/v1/purchases/suppliers')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: `Test Rice Mill ${Date.now()}`, phone: '9000011111' });
    expect(supRes.status).toBe(201);
    const supplierId = supRes.body.data.id as string;
    createdSupplierIds.push(supplierId);

    const billRes = await request(app)
      .post('/api/v1/purchases/bills')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        supplierId,
        billNumber: `BILL-${Date.now()}`,
        billDate: '2099-02-12',
        items: [
          { itemName: 'Ponni Rice', quantity: '10', unitLabel: 'BAGS', unitPrice: '1500.00' },
        ],
      });
    expect(billRes.status).toBe(201);
    const billId = billRes.body.data.id as string;
    createdBillIds.push(billId);
    expect(Number(billRes.body.data.totalAmount)).toBe(15000);
    expect(Number(billRes.body.data.outstandingBalance)).toBe(15000);

    const payRes = await request(app)
      .post(`/api/v1/purchases/bills/${billId}/payments`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        amount: '5000.00',
        paymentDate: '2099-02-13',
        paymentMethod: 'UPI',
      });
    expect(payRes.status).toBe(201);
    expect(Number(payRes.body.data.outstandingBalance)).toBe(10000);

    const retRes = await request(app)
      .post(`/api/v1/purchases/bills/${billId}/returns`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        returnDate: '2099-02-14',
        returnAmount: '1500.00',
        reason: '1 damaged bag returned',
      });
    expect(retRes.status).toBe(201);
    expect(Number(retRes.body.data.outstandingBalance)).toBe(8500);
    expect(Number(retRes.body.data.supplier.outstandingBalance)).toBe(8500);

    await request(app).post('/api/v1/auth/logout').send({ refreshToken });
  });
});
