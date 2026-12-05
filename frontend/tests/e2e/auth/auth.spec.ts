import { expect, test } from '@playwright/test';
import { OWNER_EMAIL, OWNER_PASSWORD, login } from '../fixtures/auth';

test.describe('Authentication & Session Flows', () => {
  test('redirects unauthenticated access on protected route to /login', async ({ page }) => {
    await page.goto('/expenses');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Sri Murugabhavan' })).toBeVisible();
  });

  test('rejects invalid credentials and keeps user on /login', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel(/Owner Email|Email/i).fill(OWNER_EMAIL);
    await page.getByRole('textbox', { name: 'Password' }).fill('wrong-password-123');
    await page.getByRole('button', { name: /Sign In/i }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('valid login persists across reload and logout clears session', async ({ page }) => {
    await login(page, OWNER_EMAIL, OWNER_PASSWORD);

    await page.reload();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const signOutBtn = page.getByRole('button', { name: /Sign Out|Logout/i }).first();
    await signOutBtn.click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
