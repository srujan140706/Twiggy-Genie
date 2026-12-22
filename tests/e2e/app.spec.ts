import { expect, test } from '@playwright/test';

test.describe('Twiggy Genie Web E2E', () => {
  test('logs in via quick session, chats with Genie, and previews order', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Twiggy Genie' })).toBeVisible();

    await page.getByRole('button', { name: /Launch Fresh Veg/i }).click();
    await page.waitForURL('/');
    await expect(page.getByText('Genie AI Concierge')).toBeVisible();

    const input = page.getByPlaceholder(/Order something spicy/i);
    await input.fill('Order something spicy under ₹300, no peanuts, veg');
    await page.getByRole('button', { name: 'Send' }).click();

    await expect(page.getByText(/tool call/i).first()).toBeVisible({ timeout: 20_000 });
  });

  test('navigates across profile, orders, and settings pages', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /Launch Fresh Veg/i }).click();
    await page.waitForURL('/');

    await page.getByRole('link', { name: 'Profile' }).click();
    await expect(page.getByRole('heading', { name: /Profile & Safety Rules/i })).toBeVisible();

    await page.getByRole('link', { name: 'Orders' }).click();
    await expect(page.getByRole('heading', { name: 'Order History' })).toBeVisible();

    await page.getByRole('link', { name: /Settings & MCP/i }).click();
    await expect(page.getByRole('heading', { name: /Settings & Remote MCP/i })).toBeVisible();
  });
});
