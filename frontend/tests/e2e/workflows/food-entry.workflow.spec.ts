import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { ensureAuth } from '../fixtures/auth';

const TEST_DATE = '2098-05-10';

function runTestDbSql(sql: string) {
  execSync(
    `docker exec restaurantos_postgres psql -U restaurantos -d restaurantos_test -c "${sql}"`,
    { stdio: 'ignore' },
  );
}

test.describe('Module 1: Food Entry E2E Workflow (restaurantos_test)', () => {
  test.beforeAll(() => {
    runTestDbSql(
      `DELETE FROM food_entries WHERE meal_session_id IN (SELECT id FROM meal_sessions WHERE business_date = '${TEST_DATE}'); DELETE FROM meal_sessions WHERE business_date = '${TEST_DATE}'; UPDATE food_items SET unit_type = 'PIECES' WHERE english_name = 'Idli' AND unit_type IS NULL;`,
    );
  });

  test.afterAll(() => {
    runTestDbSql(
      `DELETE FROM food_entries WHERE meal_session_id IN (SELECT id FROM meal_sessions WHERE business_date = '${TEST_DATE}'); DELETE FROM meal_sessions WHERE business_date = '${TEST_DATE}'; UPDATE food_items SET unit_type = NULL WHERE english_name = 'Idli';`,
    );
  });

  test('starts Breakfast session, enters cooked/remaining, verifies sold calculation, saves, and persists on reload', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureAuth(page);

    await page.goto('/food-entry');
    await page.getByLabel('Business Date').fill(TEST_DATE);

    // Start Breakfast session
    const startBtn = page.getByRole('button', { name: /Start BREAKFAST Session/i });
    await expect(startBtn).toBeVisible();
    const startResPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v1/meal-sessions') && r.request().method() === 'POST',
    );
    await startBtn.click();
    expect((await startResPromise).status()).toBe(201);

    // Locate Idli card and enter Cooked = 100, Remaining = 25, Wastage = 5 -> Sold = 70
    const idliCard = page.locator('.card-surface', { hasText: 'Idli' }).first();
    await expect(idliCard).toBeVisible();
    await idliCard.getByLabel('Cooked').fill('100');
    await idliCard.getByLabel('Remaining').fill('25');
    await idliCard.getByLabel('Wastage').fill('5');
    await expect(idliCard.getByText('Needs saving')).toBeVisible();

    // Verify real-time sold calculation = cooked - remaining - wastage = 70
    await expect(idliCard.getByText('70', { exact: true })).toBeVisible();

    // Remaining + wastage above cooked is flagged and cannot be saved
    await idliCard.getByLabel('Wastage').fill('80');
    await expect(idliCard.getByText(/cannot be more than cooked/i)).toBeVisible();
    await expect(idliCard.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    await idliCard.getByLabel('Wastage').fill('5');

    const saveResPromise = page.waitForResponse(
      (r) => r.url().includes('/entries') && r.request().method() === 'POST',
    );
    await idliCard.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await saveResPromise).status()).toBe(201);
    await expect(idliCard.getByText('Saved')).toBeVisible();

    // Reload browser and select TEST_DATE again to verify DB persistence
    await page.reload();
    await page.getByLabel('Business Date').fill(TEST_DATE);
    const reloadedCard = page.locator('.card-surface', { hasText: 'Idli' }).first();
    await expect(reloadedCard.getByLabel('Cooked')).toHaveValue('100');
    await expect(reloadedCard.getByLabel('Remaining')).toHaveValue('25');
    await expect(reloadedCard.getByLabel('Wastage')).toHaveValue('5');
    await expect(reloadedCard.getByText('70', { exact: true })).toBeVisible();
    await expect(reloadedCard.getByText('Saved')).toBeVisible();
  });
});
