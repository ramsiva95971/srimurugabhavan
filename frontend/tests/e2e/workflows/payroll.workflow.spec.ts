import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { ensureAuth } from '../fixtures/auth';

function runTestDbSql(sql: string) {
  execSync(
    `docker exec restaurantos_postgres psql -U restaurantos -d restaurantos_test -c "${sql}"`,
    { stdio: 'ignore' },
  );
}

test.describe('Module 4: Payroll E2E Workflow (restaurantos_test)', () => {
  test.beforeAll(() => {
    runTestDbSql(
      "DELETE FROM salary_payments WHERE salary_record_id IN (SELECT id FROM salary_records WHERE staff_id IN (SELECT id FROM staff WHERE full_name LIKE 'PW-PAY-%')); DELETE FROM salary_advance_allocations WHERE salary_record_id IN (SELECT id FROM salary_records WHERE staff_id IN (SELECT id FROM staff WHERE full_name LIKE 'PW-PAY-%')); DELETE FROM salary_deductions WHERE salary_record_id IN (SELECT id FROM salary_records WHERE staff_id IN (SELECT id FROM staff WHERE full_name LIKE 'PW-PAY-%')); DELETE FROM salary_records WHERE staff_id IN (SELECT id FROM staff WHERE full_name LIKE 'PW-PAY-%'); DELETE FROM staff_advances WHERE staff_id IN (SELECT id FROM staff WHERE full_name LIKE 'PW-PAY-%'); DELETE FROM staff WHERE full_name LIKE 'PW-PAY-%';",
    );
  });

  test.afterAll(() => {
    runTestDbSql(
      "DELETE FROM salary_payments WHERE salary_record_id IN (SELECT id FROM salary_records WHERE staff_id IN (SELECT id FROM staff WHERE full_name LIKE 'PW-PAY-%')); DELETE FROM salary_advance_allocations WHERE salary_record_id IN (SELECT id FROM salary_records WHERE staff_id IN (SELECT id FROM staff WHERE full_name LIKE 'PW-PAY-%')); DELETE FROM salary_deductions WHERE salary_record_id IN (SELECT id FROM salary_records WHERE staff_id IN (SELECT id FROM staff WHERE full_name LIKE 'PW-PAY-%')); DELETE FROM salary_records WHERE staff_id IN (SELECT id FROM staff WHERE full_name LIKE 'PW-PAY-%'); DELETE FROM staff_advances WHERE staff_id IN (SELECT id FROM staff WHERE full_name LIKE 'PW-PAY-%'); DELETE FROM staff WHERE full_name LIKE 'PW-PAY-%';",
    );
  });

  test('issues advance, generates salary, deducts advance, records payment, verifies balance math, and persists on reload', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureAuth(page);

    // 1. Create isolated staff member with ₹20,000 monthly salary
    await page.goto('/staff');
    await page.getByRole('button', { name: /Add Staff/i }).click();
    const staffModal = page.getByRole('dialog', { name: 'Add Staff Member' });
    await staffModal.getByLabel(/Full Name/i).fill('PW-PAY-Staff');
    await staffModal.getByLabel(/Phone/i).fill('9876541111');
    await staffModal.getByLabel(/Designation/i).fill('Master Cook');
    await staffModal.getByLabel(/Monthly Salary/i).fill('20000');

    const staffRes = page.waitForResponse(
      (r) => r.url().endsWith('/api/v1/staff') && r.request().method() === 'POST',
    );
    await staffModal.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await staffRes).status()).toBe(201);
    await expect(staffModal).toBeHidden();

    // 2. Go to Payroll -> Advances tab -> Issue ₹3,000 advance
    await page.goto('/payroll');
    await page.getByRole('button', { name: /Advances \(/i }).click();
    await page.getByRole('button', { name: /Issue Advance/i }).click();
    const advModal = page.getByRole('dialog', { name: 'Issue Staff Advance' });
    const advStaffSelect = advModal.locator('select').first();
    const staffVal = await advStaffSelect
      .locator('option', { hasText: 'PW-PAY-Staff' })
      .getAttribute('value');
    await advStaffSelect.selectOption(staffVal!);
    await advModal.locator('input[type="number"]').first().fill('3000');

    const advRes = page.waitForResponse(
      (r) => r.url().endsWith('/api/v1/payroll/advances') && r.request().method() === 'POST',
    );
    await advModal.getByRole('button', { name: /Issue Advance/i }).click();
    expect((await advRes).status()).toBe(201);
    await expect(advModal).toBeHidden();

    // 3. Switch to Monthly Salaries -> Generate Salary for PW-PAY-Staff
    await page.getByRole('button', { name: /Monthly Salaries/i }).click();
    await page.getByRole('button', { name: /Generate Salary/i }).click();
    const genModal = page.getByRole('dialog', { name: /Generate Salary/i });
    const genSelect = genModal.locator('select').first();
    const genVal = await genSelect
      .locator('option', { hasText: 'PW-PAY-Staff' })
      .getAttribute('value');
    await genSelect.selectOption(genVal!);

    const genRes = page.waitForResponse(
      (r) => r.url().endsWith('/api/v1/payroll/salaries') && r.request().method() === 'POST',
    );
    await genModal.getByRole('button', { name: 'Generate', exact: true }).click();
    expect((await genRes).status()).toBe(201);
    await expect(genModal).toBeHidden();

    const salaryCard = page.locator('.card-surface', { hasText: 'PW-PAY-Staff' }).first();
    await expect(salaryCard.getByText('₹20,000.00').first()).toBeVisible();

    // 4. Deduct Advance ₹3,000 -> Net / Due becomes ₹17,000.00
    await salaryCard.getByRole('button', { name: /Deduct Adv/i }).click();
    const allocModal = page.getByRole('dialog', { name: /Deduct Advance: PW-PAY-Staff/i });
    await allocModal.getByPlaceholder('Deduct Amount (₹)').fill('3000');
    const allocRes = page.waitForResponse(
      (r) => r.url().includes('/allocate-advance') && r.request().method() === 'POST',
    );
    await allocModal.getByRole('button', { name: 'Deduct Advance', exact: true }).click();
    expect([200, 201]).toContain((await allocRes).status());
    await expect(allocModal).toBeHidden();
    await expect(salaryCard.getByText('₹17,000.00').first()).toBeVisible();

    // 5. Record Payment ₹7,000 -> Due becomes ₹10,000.00 (PARTIAL)
    await salaryCard.getByRole('button', { name: 'Pay', exact: true }).click();
    const payModal = page.getByRole('dialog', { name: /Pay Salary: PW-PAY-Staff/i });
    await payModal.locator('input[type="number"]').first().fill('7000');
    const payRes = page.waitForResponse(
      (r) => r.url().includes('/payments') && r.request().method() === 'POST',
    );
    await payModal.getByRole('button', { name: 'Record Payment', exact: true }).click();
    expect([200, 201]).toContain((await payRes).status());
    await expect(payModal).toBeHidden();
    await expect(salaryCard.getByText('₹10,000.00').first()).toBeVisible();

    // 6. Reload and verify persistence
    await page.reload();
    const reloadedCard = page.locator('.card-surface', { hasText: 'PW-PAY-Staff' }).first();
    await expect(reloadedCard.getByText('₹10,000.00').first()).toBeVisible();
    await expect(reloadedCard.getByText('PARTIAL')).toBeVisible();
  });
});
