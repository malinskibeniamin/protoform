import { expect } from '@rstest/playwright';
import { test } from '../scripts/e2e.test-utils';

const EMAIL_LABEL = /^Email/u;

function resolveColor(element: Element, token: string) {
  const probe = document.createElement('span');
  probe.hidden = true;
  probe.style.color = `var(${token})`;
  element.append(probe);
  const { color } = getComputedStyle(probe);
  probe.remove();
  return color;
}

for (const width of [1280, 390]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`inspects the live React Hook Form demo at ${width}px in ${colorScheme} mode`, async ({ page }) => {
      await page.setViewportSize({ height: 900, width });
      await page.emulateMedia({ colorScheme });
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
      await expect(panel.getByText('"not-an-email"', { exact: true })).toBeVisible();
      await email.blur();
      await expect(email).toHaveAttribute('aria-invalid', 'true');
      await expect(panel.getByText('Message', { exact: true })).toBeVisible();
      const group = page.locator('[data-slot="input-group"]').filter({ has: email });
      const borderColors = () =>
        group.evaluate((element) => {
          const style = getComputedStyle(element);
          return {
            top: style.borderTopColor,
            right: style.borderRightColor,
            bottom: style.borderBottomColor,
            left: style.borderLeftColor,
          };
        });
      const destructiveColor = await group.evaluate(resolveColor, '--destructive');
      await expect.poll(borderColors).toStrictEqual({
        top: destructiveColor,
        right: destructiveColor,
        bottom: destructiveColor,
        left: destructiveColor,
      });
      await expect(email).toHaveCSS('border-left-width', '0px');
      expect(await email.evaluate((element) => getComputedStyle(element).boxShadow)).not.toContain('3px');
      expect(await group.evaluate((element) => getComputedStyle(element).boxShadow)).toContain('3px');
      expect(await group.evaluate((element) => getComputedStyle(element).boxShadow)).toContain(
        colorScheme === 'dark' ? '/ 0.4)' : '/ 0.2)'
      );
      await email.press('Tab');
      await page.keyboard.press('Shift+Tab');
      await expect(email).toBeFocused();
      await expect(group).toHaveCSS('border-left-color', destructiveColor);

      await panel.getByRole('button', { name: 'Close dev panel' }).click();
      await expect(page.getByRole('button', { name: 'Show dev panel' })).toBeFocused();
      await expect(email).toHaveValue('not-an-email');
      await email.fill('grace@example.com');
      await email.blur();
      await expect(email).toHaveAttribute('aria-invalid', 'false');
      await email.press('Tab');
      await page.keyboard.press('Shift+Tab');
      await expect(email).toBeFocused();
      const focusColor = await group.evaluate(resolveColor, '--ring');
      await expect(group).toHaveCSS('border-left-color', focusColor);
      expect(await email.evaluate((element) => getComputedStyle(element).boxShadow)).not.toContain('3px');
      expect(await group.evaluate((element) => getComputedStyle(element).boxShadow)).toContain('3px');
      await page.getByRole('button', { name: 'Show dev panel' }).click();
      await expect(panel.getByText('"grace@example.com"', { exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    });
  }
}
