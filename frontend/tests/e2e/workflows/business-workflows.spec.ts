import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { ensureAuth } from '../fixtures/auth';

test.describe('Stage 3: End-to-End Business Workflows & Persistence', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureAuth(page);
  });

  test.afterAll(() => {
    try {
      execSync(
        [
          'docker exec restaurantos_postgres psql -U restaurantos -d restaurantos_test -c "',
          "DELETE FROM expenses WHERE description LIKE 'PW-WF-%';",
          "DELETE FROM expense_categories WHERE name LIKE 'PW-WF-%';",
          "DELETE FROM attendances WHERE staff_id IN (SELECT id FROM staff WHERE full_name LIKE 'PW-WF-%');",
          "DELETE FROM staff WHERE full_name LIKE 'PW-WF-%';",
          "DELETE FROM suppliers WHERE name LIKE 'PW-WF-%';",
          '"',
        ].join(' '),
        { stdio: 'ignore' },
      );
    } catch {
      // Ignore cleanup error if docker is unavailable
    }
  });

  test('Expenses & Reports: create multiple expenses, verify total ₹500.00, reload persistence, and verify Reports Centre total', async ({ page }) => {
    await page.goto('/expenses');

    // Entry 1: ₹345.50
    await page.getByRole('button', { name: /Add Expense/i }).click();
    const modal = page.getByRole('dialog', { name: 'Add Expense' });
    await modal.getByLabel(/Amount/i).fill('345.50');
    await modal.getByLabel(/Description/i).fill('PW-WF-Vegetables');
    const post1 = page.waitForResponse(
      (r) => r.url().includes('/api/v1/expenses') && r.request().method() === 'POST',
    );
    await modal.getByRole('button', { name: /Save Expense/i }).click();
    expect((await post1).status()).toBe(201);
    await expect(modal).toBeHidden();

    // Entry 2: ₹154.50 -> Total = ₹500.00
    await page.getByRole('button', { name: /Add Expense/i }).click();
    await modal.getByLabel(/Amount/i).fill('154.50');
    await modal.getByLabel(/Description/i).fill('PW-WF-Spices');
    const post2 = page.waitForResponse(
      (r) => r.url().includes('/api/v1/expenses') && r.request().method() === 'POST',
    );
    await modal.getByRole('button', { name: /Save Expense/i }).click();
    expect((await post2).status()).toBe(201);
    await expect(modal).toBeHidden();

    await expect(page.getByText('PW-WF-Vegetables').first()).toBeVisible();
    await expect(page.getByText('PW-WF-Spices').first()).toBeVisible();
    await expect(page.getByText('₹500.00').first()).toBeVisible();

    await page.reload();
    await expect(page.getByText('PW-WF-Vegetables').first()).toBeVisible();
    await expect(page.getByText('PW-WF-Spices').first()).toBeVisible();
    await expect(page.getByText('₹500.00').first()).toBeVisible();

    // Verify Reports Centre Expenses tab reflects ₹500.00
    await page.goto('/reports');
    await page.getByRole('button', { name: 'Daily', exact: true }).click();
    await page.getByRole('button', { name: 'Expenses', exact: true }).click();
    await expect(page.getByText('₹500.00').first()).toBeVisible();
  });

  test('Staff & Attendance: create staff, mark Present, save, reload persistence, and verify report', async ({ page }) => {
    await page.goto('/staff-attendance');
    await page.getByRole('button', { name: /Add Staff/i }).click();
    const modal = page.getByRole('dialog', { name: 'Add Staff Member' });

    await modal.getByLabel(/Full Name/i).fill('PW-WF-Staff');
    await modal.getByLabel(/Phone/i).fill('9876501234');
    await modal.getByRole('button', { name: 'Cook', exact: true }).click();
    await modal.getByLabel(/Monthly Salary/i).fill('18000');

    const staffResPromise = page.waitForResponse(
      (r) => r.url().endsWith('/api/v1/staff') && r.request().method() === 'POST',
    );
    await modal.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await staffResPromise).status()).toBe(201);
    await expect(modal).toBeHidden();
    await expect(page.getByText('PW-WF-Staff').first()).toBeVisible();

    // Switch to Attendance tab, use one-tap Mark All Present, and Save Attendance
    await page.getByRole('button', { name: 'Attendance', exact: true }).click();
    await expect(page.getByText('PW-WF-Staff').first()).toBeVisible();

    await page.getByRole('button', { name: /Mark All Present/i }).click();

    const attResPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/attendance') && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Save Attendance/i }).click();
    expect([200, 201]).toContain((await attResPromise).status());

    // Reload and verify Present status persists in attendance list and in Attendance Reports
    await page.reload();
    await page.getByRole('button', { name: 'Attendance', exact: true }).click();
    const reloadedRow = page.locator('.card-surface', { hasText: 'PW-WF-Staff' }).last();
    await expect(reloadedRow.getByText(/PRESENT/i).first()).toBeVisible();

    await page.getByRole('button', { name: /View Attendance Reports/i }).click();
    const staffSelect = page.locator('main select').first();
    const staffOpt = await staffSelect.locator('option', { hasText: 'PW-WF-Staff' }).getAttribute('value');
    expect(staffOpt).toBeTruthy();
    await staffSelect.selectOption(staffOpt!);
    await expect(page.getByText('100%').first()).toBeVisible();
  });

  test('Suppliers & Purchases: create supplier, reload persistence, and verify in New Bill dropdown', async ({ page }) => {
    await page.goto('/suppliers');
    await page.getByRole('button', { name: /Add Supplier/i }).click();
    const modal = page.getByRole('dialog', { name: 'Add Supplier' });

    await modal.getByLabel(/Supplier Name/i).fill('PW-WF-Supplier');
    await modal.getByLabel(/Phone/i).fill('9876540000');

    const supPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/purchases/suppliers') && r.request().method() === 'POST',
    );
    await modal.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await supPromise).status()).toBe(201);
    await expect(modal).toBeHidden();

    await page.reload();
    await expect(page.getByText('PW-WF-Supplier').first()).toBeVisible();

    await page.getByRole('button', { name: 'Purchases', exact: true }).click();
    await page.getByRole('button', { name: /New Bill/i }).click();
    const billModal = page.getByRole('dialog');
    await expect(billModal.locator('option', { hasText: 'PW-WF-Supplier' })).toHaveCount(1);
  });

  test('Reports Centre: Daily/Weekly/Monthly and all 6 tabs return valid data without NaN', async ({ page }) => {
    await page.goto('/reports');
    for (const period of ['Daily', 'Weekly', 'Monthly']) {
      await page.getByRole('button', { name: period, exact: true }).click();
      for (const tab of ['Food', 'Expenses', 'Income', 'Attendance', 'Functions', 'Purchases']) {
        await page.getByRole('button', { name: tab, exact: true }).click();
        const text = (await page.locator('main').textContent()) ?? '';
        expect(text).not.toMatch(/\bNaN\b|\bundefined\b/);
      }
    }
  });

  test('Income & Daily Closing: verify Nellai retail separation and closing view', async ({ page }) => {
    await page.goto('/income');
    await expect(page.getByText(/Nellai Software/i)).toBeVisible();
    await expect(page.getByText(/Collected:/i)).toBeVisible();

    await page.goto('/closing');
    await expect(page.getByRole('heading', { name: 'Daily Closing' })).toBeVisible();
  });

  test('Settings: create expense category, verify API 201, and reload persistence', async ({ page }) => {
    await page.goto('/settings');
    await page.getByLabel('New category name').fill('PW-WF-Category');

    const catPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/expenses/categories') && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Add Category/i }).click();
    expect((await catPromise).status()).toBe(201);
    await expect(page.getByText('PW-WF-Category')).toBeVisible();

    await page.reload();
    await expect(page.getByText('PW-WF-Category')).toBeVisible();
  });
});
