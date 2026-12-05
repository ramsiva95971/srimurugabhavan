import { expect, test } from '@playwright/test';
import {
  assertNoHorizontalOverflow,
  attachErrorCollectors,
  ensureAuth,
} from '../fixtures/auth';

const MOBILE_VIEWPORTS = [
  { name: '360x800', width: 360, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
];

const MORE_DESTINATIONS = [
  { label: 'Function Orders', url: '/functions', heading: 'Function Orders' },
  { label: 'Staff & Attendance', url: '/staff-attendance', heading: 'Staff & Attendance' },
  { label: 'Payroll', url: '/payroll', heading: 'Payroll' },
  { label: 'Purchases & Suppliers', url: '/purchases-suppliers', heading: 'Purchases & Suppliers' },
  { label: 'Recipes & Meals', url: '/recipes-meals', heading: 'Recipes & Meals' },
  { label: 'Reports', url: '/reports', heading: 'Reports' },
  { label: 'Income', url: '/income', heading: 'Daily Income' },
  { label: 'Daily Closing', url: '/closing', heading: 'Daily Closing' },
  { label: 'Settings', url: '/settings', heading: 'Settings' },
];

test.describe('Mobile Navigation & More Menu', () => {
  for (const vp of MOBILE_VIEWPORTS) {
    test(`bottom nav, More open/close, and all 9 destinations at ${vp.name}`, async ({ page }) => {
      const errors = attachErrorCollectors(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await ensureAuth(page);

      const bottomNav = page.getByRole('navigation', { name: 'Mobile bottom navigation' });
      await expect(bottomNav).toBeVisible();
      for (const item of ['Home', 'Food', 'Expenses', 'Stock', 'More']) {
        await expect(bottomNav.getByText(item, { exact: true })).toBeVisible();
      }
      await assertNoHorizontalOverflow(page);

      await bottomNav.getByRole('button', { name: /Open more modules/i }).click();
      const moreDialog = page.getByRole('dialog', { name: 'More pages' });
      await expect(moreDialog).toBeVisible();
      await moreDialog.getByRole('button', { name: 'Close menu' }).click();
      await expect(moreDialog).toBeHidden();

      for (const dest of MORE_DESTINATIONS) {
        await bottomNav.getByRole('button', { name: /Open more modules/i }).click();
        await expect(moreDialog).toBeVisible();
        const link = moreDialog.getByRole('link', { name: dest.label, exact: true });
        await expect(link).toBeVisible();
        await link.click();
        await expect(moreDialog).toBeHidden();
        await expect(page).toHaveURL(new RegExp(`${dest.url}$`));
        await expect(page.getByRole('heading', { name: dest.heading })).toBeVisible();
        await assertNoHorizontalOverflow(page);
      }

      expect(errors.consoleErrors).toEqual([]);
      expect(errors.pageErrors).toEqual([]);
      expect(errors.failedRequests).toEqual([]);
    });
  }
});

test.describe('Combined Pages & Tab Behaviour', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureAuth(page);
  });

  test('Staff & Attendance tabs switch cleanly', async ({ page }) => {
    await page.goto('/staff-attendance');
    await expect(page.getByRole('heading', { name: 'Staff & Attendance' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Add Staff/i })).toBeVisible();

    await page.getByRole('button', { name: 'Attendance', exact: true }).click();
    await expect(page.getByRole('button', { name: /View Attendance Reports/i })).toBeVisible();
    await expect(page.getByText('Not Marked', { exact: true })).toBeVisible();
  });

  test('Purchases & Suppliers tabs switch cleanly', async ({ page }) => {
    await page.goto('/purchases-suppliers');
    await expect(page.getByRole('heading', { name: 'Purchases & Suppliers' })).toBeVisible();
    await expect(page.getByRole('button', { name: /New Bill/i })).toBeVisible();

    await page.getByRole('button', { name: 'Suppliers', exact: true }).click();
    await expect(page.getByRole('button', { name: /Add Supplier/i })).toBeVisible();
  });

  test('Recipes & Meals tabs switch cleanly and Consumption Report works inside Recipes', async ({ page }) => {
    await page.goto('/recipes-meals');
    await expect(page.getByRole('heading', { name: 'Recipes & Meals' })).toBeVisible();
    await expect(page.getByText(/Automatic Stock Rule:/i)).toBeVisible();

    await page.getByRole('button', { name: /View Consumption Report/i }).click();
    await expect(page.getByRole('button', { name: /Back to Recipes/i })).toBeVisible();
    await page.getByRole('button', { name: /Back to Recipes/i }).click();
    await expect(page.getByRole('button', { name: /View Consumption Report/i })).toBeVisible();

    await page.getByRole('button', { name: 'Meals', exact: true }).click();
    await expect(page.getByRole('button', { name: /Add Food Item/i })).toBeVisible();
  });
});

test.describe('Legacy Routes Direct Access & Refresh', () => {
  const legacyCases = [
    { path: '/staff', heading: 'Staff & Attendance', marker: /Add Staff/i },
    { path: '/attendance', heading: 'Staff & Attendance', marker: /View Attendance Reports/i },
    { path: '/purchases', heading: 'Purchases & Suppliers', marker: /New Bill/i },
    { path: '/suppliers', heading: 'Purchases & Suppliers', marker: /Add Supplier/i },
    { path: '/recipes', heading: 'Recipes & Meals', marker: /Automatic Stock Rule/i },
    { path: '/meals', heading: 'Recipes & Meals', marker: /Add Food Item/i },
  ];

  for (const c of legacyCases) {
    test(`direct URL and reload on ${c.path} selects correct tab`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await ensureAuth(page);

      await page.goto(c.path);
      await expect(page.getByRole('heading', { name: c.heading })).toBeVisible();
      await expect(page.getByText(c.marker).first()).toBeVisible();

      await page.reload();
      await expect(page.getByRole('heading', { name: c.heading })).toBeVisible();
      await expect(page.getByText(c.marker).first()).toBeVisible();
    });
  }
});

test.describe('Desktop Navigation & Stock Protection', () => {
  for (const vp of [
    { name: '1024x768', width: 1024, height: 768 },
    { name: '1440x900', width: 1440, height: 900 },
  ]) {
    test(`desktop sidebar, combined tabs, and Stock page at ${vp.name}`, async ({ page }) => {
      const errors = attachErrorCollectors(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await ensureAuth(page);

      const sidebar = page.locator('aside');
      await expect(sidebar).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'Mobile bottom navigation' })).toBeHidden();
      await assertNoHorizontalOverflow(page);

      await sidebar.getByRole('link', { name: 'Stock', exact: true }).click();
      await expect(page).toHaveURL(/\/stock$/);
      await expect(page.getByRole('heading', { name: 'Stock & Inventory' })).toBeVisible();
      await assertNoHorizontalOverflow(page);

      await sidebar.getByRole('link', { name: 'Staff & Attendance', exact: true }).click();
      await expect(page).toHaveURL(/\/staff-attendance$/);
      await expect(page.getByRole('button', { name: /Add Staff/i })).toBeVisible();
      await page.getByRole('button', { name: 'Attendance', exact: true }).click();
      await expect(page.getByRole('button', { name: /View Attendance Reports/i })).toBeVisible();

      expect(errors.consoleErrors).toEqual([]);
      expect(errors.pageErrors).toEqual([]);
      expect(errors.failedRequests).toEqual([]);
    });
  }
});
