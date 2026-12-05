import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { ensureAuth } from '../fixtures/auth';

const TEST_DATE = '2098-06-15';

function runTestDbSql(sql: string) {
  execSync(
    `docker exec restaurantos_postgres psql -U restaurantos -d restaurantos_test -c "${sql}"`,
    { stdio: 'ignore' },
  );
}

test.describe('Module 5: Daily Closing E2E Workflow (restaurantos_test)', () => {
  test.beforeAll(() => {
    runTestDbSql(
      `DELETE FROM expenses WHERE description LIKE 'PW-CLOSE-%'; DELETE FROM food_entries WHERE meal_session_id IN (SELECT id FROM meal_sessions WHERE business_date = '${TEST_DATE}'); DELETE FROM meal_sessions WHERE business_date = '${TEST_DATE}'; UPDATE food_items SET unit_type = 'PIECES' WHERE english_name = 'Idli' AND unit_type IS NULL;`,
    );
  });

  test.afterAll(() => {
    runTestDbSql(
      `DELETE FROM expenses WHERE description LIKE 'PW-CLOSE-%'; DELETE FROM food_entries WHERE meal_session_id IN (SELECT id FROM meal_sessions WHERE business_date = '${TEST_DATE}'); DELETE FROM meal_sessions WHERE business_date = '${TEST_DATE}'; UPDATE food_items SET unit_type = NULL WHERE english_name = 'Idli';`,
    );
  });

  test('reviews daily food/expense totals, closes meal session, reloads, and verifies CLOSED status persists', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureAuth(page);

    // 1. Create a food entry on TEST_DATE (Cooked 80, Remaining 20 -> Sold 60)
    await page.goto('/food-entry');
    await page.getByLabel('Business Date').fill(TEST_DATE);
    await page.getByRole('button', { name: /Start BREAKFAST Session/i }).click();
    const idliCard = page.locator('.card-surface', { hasText: 'Idli' }).first();
    await idliCard.getByLabel('Cooked').fill('80');
    await idliCard.getByLabel('Remaining').fill('20');
    const saveFoodRes = page.waitForResponse(
      (r) => r.url().includes('/entries') && r.request().method() === 'POST',
    );
    await idliCard.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await saveFoodRes).status()).toBe(201);

    // 2. Create an expense of ₹500 on TEST_DATE
    await page.goto('/expenses');
    await page.getByRole('button', { name: /Add Expense/i }).click();
    const expModal = page.getByRole('dialog', { name: 'Add Expense' });
    await expModal.getByLabel(/Amount/i).fill('500');
    await expModal.getByLabel(/Description/i).fill('PW-CLOSE-Fuel');
    await expModal.getByRole('button', { name: /\+ More Details/i }).click();
    await expModal.locator('input[type="date"]').fill(TEST_DATE);
    const saveExpRes = page.waitForResponse(
      (r) => r.url().endsWith('/api/v1/expenses') && r.request().method() === 'POST',
    );
    await expModal.getByRole('button', { name: /Save Expense/i }).click();
    expect((await saveExpRes).status()).toBe(201);
    await expect(expModal).toBeHidden();

    // 3. Open Daily Closing for TEST_DATE and verify totals
    await page.goto('/closing');
    await page.locator('input[type="date"]').first().fill(TEST_DATE);

    await expect(page.getByText('₹500.00').first()).toBeVisible();
    await expect(page.getByText('0 / 1 Closed')).toBeVisible();
    await expect(page.getByText('Sold: 60')).toBeVisible();
    await expect(page.getByText('DRAFT')).toBeVisible();

    // 4. Close the session
    const closeRes = page.waitForResponse(
      (r) => r.url().includes('/close') && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Close Session/i }).click();
    // Closing locks entries and deducts stock, so it now asks for confirmation first.
    await page.getByRole('alertdialog').getByRole('button', { name: 'Close Session' }).click();
    expect((await closeRes).status()).toBe(200);

    await expect(page.getByText('1 / 1 Closed')).toBeVisible();
    await expect(page.getByText('CLOSED', { exact: true })).toBeVisible();

    // 5. Reload and verify CLOSED status & totals persist
    await page.reload();
    await page.locator('input[type="date"]').first().fill(TEST_DATE);
    await expect(page.getByText('1 / 1 Closed')).toBeVisible();
    await expect(page.getByText('CLOSED', { exact: true })).toBeVisible();
    await expect(page.getByText('₹500.00').first()).toBeVisible();

    // 6. Reopen with a reason; entries unlock and the session returns to DRAFT
    await page.getByRole('button', { name: /Reopen/i }).click();
    const reopenModal = page.getByRole('dialog', { name: /Reopen Breakfast session/i });
    await reopenModal.getByLabel(/Reason/i).fill('Correct Idli remaining count');
    const reopenRes = page.waitForResponse(
      (r) => r.url().includes('/reopen') && r.request().method() === 'POST',
    );
    await reopenModal.getByRole('button', { name: 'Reopen Session' }).click();
    expect((await reopenRes).status()).toBe(200);
    await expect(page.getByText('0 / 1 Closed')).toBeVisible();
    await expect(page.getByText('DRAFT')).toBeVisible();
  });
});
