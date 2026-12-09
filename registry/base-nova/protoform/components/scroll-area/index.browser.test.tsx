import { page } from '@rstest/browser';
import { render } from '@rstest/browser-react';
import { expect, test } from '@rstest/core';
import { ScrollArea } from './index';

test('scroll area exposes a keyboard-scrollable viewport and keeps its content', async () => {
  const entries = Array.from({ length: 20 }, (_, index) => `Log entry ${index + 1}`);
  await render(
    <ScrollArea aria-label="Activity log" data-testid="log">
      <p>Log start</p>
      {entries.map((entry) => (
        <p key={entry}>{entry}</p>
      ))}
      <p>Log end</p>
    </ScrollArea>
  );
  const viewport = document.querySelector('[data-slot="scroll-area-viewport"]');
  if (!(viewport instanceof HTMLElement)) {
    throw new TypeError('Scroll area viewport is missing');
  }
  viewport.style.setProperty('max-height', '96px');
  await expect.element(page.getByText('Log start')).toBeVisible();
  await expect.poll(() => viewport.scrollHeight).toBeGreaterThan(96);
  viewport.focus();
  expect(document.activeElement).toBe(viewport);
  await page.getByTestId('log').getByText('Log start').press('End');
  await expect.poll(() => viewport.scrollTop).toBeGreaterThan(0);
});
