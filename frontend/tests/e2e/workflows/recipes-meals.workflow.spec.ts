import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { ensureAuth } from '../fixtures/auth';

function runTestDbSql(sql: string) {
  execSync(
    `docker exec restaurantos_postgres psql -U restaurantos -d restaurantos_test -c "${sql}"`,
    { stdio: 'ignore' },
  );
}

test.describe('Module 3: Recipes & Meals E2E Workflow (restaurantos_test)', () => {
  test.beforeAll(() => {
    runTestDbSql(
      "DELETE FROM food_recipe_items WHERE food_item_id IN (SELECT id FROM food_items WHERE english_name LIKE 'PW-REC-%'); DELETE FROM meal_food_assignments WHERE food_item_id IN (SELECT id FROM food_items WHERE english_name LIKE 'PW-REC-%'); DELETE FROM food_items WHERE english_name LIKE 'PW-REC-%'; DELETE FROM ingredients WHERE name LIKE 'PW-REC-%'; INSERT INTO ingredients (id, restaurant_id, name, base_unit, current_stock, reorder_level, is_active, created_at, updated_at) SELECT gen_random_uuid(), id, 'PW-REC-Rice', 'KILOGRAMS', 100, 10, true, NOW(), NOW() FROM restaurants LIMIT 1;",
    );
  });

  test.afterAll(() => {
    runTestDbSql(
      "DELETE FROM food_recipe_items WHERE food_item_id IN (SELECT id FROM food_items WHERE english_name LIKE 'PW-REC-%'); DELETE FROM meal_food_assignments WHERE food_item_id IN (SELECT id FROM food_items WHERE english_name LIKE 'PW-REC-%'); DELETE FROM food_items WHERE english_name LIKE 'PW-REC-%'; DELETE FROM ingredients WHERE name LIKE 'PW-REC-%';",
    );
  });

  test('creates meal food item, configures recipe ingredient quantity, edits recipe, and persists across reload', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureAuth(page);

    // 1. Create isolated food item in Meals tab
    await page.goto('/meals');
    await page.getByRole('button', { name: /Add Food Item/i }).click();
    const createModal = page.getByRole('dialog', { name: 'Add Master Food Item' });
    await createModal.locator('input[type="text"]').nth(0).fill('PW-REC-டிஷ்');
    await createModal.locator('input[type="text"]').nth(1).fill('PW-REC-Dish');

    const itemRes = page.waitForResponse(
      (r) => r.url().endsWith('/api/v1/food-items') && r.request().method() === 'POST',
    );
    await createModal.getByRole('button', { name: /Create Item/i }).click();
    expect((await itemRes).status()).toBe(201);
    await expect(createModal).toBeHidden();

    // Reload and verify meal item persists
    await page.reload();
    await expect(page.getByText('PW-REC-Dish').first()).toBeVisible();

    // 2. Switch to Recipes tab and configure recipe
    await page.getByRole('button', { name: 'Recipes', exact: true }).click();
    const dishCard = page.locator('.card-surface', { hasText: 'PW-REC-Dish' }).first();
    await expect(dishCard).toBeVisible();
    await dishCard.getByRole('button', { name: /Configure Recipe/i }).click();

    const recipeModal = page.getByRole('dialog', { name: /Configure Recipe:/i });
    await expect(recipeModal).toBeVisible();
    await recipeModal.getByRole('button', { name: /Add Ingredient/i }).click();

    const ingSelect = recipeModal.locator('select').first();
    const riceOpt = await ingSelect.locator('option', { hasText: 'PW-REC-Rice' }).getAttribute('value');
    await ingSelect.selectOption(riceOpt!);
    await recipeModal.locator('input[type="number"]').first().fill('0.15');

    const saveRes1 = page.waitForResponse(
      (r) => r.url().endsWith('/api/v1/inventory/recipes') && r.request().method() === 'POST',
    );
    await recipeModal.getByRole('button', { name: /Save Recipe/i }).click();
    expect((await saveRes1).status()).toBe(201);
    await expect(recipeModal).toBeHidden();

    // Verify Configured (1) and 0.15 persisted after reload
    await page.reload();
    await page.getByRole('button', { name: 'Recipes', exact: true }).click();
    const reloadedCard = page.locator('.card-surface', { hasText: 'PW-REC-Dish' }).first();
    await expect(reloadedCard.getByText('1 ing.')).toBeVisible();
    await expect(reloadedCard.getByText(/0\.15/)).toBeVisible();

    // 3. Edit recipe quantity to 0.25 and verify persistence
    await reloadedCard.getByRole('button', { name: /Edit Recipe/i }).click();
    await expect(recipeModal).toBeVisible();
    await recipeModal.locator('input[type="number"]').first().fill('0.25');

    const saveRes2 = page.waitForResponse(
      (r) => r.url().endsWith('/api/v1/inventory/recipes') && r.request().method() === 'POST',
    );
    await recipeModal.getByRole('button', { name: /Save Recipe/i }).click();
    expect((await saveRes2).status()).toBe(201);
    await expect(recipeModal).toBeHidden();

    await page.reload();
    await page.getByRole('button', { name: 'Recipes', exact: true }).click();
    await expect(
      page.locator('.card-surface', { hasText: 'PW-REC-Dish' }).first().getByText(/0\.25/),
    ).toBeVisible();
  });
});
