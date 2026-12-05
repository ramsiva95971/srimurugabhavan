import { expect, type BrowserContext, type Page } from '@playwright/test';

export const OWNER_EMAIL = process.env.E2E_OWNER_EMAIL || 'owner@srimurugabhavan.local';
export const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD || '12345';

let cachedStorageState: Awaited<ReturnType<BrowserContext['storageState']>> | undefined;

export async function login(page: Page, email = OWNER_EMAIL, password = OWNER_PASSWORD) {
  await page.goto('/login');
  await page.getByLabel(/Owner Email|Email/i).fill(email);
  await page.getByRole('textbox', { name: 'Password' }).fill(password);
  await page.getByRole('button', { name: /Sign In/i }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

export async function ensureAuth(page: Page) {
  if (!cachedStorageState) {
    await login(page);
    cachedStorageState = await page.context().storageState();
    return;
  }
  if (cachedStorageState.cookies.length > 0) {
    await page.context().addCookies(cachedStorageState.cookies);
  }
  for (const origin of cachedStorageState.origins) {
    await page.goto(origin.origin);
    await page.evaluate((items) => {
      for (const { name, value } of items) {
        localStorage.setItem(name, value);
      }
    }, origin.localStorage);
  }
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

export async function assertNoHorizontalOverflow(page: Page) {
  const result = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(result.scrollWidth).toBeLessThanOrEqual(result.innerWidth);
}

export function attachErrorCollectors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 500) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  return { consoleErrors, pageErrors, failedRequests };
}
