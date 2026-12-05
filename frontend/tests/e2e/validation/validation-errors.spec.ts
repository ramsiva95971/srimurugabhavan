import { expect, test } from '@playwright/test';
import { ensureAuth } from '../fixtures/auth';

test.describe('Stage 1: Standardized Validation Errors Across Forms', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureAuth(page);
  });

  test('Expenses form displays field-level errors for missing/invalid inputs', async ({ page }) => {
    await page.goto('/expenses');
    await page.getByRole('button', { name: /Add Expense/i }).click();
    const modal = page.getByRole('dialog', { name: 'Add Expense' });
    await expect(modal).toBeVisible();

    await modal.getByRole('button', { name: /Save Expense/i }).click();
    await expect(
      modal.getByText('Amount must be a positive number with up to 2 decimal places'),
    ).toBeVisible();
    await expect(modal.getByText('Description is required')).toBeVisible();
  });

  test('Staff form displays field-level errors for empty fields and short phone', async ({ page }) => {
    await page.goto('/staff');
    await page.getByRole('button', { name: /Add Staff/i }).click();
    const modal = page.getByRole('dialog', { name: 'Add Staff Member' });
    await expect(modal).toBeVisible();

    await modal.getByLabel(/Full Name/i).fill('QA Staff');
    await modal.getByLabel(/Phone/i).fill('123');
    await modal.getByRole('button', { name: 'Save', exact: true }).click();

    await expect(modal.getByText('Phone number must be at least 5 characters')).toBeVisible();
    await expect(modal.getByText('Designation is required')).toBeVisible();
  });

  test('Suppliers form maps backend 400 validation details to field error instead of generic message', async ({ page }) => {
    await page.route('**/api/v1/purchases/suppliers', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Request validation failed',
              details: [{ path: 'phone', message: 'Phone number format is invalid' }],
            },
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto('/suppliers');
    await page.getByRole('button', { name: /Add Supplier/i }).click();
    const modal = page.getByRole('dialog', { name: 'Add Supplier' });
    await modal.getByLabel(/Supplier Name/i).fill('QA Supplier');
    await modal.getByLabel(/Phone/i).fill('9876543210');
    await modal.getByRole('button', { name: 'Save', exact: true }).click();

    await expect(modal.getByText('Phone number format is invalid')).toBeVisible();
    await expect(page.getByText('Request validation failed')).toBeHidden();
  });

  test('Settings category form shows inline error when empty', async ({ page }) => {
    await page.goto('/settings');
    await page.getByRole('button', { name: /Add Category/i }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Category name is required' })).toBeVisible();
  });
});
