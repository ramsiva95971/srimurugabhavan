import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { ensureAuth } from '../fixtures/auth';

test.describe('Function Order Form Validation & Creation', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureAuth(page);
    await page.goto('/functions');
    await page.getByRole('button', { name: /New Function Order/i }).click();
    await expect(page.getByRole('dialog', { name: 'New Function Order' })).toBeVisible();
  });

  test.afterAll(() => {
    try {
      execSync(
        'docker exec restaurantos_postgres psql -U restaurantos -d restaurantos_test -c "DELETE FROM function_items WHERE function_order_id IN (SELECT id FROM function_orders WHERE customer_name LIKE \'PW-VAL-%\'); DELETE FROM function_orders WHERE customer_name LIKE \'PW-VAL-%\';"',
        { stdio: 'ignore' },
      );
    } catch {
      // Ignore cleanup error in environments without local docker container
    }
  });

  test('rejects invalid phone number "weqw" with clear inline field message', async ({ page }) => {
    const modal = page.getByRole('dialog', { name: 'New Function Order' });
    await modal.getByLabel(/Customer Name/i).fill('idu');
    await modal.getByLabel(/Phone/i).fill('weqw');
    await modal.getByLabel(/Event Location/i).fill('kwthiayur3ur');
    await modal.getByLabel(/Agreed Total/i).fill('234324');

    await modal.getByRole('button', { name: 'Create Order', exact: true }).click();

    await expect(
      modal.getByText('Enter a valid phone number (at least 5 characters)'),
    ).toBeVisible();
    await expect(page.getByText('Request validation failed')).toBeHidden();
  });

  test('shows inline errors for empty required fields', async ({ page }) => {
    const modal = page.getByRole('dialog', { name: 'New Function Order' });
    await modal.getByRole('button', { name: 'Create Order', exact: true }).click();

    await expect(modal.getByText('Customer name is required')).toBeVisible();
    await expect(
      modal.getByText('Enter a valid phone number (at least 5 characters)'),
    ).toBeVisible();
    await expect(modal.getByText('Event location is required')).toBeVisible();
    await expect(
      modal.getByText('Agreed total is required unless priced menu items are added'),
    ).toBeVisible();
  });

  test('rejects invalid agreed total', async ({ page }) => {
    const modal = page.getByRole('dialog', { name: 'New Function Order' });
    await modal.getByLabel(/Customer Name/i).fill('Valid Customer');
    await modal.getByLabel(/Phone/i).fill('9876543210');
    await modal.getByLabel(/Event Location/i).fill('Chennai Hall');
    await modal.getByLabel(/Agreed Total/i).fill('-50');

    await modal.getByRole('button', { name: 'Create Order', exact: true }).click();
    await expect(
      modal.getByText('Agreed total must be a valid non-negative amount (up to 2 decimals)'),
    ).toBeVisible();
  });

  test('creates valid order with valid phone number and without menu items', async ({ page }) => {
    const modal = page.getByRole('dialog', { name: 'New Function Order' });
    await modal.getByLabel(/Customer Name/i).fill('PW-VAL-NoItems');
    await modal.getByLabel(/Phone/i).fill('+91 98765 43210');
    await modal.getByLabel(/Event Location/i).fill('Madurai Mandapam');
    await modal.getByLabel(/Agreed Total/i).fill('25000');

    const responsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/functions') && res.request().method() === 'POST',
    );
    await modal.getByRole('button', { name: 'Create Order', exact: true }).click();
    const res = await responsePromise;
    expect(res.status()).toBe(201);

    await expect(modal).toBeHidden();
    await expect(page.getByText('PW-VAL-NoItems').first()).toBeVisible();
  });

  test('creates valid order with menu items and auto-calculated total', async ({ page }) => {
    const modal = page.getByRole('dialog', { name: 'New Function Order' });
    await modal.getByLabel(/Customer Name/i).fill('PW-VAL-WithItems');
    await modal.getByLabel(/Phone/i).fill('9876543210');
    await modal.getByLabel(/Event Location/i).fill('Coimbatore Hall');

    await modal.getByRole('button', { name: /Add Menu Item/i }).click();
    await modal.getByPlaceholder('Item Name *').fill('Veg Biryani');
    await modal.getByPlaceholder('Qty').fill('100');
    await modal.getByPlaceholder('Price (₹)').fill('180');

    const responsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/functions') && res.request().method() === 'POST',
    );
    await modal.getByRole('button', { name: 'Create Order', exact: true }).click();
    const res = await responsePromise;
    expect(res.status()).toBe(201);

    await expect(modal).toBeHidden();
    await expect(page.getByText('PW-VAL-WithItems').first()).toBeVisible();
  });
});
