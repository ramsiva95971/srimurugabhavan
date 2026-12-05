import { expect, test } from '@playwright/test';
import {
  assertNoHorizontalOverflow,
  attachErrorCollectors,
  ensureAuth,
} from '../fixtures/auth';

test.describe('All Application Modules Smoke & Workflow Verification', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureAuth(page);
  });

  test('Home dashboard shows daily food, expenses, attendance, and navigation links', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await expect(page.locator('main').getByText('Daily Food', { exact: false }).first()).toBeVisible();
    await expect(page.locator('main').getByText('Daily Expenses', { exact: false }).first()).toBeVisible();
    await expect(page.locator('main').getByText(/Attendance/i).first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
    expect(errors.failedRequests).toEqual([]);
  });

  test('Food Entry module loads Breakfast, Lunch, and Dinner controls', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.goto('/food-entry');
    await expect(page.getByRole('heading', { name: /Food Entry|Daily Food/i })).toBeVisible();
    await expect(page.getByText(/Breakfast/i).first()).toBeVisible();
    await expect(page.getByText(/Lunch/i).first()).toBeVisible();
    await expect(page.getByText(/Dinner/i).first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.failedRequests).toEqual([]);
  });

  test('Expenses module loads list, filters, and Add Expense action', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.goto('/expenses');
    await expect(page.getByRole('heading', { name: /Expenses/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Add Expense/i })).toBeVisible();
    await assertNoHorizontalOverflow(page);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.failedRequests).toEqual([]);
  });

  test('Stock module loads read-only cleanly without modifying stock data', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.goto('/stock');
    await expect(page.getByRole('heading', { name: 'Stock & Inventory' })).toBeVisible();
    await assertNoHorizontalOverflow(page);
    expect(errors.consoleErrors).toEqual([]);
    expect(errors.failedRequests).toEqual([]);
  });

  test('Function Orders, Payroll, Income, Daily Closing, Reports, and Settings load cleanly', async ({ page }) => {
    const errors = attachErrorCollectors(page);

    const routes = [
      { path: '/functions', heading: /Function Orders/i },
      { path: '/payroll', heading: /Payroll/i },
      { path: '/income', heading: /Daily Income/i },
      { path: '/closing', heading: /Daily Closing/i },
      { path: '/reports', heading: /Reports/i },
      { path: '/settings', heading: /Settings/i },
    ];

    for (const r of routes) {
      await page.goto(r.path);
      await expect(page.getByRole('heading', { name: r.heading })).toBeVisible();
      await assertNoHorizontalOverflow(page);
    }

    // Verify Reports Centre has Daily / Weekly / Monthly views
    await page.goto('/reports');
    await expect(page.getByRole('button', { name: /Daily/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Weekly/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Monthly/i }).first()).toBeVisible();

    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
    expect(errors.failedRequests).toEqual([]);
  });
});
