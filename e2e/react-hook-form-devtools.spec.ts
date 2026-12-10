import { expect } from '@rstest/playwright';
import { test } from '../scripts/e2e-test';

const EMAIL_LABEL = /^Email/u;

for (const width of [1280, 390]) {
  test(`inspects the live React Hook Form demo at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ height: 900, width });
    await page.goto('/docs/blume-examples/registry/base-nova/protoform/demo/catalog/react-hook-form');
    const email = page.getByRole('textbox', { name: EMAIL_LABEL });
    await email.fill('ada@example.com');

    await page.getByRole('button', { name: 'Show dev panel' }).click();
    const panel = page.getByRole('complementary', { name: 'React Hook Form DevTools' });
    await expect(panel).toBeVisible();
    await panel.getByRole('searchbox', { name: 'Filter fields' }).fill('email');
    await expect(panel.getByText('email', { exact: true })).toBeVisible();
    await expect(panel.getByText('"ada@example.com"', { exact: true })).toBeVisible();

    await email.fill('not-an-email');
    await email.blur();
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(panel.getByText('Message', { exact: true })).toBeVisible();

    await panel.getByRole('button', { name: 'Close dev panel' }).click();
    await expect(page.getByRole('button', { name: 'Show dev panel' })).toBeFocused();
    await email.fill('grace@example.com');
    await email.blur();
    await expect(email).toHaveAttribute('aria-invalid', 'false');
    await page.getByRole('button', { name: 'Show dev panel' }).click();
    await expect(panel.getByText('"grace@example.com"', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  });
}
