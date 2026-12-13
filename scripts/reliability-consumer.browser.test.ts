import { expect } from '@rstest/playwright';
import { test } from './e2e.test-utils';
import { reliabilityBaseURL } from './e2e-context';

const outlineCases = [
  ...['input', 'file', 'password', 'number', 'adorned', 'legacy-combobox'].map((name) => ({
    name,
    owner: 'input:not([aria-hidden=true])',
    control: 'input:not([aria-hidden=true])',
    halfBorder: true,
  })),
  { name: 'textarea', owner: 'textarea', control: 'textarea', halfBorder: true },
  ...['inline-start', 'inline-end', 'block-start', 'block-end'].flatMap((align) => [
    { name: `group-${align}`, owner: '[data-slot=input-group]', control: 'input', halfBorder: false },
    { name: `textarea-${align}`, owner: '[data-slot=input-group]', control: 'textarea', halfBorder: false },
  ]),
  { name: 'select', owner: '[data-slot=select-trigger]', control: '[role=combobox]', halfBorder: true },
  { name: 'native-select', owner: 'select', control: 'select', halfBorder: true },
  ...['outline', 'primary', 'secondary'].flatMap((variant) =>
    ['false', 'true', 'indeterminate'].map((checked) => ({
      name: `checkbox-${variant}-${checked}`,
      owner: '[role=checkbox]',
      control: '[role=checkbox]',
      halfBorder: true,
    }))
  ),
  ...['default', 'card'].map((variant) => ({
    name: `radio-${variant}`,
    owner: '[role=radio]',
    control: '[role=radio]',
    halfBorder: variant === 'default',
  })),
  { name: 'choicebox', owner: '[data-slot=card]', control: '[role=radio]', halfBorder: false },
  { name: 'switch', owner: '[role=switch]', control: '[role=switch]', halfBorder: true },
  { name: 'combobox', owner: '[data-slot=input-group]', control: 'input', halfBorder: false },
  { name: 'chips', owner: '[data-slot=combobox-chips]', control: 'input', halfBorder: true },
  { name: 'multi-select', owner: '[role=button]', control: '[role=button]', halfBorder: false },
  { name: 'otp', owner: '[data-slot=input-otp-group]', control: 'input', halfBorder: false },
];
const auxiliaryCases = [
  ...['accent-outline', 'dashed', 'destructive-outline', 'inverse-outline', 'secondary-outline'].map(
    (variant) => `button-${variant}`
  ),
  'toggle',
  'badge-neutral-outline',
  'badge-simple-outline',
  'copy',
  'calendar',
];

function outlineFailures({ cases, state }: { cases: typeof outlineCases; state: 'invalid' | 'focus' }) {
  const probe = document.createElement('span');
  probe.hidden = true;
  document.body.append(probe);
  const color = (value: string) => {
    probe.style.color = value;
    return getComputedStyle(probe).color;
  };
  const destructive = color('rgb(220 38 38)');
  const halfDestructive = color('color-mix(in oklab, rgb(220 38 38) 50%, transparent)');
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const ring = color(
    state === 'invalid'
      ? `color-mix(in oklab, rgb(220 38 38) ${dark ? 40 : 20}%, transparent)`
      : 'color-mix(in oklab, rgb(163 163 163) 50%, transparent)'
  );
  probe.remove();
  return cases.flatMap(({ name, owner, halfBorder }) => {
    const selector = name === 'otp' && state === 'focus' ? '[data-slot=input-otp-slot][data-active=true]' : owner;
    const elements = document.querySelectorAll(`[data-testid="${name}"] ${selector}`);
    if (elements.length === 0) {
      return [`${name}: missing outline owner`];
    }
    const owners = state === 'focus' ? [...elements].slice(0, 1) : [...elements];
    return owners.flatMap((element) => {
      const style = getComputedStyle(element);
      let expected = dark && halfBorder ? halfDestructive : destructive;
      if (state === 'focus') {
        expected = 'rgb(163, 163, 163)';
      }
      const expectedRing = state === 'focus' && name === 'radio-card' ? 'rgb(163, 163, 163)' : ring;
      const ringSpread = state === 'focus' && name === 'radio-card' ? 4 : 3;
      const borders = [style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor];
      return [
        ...((state === 'focus' && name === 'radio-card') || borders.every((border) => border === expected)
          ? []
          : [`${name}: borders ${borders.join(', ')} instead of ${expected}`]),
        ...(style.boxShadow.includes(`${expectedRing} 0px 0px 0px ${ringSpread}px`)
          ? []
          : [`${name}: missing outer error ring (${style.boxShadow})`]),
        ...[...element.querySelectorAll('input, textarea, [data-slot=input-otp-slot]')].flatMap((input) =>
          getComputedStyle(input).boxShadow.includes('3px') ? [`${name}: duplicate inner ring`] : []
        ),
      ];
    });
  });
}

