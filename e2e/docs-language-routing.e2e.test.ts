import { describe, expect } from '@rstest/playwright';
import { withLocale } from '../scripts/e2e.test-utils';

describe('browser-language routing', () => {
  const test = withLocale('pl-PL');

  test('routes first visits but remembers an explicit language choice @cross-browser', async ({ page }) => {
    await page.goto('/docs?reader=first#intro');
    await expect(page).toHaveURL(/\/docs\/pl\?reader=first#intro$/u);
    await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
    const header = page.getByRole('banner');
    await header.getByLabel('Język: Polski', { exact: true }).click();
    await header.getByRole('link', { exact: true, name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.goto('/docs');
    await expect(page).toHaveURL(/\/docs$/u);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('does not reroute a deep link with no translated API reference', async ({ page }) => {
    await page.goto('/docs/reference');
    await expect(page).toHaveURL(/\/docs\/reference$/u);
    await expect(page.getByRole('heading', { name: 'Protoform bookstore Connect API' })).toBeVisible();
    await expect(page.locator("[aria-label^='Language:']")).toHaveCount(0);
  });
});
