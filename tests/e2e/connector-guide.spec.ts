import { expect, test } from '@playwright/test';

test('a signed-out reader can set up the connector, find examples and reach the current policy', async ({page}) => {
  const response = await page.goto('/connector-guide.html');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle('Kanvas connector guide');
  await expect(page.getByRole('heading', {level:2})).toHaveText(['Server Description', 'Features', 'Setup Instructions', 'Authentication', 'Usage Examples', 'Privacy Policy', 'Support']);
  await expect(page.getByText('https://kanvas.host/mcp', {exact:true})).toBeVisible();
  await expect(page.locator('#examples dt')).toHaveCount(3);
  await expect(page.locator('#examples dd')).toHaveCount(3);
  await expect(page.getByText('Troubleshooting', {exact:true})).toBeVisible();
  await expect(page.getByRole('link', {name:'kanvas@open-kanvas.ai'})).toHaveAttribute('href','mailto:kanvas@open-kanvas.ai');
  await expect(page.getByRole('link', {name:'GitHub issues'})).toHaveAttribute('href','https://github.com/open-kanvas/kanvas/issues');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('link', {name:'full Kanvas Privacy Policy'}).click();
  await expect(page).toHaveURL(/\/legal\/privacy$/);
  await expect(page.getByRole('heading', {name:'Privacy Policy',exact:true})).toBeVisible();
  await expect(page.getByText('REVIEW DRAFT', {exact:false})).toHaveCount(0);
});
