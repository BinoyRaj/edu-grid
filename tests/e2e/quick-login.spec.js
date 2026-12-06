// @ts-check
/** Quick-login buttons (dev/staging testing aid): list, one-click sign-in per role, API contract. */
const { test, expect } = require('@playwright/test');
const { USERS, DASHBOARDS } = require('../support/helpers');

test.describe('Quick login', () => {
  test('API lists the seeded demo accounts (non-production only)', async ({ request }) => {
    const res = await request.get('/api/auth/quick-accounts.php');
    expect(res.status()).toBe(200);
    const { data } = await res.json();
    expect(data.env).not.toBe('production');
    // one login per dashboard role (the panel is deliberately compact; other seeded accounts still work when typed)
    expect(data.accounts.map((a) => a.email)).toEqual(expect.arrayContaining(Object.keys(DASHBOARDS).map((k) => USERS[k])));
  });

  test('panel renders a button per account on the login page', async ({ page }) => {
    await page.goto('/login.html');
    await expect(page.locator('#quick-login')).toBeVisible();
    expect(await page.locator('[data-quick-login]').count()).toBeGreaterThanOrEqual(Object.keys(DASHBOARDS).length);
  });

  for (const [key, path] of Object.entries(DASHBOARDS)) {
    test(`one click signs in ${USERS[key]} → ${path}`, async ({ page }) => {
      await page.goto('/login.html');
      await page.locator(`[data-quick-login="${USERS[key]}"]`).click();
      await page.waitForURL(`**${path}`);
      await expect(page.locator('#page-title')).not.toBeEmpty();
    });
  }
});
