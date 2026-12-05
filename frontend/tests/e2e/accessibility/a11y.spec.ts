import { execSync } from 'node:child_process';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { ensureAuth } from '../fixtures/auth';

const A11Y_FOOD_DATE = '2098-07-01';

const A11Y_ROUTES = [
  '/',
  '/food-entry',
  '/expenses',
  '/stock',
  '/functions',
  '/staff-attendance',
  '/reports',
  '/settings',
];

test.describe('Accessibility Audits (@axe-core/playwright)', () => {
  test('login page has no critical accessibility violations', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    const critical = results.violations.filter((v) => v.impact === 'critical');
    expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
  });

  for (const route of A11Y_ROUTES) {
    test(`authenticated route ${route} has no critical accessibility violations`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await ensureAuth(page);
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      const results = await new AxeBuilder({ page }).analyze();
      const critical = results.violations.filter((v) => v.impact === 'critical');
      expect(critical, JSON.stringify(critical, null, 2)).toEqual([]);
    });
  }

  test.afterAll(() => {
    try {
      execSync(
        `docker exec restaurantos_postgres psql -U restaurantos -d restaurantos_test -c "DELETE FROM food_entries WHERE meal_session_id IN (SELECT id FROM meal_sessions WHERE business_date = '${A11Y_FOOD_DATE}'); DELETE FROM meal_sessions WHERE business_date = '${A11Y_FOOD_DATE}';"`,
        { stdio: 'ignore' },
      );
    } catch {
      // Ignore cleanup error if docker is unavailable
    }
  });

  test('food-entry quantity inputs have accessible labels on mobile and desktop', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureAuth(page);
    await page.goto('/food-entry');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByLabel('Business Date').fill(A11Y_FOOD_DATE);
    const startBtn = page.getByRole('button', { name: /Start BREAKFAST Session/i });
    await expect(startBtn).toBeVisible();
    await startBtn.click();
    await expect(page.getByLabel('Cooked').first()).toBeVisible();
    await expect(page.getByLabel('Remaining').first()).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 800 });
    const desktopResults = await new AxeBuilder({ page }).analyze();
    const desktopCritical = desktopResults.violations.filter((v) => v.impact === 'critical');
    expect(desktopCritical, JSON.stringify(desktopCritical, null, 2)).toEqual([]);
  });
});
