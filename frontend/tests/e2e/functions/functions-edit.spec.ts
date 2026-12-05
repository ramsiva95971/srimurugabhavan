import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { ensureAuth } from '../fixtures/auth';

test.describe('Stage 2: Edit Function Order End-to-End', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureAuth(page);
  });

  test.afterAll(() => {
    try {
      execSync(
        'docker exec restaurantos_postgres psql -U restaurantos -d restaurantos_test -c "DELETE FROM function_payments WHERE function_order_id IN (SELECT id FROM function_orders WHERE customer_name LIKE \'PW-EDIT-%\'); DELETE FROM function_items WHERE function_order_id IN (SELECT id FROM function_orders WHERE customer_name LIKE \'PW-EDIT-%\'); DELETE FROM function_orders WHERE customer_name LIKE \'PW-EDIT-%\';"',
        { stdio: 'ignore' },
      );
    } catch {
      // Ignore cleanup error if docker is unavailable
    }
  });

  test('edits order details, preserves payments, updates balance, validates, cancels, and persists across reload', async ({ page }) => {
    await page.goto('/functions');

    // 1. Create order
    await page.getByRole('button', { name: /New Function Order/i }).click();
    const createModal = page.getByRole('dialog', { name: 'New Function Order' });
    await createModal.getByLabel(/Customer Name/i).fill('PW-EDIT-Customer');
    await createModal.getByLabel(/Phone/i).fill('9876543210');
    await createModal.getByLabel(/Event Date/i).fill('2026-12-10');
    await createModal.getByLabel(/Guests/i).fill('120');
    await createModal.getByLabel(/Event Location/i).fill('Initial Hall');
    await createModal.getByLabel(/Agreed Total/i).fill('20000');

    const createResPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/functions') && r.request().method() === 'POST',
    );
    await createModal.getByRole('button', { name: 'Create Order', exact: true }).click();
    expect((await createResPromise).status()).toBe(201);
    await expect(createModal).toBeHidden();

    // Record an advance payment of ₹5,000 so we can verify payment preservation & balance recalculation
    const card = page.locator('.card-surface', { hasText: 'PW-EDIT-Customer' }).first();
    await card.getByRole('button', { name: 'Pay', exact: true }).click();
    const payModal = page.getByRole('dialog', { name: /Record Payment: PW-EDIT-Customer/i });
    await payModal.locator('input[type="number"]').first().fill('5000');
    const payResPromise = page.waitForResponse(
      (r) => r.url().includes('/payments') && r.request().method() === 'POST',
    );
    await payModal.getByRole('button', { name: /Record Payment/i }).click();
    expect((await payResPromise).status()).toBe(201);
    await expect(payModal).toBeHidden();

    // 2. Open Manage Order
    await card.getByRole('button', { name: 'Manage', exact: true }).click();
    const detailModal = page.getByRole('dialog', { name: /Function Order: PW-EDIT-Customer/i });
    await expect(detailModal).toBeVisible();

    // 3. Click Edit Order & verify prepopulated values
    await detailModal.getByRole('button', { name: /Edit Order/i }).click();
    const editModal = page.getByRole('dialog', { name: /Edit Order: PW-EDIT-Customer/i });
    await expect(editModal).toBeVisible();
    await expect(editModal.getByLabel(/Event Date/i)).toHaveValue('2026-12-10');
    await expect(editModal.getByLabel(/Guests/i)).toHaveValue('120');
    await expect(editModal.getByLabel(/Event Location/i)).toHaveValue('Initial Hall');
    await expect(editModal.getByLabel(/Agreed Total/i)).toHaveValue('20000');

    // 4. Test invalid values
    await editModal.getByLabel(/Guest/i).fill('0');
    await editModal.getByLabel(/Agreed Total/i).fill('-100');
    await editModal.getByRole('button', { name: /Save Changes/i }).click();
    await expect(editModal.getByText('Guest count must be a positive whole number')).toBeVisible();
    await expect(
      editModal.getByText('Agreed total must be a valid non-negative amount (up to 2 decimals)'),
    ).toBeVisible();

    // 5. Test Cancel without saving
    await editModal.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(editModal).toBeHidden();
    await expect(detailModal.getByText('Initial Hall')).toBeVisible();

    // 6. Reopen Edit Order, update all 5 fields, and save
    await detailModal.getByRole('button', { name: /Edit Order/i }).click();
    await expect(editModal).toBeVisible();
    await editModal.getByLabel(/Event Date/i).fill('2026-12-25');
    await editModal.getByLabel(/Guests/i).fill('250');
    await editModal.getByLabel(/Event Location/i).fill('Updated Grand Mahal');
    await editModal.getByLabel(/Agreed Total/i).fill('35000');
    await editModal.getByLabel(/Notes/i).fill('Vegetarian buffet with banana leaf');

    const patchPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/functions/') && r.request().method() === 'PATCH',
    );
    await editModal.getByRole('button', { name: /Save Changes/i }).click();
    const patchRes = await patchPromise;
    expect(patchRes.status()).toBe(200);
    await expect(editModal).toBeHidden();

    // 7. Verify updated values, unchanged payment history, and recalculated balance (35000 - 5000 = 30000)
    await expect(detailModal.getByText('2026-12-25')).toBeVisible();
    await expect(detailModal.getByText('Updated Grand Mahal')).toBeVisible();
    await expect(detailModal.getByText(/250 guests/i)).toBeVisible();
    await expect(detailModal.getByText('Vegetarian buffet with banana leaf')).toBeVisible();
    await expect(detailModal.getByText('₹35,000.00')).toBeVisible();
    await expect(detailModal.getByText('₹30,000.00')).toBeVisible();
    await expect(detailModal.getByText('Payment History (1)')).toBeVisible();

    // 8. Reload browser and verify persistence
    await page.reload();
    const reloadedCard = page.locator('.card-surface', { hasText: 'PW-EDIT-Customer' }).first();
    await expect(reloadedCard.getByText('₹35,000.00')).toBeVisible();
    await reloadedCard.getByRole('button', { name: 'Manage', exact: true }).click();
    await expect(detailModal.getByText('2026-12-25')).toBeVisible();
    await expect(detailModal.getByText('Updated Grand Mahal')).toBeVisible();
    await expect(detailModal.getByText('₹35,000.00')).toBeVisible();
    await expect(detailModal.getByText('₹30,000.00')).toBeVisible();
    await expect(detailModal.getByText('Payment History (1)')).toBeVisible();
  });
});
