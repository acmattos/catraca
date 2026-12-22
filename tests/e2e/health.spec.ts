import { expect, test } from '@playwright/test';

test('the running application answers /health in a real browser', async ({ page }) => {
  const response = await page.goto('/health');
  expect(response?.status()).toBe(200);
  await expect(page.locator('body')).toContainText('"status":"ok"');
});