async function focusPaint(element: Element, selectors?: { boundary: string; owner: string }) {
  const section = element.closest('section[data-testid]') ?? element;
  const transitions = section
    .getAnimations({ subtree: true })
    .filter((animation) => animation instanceof CSSTransition);
  await Promise.all(transitions.map((transition) => transition.finished));
  const style = getComputedStyle(element);
  const transparent =
    style.opacity === '0' || style.outlineWidth === '0px' || style.outlineColor === 'rgba(0, 0, 0, 0)';
  const boundary = selectors && section.querySelector(selectors.boundary);
  return {
    outline: transparent ? 'none' : style.outlineStyle,
    boundaryShadow: boundary && getComputedStyle(boundary).boxShadow,
    nativeShadow: style.boxShadow,
    isOwner: selectors && element.matches(selectors.owner),
  };
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`installed control outline matrix in ${colorScheme} mode`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => {
      errors.push(error.message);
    });
    await page.emulateMedia({ colorScheme });
    await page.goto(`${reliabilityBaseURL}/outlines.html`);
    await expect(page.locator('section[data-testid]')).toHaveCount(outlineCases.length + auxiliaryCases.length);
    await page.getByRole('button', { name: 'Show errors', exact: true }).click();
    await expect
      .poll(() => page.evaluate(outlineFailures, { cases: outlineCases, state: 'invalid' as const }))
      .toStrictEqual([]);
    await page.getByRole('button', { name: 'Clear errors', exact: true }).click();
    async function checkFocus(index: number, state: 'invalid' | 'focus') {
      const entry = outlineCases[index];
      if (!entry) {
        return;
      }
      const { name, owner, control } = entry;
      const section = page.getByTestId(name);
      const input = section.locator(control).first();
      await input.press('Shift');
      await expect(input).toBeFocused();
      const boundary = name === 'otp' && state === 'focus' ? '[data-active=true]' : owner;
      const paint = await input.evaluate(focusPaint, { boundary, owner });
      expect(paint.outline, name).toBe('none');
      expect(paint.boundaryShadow, name).toMatch(/0px 0px 0px [23]px/u);
      expect(/0px 0px 0px [23]px/u.test(paint.nativeShadow), name).toBe(paint.isOwner);
      await expect.poll(() => page.evaluate(outlineFailures, { cases: [entry], state })).toStrictEqual([]);
      await checkFocus(index + 1, state);
    }
    await checkFocus(0, 'focus');
    await page.getByRole('button', { name: 'Show errors', exact: true }).click();
    await checkFocus(0, 'invalid');
    expect(errors).toStrictEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  });

  test(`installed action and calendar focus borders in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(`${reliabilityBaseURL}/outlines.html`);
    async function checkAction(index: number, invalid: boolean) {
      const name = auxiliaryCases[index];
      if (name === undefined) {
        return;
      }
      const section = page.getByTestId(name);
      let selector = name === 'calendar' ? 'select' : 'button';
      if (name.startsWith('badge-')) {
        selector = 'a';
      }
      const control = section.locator(selector).first();
      await control.press('Shift');
      await expect(control).toBeFocused();
      const { outline } = await control.evaluate(focusPaint);
      expect(outline, name).toBe('none');
      const boundary = name === 'calendar' ? section.locator('.rdp-dropdown_root').first() : control;
      const half = colorScheme === 'dark' && name.startsWith('button-');
      const expected = await page.evaluate(
        ({ invalid: isInvalid, half: isHalf, name: caseName }) => {
          const probe = document.createElement('span');
          probe.style.color = isInvalid && caseName !== 'calendar' ? 'rgb(220 38 38)' : 'rgb(163 163 163)';
          if (!isInvalid && caseName === 'copy') {
            probe.style.color = 'rgb(229 229 229)';
          }
          if (isInvalid && isHalf) {
            probe.style.color = 'color-mix(in oklab, rgb(220 38 38) 50%, transparent)';
          }
          document.body.append(probe);
          const { color } = getComputedStyle(probe);
          probe.remove();
          return color;
        },
        { invalid, half, name }
      );
      await expect(boundary).toHaveCSS('border-left-color', expected);
      await checkAction(index + 1, invalid);
    }
    await checkAction(0, false);
    await page.getByRole('button', { name: 'Show errors', exact: true }).click();
    await checkAction(0, true);
  });
}

test('installed custom focus boundaries retain a visible system outline in forced colors', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto(`${reliabilityBaseURL}/outlines.html`);
  const names = ['radio-card', 'choicebox', 'multi-select', 'badge-neutral-outline', 'badge-simple-outline'];
  async function checkSystemOutline(index: number) {
    const name = names[index];
    if (name === undefined) {
      return;
    }
    const control = page
      .getByTestId(name)
      .locator(name.startsWith('badge-') ? 'a' : '[role=radio], [role=button]')
      .first();
    await control.press('Shift');
    await expect(control).toBeFocused();
    const { outline } = await control.evaluate(focusPaint);
    expect(outline, name).not.toBe('none');
    await checkSystemOutline(index + 1);
  }
  await checkSystemOutline(0);
});

test('installed custom options show creation failures and recover after retry', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });
  await page.goto(`${reliabilityBaseURL}/custom-options.html`);
  const input = page.getByRole('combobox');
  await input.fill('new');
  await page.getByRole('option', { name: /create.*new/iu }).click();
  await expect(page.getByRole('alert')).toHaveText('Creation failed. Try again.');
  await input.clear();
  await input.press('Escape');
  await input.blur();
  await expect(input).toHaveValue('');
  await expect(page.getByLabel('Selected region')).toHaveText('{}');
  await expect(page.getByRole('listbox')).not.toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('Creation failed. Try again.');
  await expect(page).toHaveScreenshot('custom-option-error.png');
  await input.fill('next');
  await page.getByRole('option', { name: /create.*next/iu }).click();
  await expect(page.getByLabel('Selected region')).toHaveText('{"region":"next"}');
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(errors).toStrictEqual([]);
});

test('installed controls retain paginated selections and announce every error', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });
  await page.goto(`${reliabilityBaseURL}/`);
  const title = page.getByRole('textbox', { name: /Title/u });
  const methods = page.getByRole('button', { name: 'Multi-select trigger' });
  await expect(methods).toContainText('post');
  const chevronOffset = await methods.evaluate((trigger) => {
    const chevron = trigger.querySelector(':scope > svg');
    if (!chevron) {
      throw new Error('Missing multi-select chevron');
    }
    const triggerBounds = trigger.getBoundingClientRect();
    const chevronBounds = chevron.getBoundingClientRect();
    return Math.abs(chevronBounds.y + chevronBounds.height / 2 - triggerBounds.y - triggerBounds.height / 2);
  });
  expect.soft(chevronOffset, 'The chevron stays vertically centered in the trigger').toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(title).toHaveAccessibleDescription(/Enter a title\s+Use at least three characters/u);
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  await expect(methods).toHaveAttribute('aria-invalid', 'true');
  await expect(methods).toHaveAccessibleDescription('Choose at least one method');
  const choice = page.getByRole('combobox', { name: /Choice/u });
  await expect(choice).toHaveAttribute('aria-invalid', 'true');
  await expect(choice).toHaveAccessibleDescription('Choose an option');
  await title.blur();
  await expect(page).toHaveScreenshot('reliability-errors.png');
  await page.getByRole('button', { name: 'Load more' }).click();
  await methods.click();
  await expect(page.getByRole('option', { name: 'POST', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: 'GET', exact: true })).toBeVisible();
  const search = page.getByRole('combobox', { name: 'Search options' });
  await expect.soft(search).not.toHaveAttribute('aria-invalid', 'true');
  const searchWidth = await search.evaluate((input) => input.getBoundingClientRect().width);
  const popupWidth = await page
    .getByRole('dialog', { name: 'Select options' })
    .evaluate((popup) => popup.getBoundingClientRect().width);
  expect
    .soft(searchWidth / popupWidth, 'Search fills the popup row instead of shrinking to its default width')
    .toBeGreaterThan(0.8);
  await expect(page).toHaveScreenshot('reliability-options.png');
  await page.keyboard.press('Escape');
  await title.fill('Recovered');
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByLabel('Submitted values')).toContainText('"methods":["post"]');
  await expect(page.getByText('Enter a title', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(methods).toContainText('post');
  expect(errors).toStrictEqual([]);
});

for (const version of ['v7', 'v8']) {
  test(`installed ${version} native defaults retain untouched precision after reset`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => {
      errors.push(error.message);
    });
    await page.goto(`${reliabilityBaseURL}/native.html`);
    const section = page.getByRole('region', { name: `${version} timestamp` });
    const input = section.getByLabel('Created at');
    await expect(input).toHaveValue(/T\d{2}:00:37\.123$/u);
    await section.getByRole('button', { name: 'Inspect timestamp' }).click();
    await expect(section.getByLabel('Timestamp payload')).toContainText('"nanos":123456789');
    await input.fill('2026-10-03T12:01:37.123');
    await section.getByRole('button', { name: 'Inspect timestamp' }).click();
    await expect(section.getByLabel('Timestamp payload')).toContainText('"nanos":123000000');
    await section.getByRole('button', { name: 'Reset record' }).click();
    await expect(input).toHaveValue(/T\d{2}:02:37\.456$/u);
    await section.getByRole('button', { name: 'Inspect timestamp' }).click();
    await expect(section.getByLabel('Timestamp payload')).toContainText('"nanos":456789123');
    await input.blur();
    await expect(section).toHaveScreenshot(`native-defaults-${version}.png`);
    await page.reload();
    await expect(page.getByRole('region', { name: `${version} timestamp` }).getByLabel('Created at')).toHaveValue(
      /T\d{2}:00:37\.123$/u
    );
    expect(errors).toStrictEqual([]);
  });
}

for (const { formWidth, gap } of [
  { formWidth: 320, gap: 12 },
  { formWidth: 900, gap: 16 },
]) {
  test(`installed indented sections keep fields ${gap}px from their divider in a ${formWidth}px form`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => {
      errors.push(error.message);
    });
    await page.goto(`${reliabilityBaseURL}/indented-sections.html`);
    await page.locator('form').evaluate((form, width) => {
      form.style.width = `${width}px`;
    }, formWidth);
    const dividerGaps = await Promise.all(
      ['Model', 'Endpoint'].map((name) =>
        page.getByRole('textbox', { name }).evaluate((control) => {
          let divider = control.parentElement;
          while (divider && Number.parseFloat(getComputedStyle(divider).borderLeftWidth) < 2) {
            divider = divider.parentElement;
          }
          if (!divider) {
            throw new Error('Expected the field inside an indented section');
          }
          const ruleEdge =
            divider.getBoundingClientRect().left + Number.parseFloat(getComputedStyle(divider).borderLeftWidth);
          return Math.round(control.getBoundingClientRect().left - ruleEdge);
        })
      )
    );
    expect(dividerGaps, 'Section and oneof fields keep the same gap from their divider').toStrictEqual([gap, gap]);
    expect(errors).toStrictEqual([]);
  });
}
