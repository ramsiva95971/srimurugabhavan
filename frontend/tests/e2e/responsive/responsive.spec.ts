import { expect, test } from '@playwright/test';
import {
  assertNoHorizontalOverflow,
  attachErrorCollectors,
  ensureAuth,
} from '../fixtures/auth';

const MOBILE_AND_TABLET_VIEWPORTS = [
  { name: 'mobile-320x740', width: 320, height: 740, isMobileNav: true },
  { name: 'mobile-360x800', width: 360, height: 800, isMobileNav: true },
  { name: 'mobile-375x812', width: 375, height: 812, isMobileNav: true },
  { name: 'mobile-390x844', width: 390, height: 844, isMobileNav: true },
  { name: 'mobile-430x932', width: 430, height: 932, isMobileNav: true },
  { name: 'tablet-768x1024', width: 768, height: 1024, isMobileNav: true },
  { name: 'tablet-820x1180', width: 820, height: 1180, isMobileNav: true },
];

const DESKTOP_VIEWPORTS = [
  { name: 'desktop-1024x768', width: 1024, height: 768 },
  { name: 'desktop-1280x800', width: 1280, height: 800 },
  { name: 'desktop-1440x900', width: 1440, height: 900 },
  { name: 'desktop-1920x1080', width: 1920, height: 1080 },
];

const KEY_PAGES = ['/', '/food-entry', '/expenses', '/stock', '/reports'];

test.describe('Responsive Mobile & Tablet Viewports', () => {
  for (const vp of MOBILE_AND_TABLET_VIEWPORTS) {
    test(`layout and navigation integrity at ${vp.name}`, async ({ page }) => {
      const errors = attachErrorCollectors(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await ensureAuth(page);

      for (const path of KEY_PAGES) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await assertNoHorizontalOverflow(page);

        if (vp.isMobileNav) {
          await expect(page.getByRole('navigation', { name: 'Mobile bottom navigation' })).toBeVisible();
        } else {
          await expect(page.locator('aside')).toBeVisible();
        }
      }

      expect(errors.consoleErrors).toEqual([]);
      expect(errors.pageErrors).toEqual([]);
      expect(errors.failedRequests).toEqual([]);
    });
  }
});

test.describe('Responsive Desktop Viewports', () => {
  for (const vp of DESKTOP_VIEWPORTS) {
    test(`layout and sidebar integrity at ${vp.name}`, async ({ page }) => {
      const errors = attachErrorCollectors(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await ensureAuth(page);

      for (const path of KEY_PAGES) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('aside')).toBeVisible();
        await expect(page.getByRole('navigation', { name: 'Mobile bottom navigation' })).toBeHidden();
        await assertNoHorizontalOverflow(page);
      }

      expect(errors.consoleErrors).toEqual([]);
      expect(errors.pageErrors).toEqual([]);
      expect(errors.failedRequests).toEqual([]);
    });
  }
});
