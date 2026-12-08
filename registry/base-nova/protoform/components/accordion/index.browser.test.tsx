import { page } from '@rstest/browser';
import { render } from '@rstest/browser-react';
import { expect, test } from '@rstest/core';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './index';

test('accordion keeps keyboard disclosure, single selection and cancellation', async () => {
  await render(
    <Accordion>
      <AccordionItem value="general">
        <AccordionTrigger>General</AccordionTrigger>
        <AccordionContent>General settings</AccordionContent>
      </AccordionItem>
      <AccordionItem value="advanced">
        <AccordionTrigger>Advanced</AccordionTrigger>
        <AccordionContent>Advanced settings</AccordionContent>
      </AccordionItem>
      <AccordionItem onOpenChange={(_, details) => details.cancel()} value="protected">
        <AccordionTrigger>Protected</AccordionTrigger>
        <AccordionContent>Protected settings</AccordionContent>
      </AccordionItem>
    </Accordion>
  );

  const general = page.getByRole('button', { name: 'General' });
  const advanced = page.getByRole('button', { name: 'Advanced' });
  const protectedSection = page.getByRole('button', { name: 'Protected' });
  await general.press('Enter');
  await expect.element(page.getByText('General settings')).toBeVisible();
  await general.press('Tab');
  await expect.element(advanced).toBeFocused();
  await advanced.press('Space');
  await expect.element(general).toHaveAttribute('aria-expanded', 'false');
  await expect.element(page.getByText('Advanced settings')).toBeVisible();
  await protectedSection.press('Enter');
  await expect.element(protectedSection).toHaveAttribute('aria-expanded', 'false');
  await expect.element(advanced).toHaveAttribute('aria-expanded', 'true');
  await advanced.press('Enter');
  await expect.element(advanced).toHaveAttribute('aria-expanded', 'false');
});
