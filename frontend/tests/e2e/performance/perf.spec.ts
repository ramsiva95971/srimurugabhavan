import { expect, test } from '@playwright/test';
import { attachErrorCollectors, ensureAuth } from '../fixtures/auth';

const PERF_ROUTES = ['/', '/food-entry', '/stock', '/reports'];

test.describe('Performance & Resource Budgets', () => {
  test('measures navigation timing, large assets, and zero runtime errors', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await ensureAuth(page);

    for (const route of PERF_ROUTES) {
      await page.goto(route, { waitUntil: 'load' });
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      const metrics = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0] as
          | PerformanceNavigationTiming
          | undefined;
        const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
        const largeResources = resources
          .filter((r) => (r.transferSize || 0) > 1_000_000)
          .map((r) => ({ name: r.name, bytes: r.transferSize }));
        return {
          domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : 0,
          loadMs: nav ? Math.round(nav.loadEventEnd) : 0,
          largeResources,
        };
      });

      expect(metrics.loadMs).toBeLessThan(10_000);
      expect(metrics.largeResources).toEqual([]);
    }

    expect(errors.consoleErrors).toEqual([]);
    expect(errors.pageErrors).toEqual([]);
    expect(errors.failedRequests).toEqual([]);
  });
});
