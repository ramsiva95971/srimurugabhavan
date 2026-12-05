import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { ensureAuth } from '../fixtures/auth';

function runTestDbSql(sql: string) {
  execSync(
    `docker exec restaurantos_postgres psql -U restaurantos -d restaurantos_test -c "${sql}"`,
    { stdio: 'ignore' },
  );
}

test.describe('Module 2: Purchases & Suppliers E2E Workflow (restaurantos_test)', () => {
  test.beforeAll(() => {
    runTestDbSql(
      "DELETE FROM purchase_items WHERE purchase_bill_id IN (SELECT id FROM purchase_bills WHERE bill_number LIKE 'PW-BILL-%'); DELETE FROM purchase_bills WHERE bill_number LIKE 'PW-BILL-%'; DELETE FROM suppliers WHERE name LIKE 'PW-PUR-%';",
    );
  });

  test.afterAll(() => {
    runTestDbSql(
      "DELETE FROM purchase_items WHERE purchase_bill_id IN (SELECT id FROM purchase_bills WHERE bill_number LIKE 'PW-BILL-%'); DELETE FROM purchase_bills WHERE bill_number LIKE 'PW-BILL-%'; DELETE FROM suppliers WHERE name LIKE 'PW-PUR-%';",
    );
  });

  test('creates supplier, creates multi-item purchase bill, verifies grand total, reloads, and verifies history & supplier balance', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureAuth(page);

    // 1. Create isolated supplier
    await page.goto('/suppliers');
    await page.getByRole('button', { name: /Add Supplier/i }).click();
    const supModal = page.getByRole('dialog', { name: 'Add Supplier' });
    await supModal.getByLabel(/Supplier Name/i).fill('PW-PUR-Supplier');
    await supModal.getByLabel(/Phone/i).fill('9876543200');

    const supRes = page.waitForResponse(
      (r) => r.url().includes('/api/v1/purchases/suppliers') && r.request().method() === 'POST',
    );
    await supModal.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await supRes).status()).toBe(201);
    await expect(supModal).toBeHidden();

    // 2. Switch to Purchases tab and open New Bill
    await page.getByRole('button', { name: 'Purchases', exact: true }).click();
    await page.getByRole('button', { name: /New Bill/i }).click();
    const billModal = page.getByRole('dialog', { name: 'New Purchase Bill' });
    await expect(billModal).toBeVisible();

    // Select supplier and enter bill number
    const supSelect = billModal.locator('select').first();
    const supOptionVal = await supSelect
      .locator('option', { hasText: 'PW-PUR-Supplier' })
      .getAttribute('value');
    expect(supOptionVal).toBeTruthy();
    await supSelect.selectOption(supOptionVal!);
    await billModal.locator('input[type="text"]').first().fill('PW-BILL-001');

    // Fill Item #1: Cooking Oil, Qty 10, Price 150 (= ₹1,500.00)
    const itemCards = billModal.locator('div.rounded-xl.border.border-ember-border.bg-ember-bg');
    await itemCards.nth(0).locator('input[type="text"]').first().fill('Cooking Oil');
    await itemCards.nth(0).locator('input[type="number"]').nth(0).fill('10');
    await itemCards.nth(0).locator('input[type="number"]').nth(1).fill('150');
    await expect(itemCards.nth(0).getByText('₹1,500.00').first()).toBeVisible();

    // Add Item #2: Basmati Rice, Qty 25, Price 80 (= ₹2,000.00)
    await billModal.getByRole('button', { name: /Add Item Row/i }).click();
    await itemCards.nth(1).locator('input[type="text"]').first().fill('Basmati Rice');
    await itemCards.nth(1).locator('input[type="number"]').nth(0).fill('25');
    await itemCards.nth(1).locator('input[type="number"]').nth(1).fill('80');
    await expect(itemCards.nth(1).getByText('₹2,000.00')).toBeVisible();

    // Verify Estimated Bill Grand Total = ₹3,500.00
    await expect(billModal.getByText('₹3,500.00')).toBeVisible();

    // Submit purchase bill
    const billRes = page.waitForResponse(
      (r) => r.url().endsWith('/api/v1/purchases/bills') && r.request().method() === 'POST',
    );
    await billModal.locator('button[type="submit"]').click();
    expect((await billRes).status()).toBe(201);
    await expect(billModal).toBeHidden();

    // Reload and verify persistence in Purchase history & Supplier balance
    await page.reload();
    await page.getByRole('button', { name: 'Purchases', exact: true }).click();
    await expect(page.getByText('PW-BILL-001').first()).toBeVisible();
    await expect(page.getByText('₹3,500.00').first()).toBeVisible();

    await page.getByRole('button', { name: 'Suppliers', exact: true }).click();
    const supCard = page.locator('.card-surface', { hasText: 'PW-PUR-Supplier' }).first();
    await expect(supCard).toBeVisible();
    await expect(supCard.getByText('₹3,500.00').first()).toBeVisible();
  });
});
