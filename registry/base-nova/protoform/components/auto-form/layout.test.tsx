import { expect, test } from '@rstest/core';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode, SubmitEvent } from 'react';

import { formSpacing } from './form-spacing';
import { FormField, FormLayout, FormSection, FormSubmit } from './layout';
import { shadcnUIComponents } from './shadcn-ui-components';
import { ProtoformUIProvider } from './ui-components';

function Provider({ children }: { children: ReactNode }) {
  return <ProtoformUIProvider components={shadcnUIComponents}>{children}</ProtoformUIProvider>;
}

test('gives nested sections semantic headings and submits through the form', async () => {
  const user = userEvent.setup();
  const submitted = Promise.withResolvers<FormData>();
  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    submitted.resolve(new FormData(event.currentTarget));
  }
  render(
    <FormLayout aria-label="Account settings" onSubmit={onSubmit}>
      <FormSection description="Choose where we contact you." required testId="profile" title="Profile">
        <FormSection divider={false} testId="contact" title="Contact">
          <FormSection title="Notifications">
            <FormField htmlFor="email" label="Email">
              <input id="email" name="email" />
            </FormField>
          </FormSection>
        </FormSection>
      </FormSection>
      <FormSubmit />
    </FormLayout>,
    { wrapper: Provider }
  );
  expect(screen.getByRole('form', { name: 'Account settings' })).toHaveClass(formSpacing.form);
  const profile = screen.getByRole('heading', { name: /Profile/u, level: 2 });
  expect(profile).toBeVisible();
  expect(profile).toHaveAttribute('data-slot', 'section-heading');
  expect(screen.getByTestId('profile').firstElementChild).toHaveTextContent('*');
  expect(screen.getByTestId('profile').firstElementChild).toHaveClass('border-b');
  expect(screen.getByTestId('contact').firstElementChild).not.toHaveClass('border-b');
  expect(screen.getByRole('heading', { name: 'Contact', level: 3 })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Notifications', level: 4 })).toBeVisible();
  expect(screen.getByText('Choose where we contact you.')).toBeVisible();

  await user.type(screen.getByRole('textbox', { name: 'Email' }), 'ada@example.com');
  await user.click(screen.getByRole('button', { name: 'Submit' }));
  const entry = await submitted.promise;
  expect(entry.get('email')).toBe('ada@example.com');
});

test('shows help until the form field has an error', () => {
  const field = (error?: string, helpText?: string) => (
    <FormField error={error} helpText={helpText} htmlFor="name" label="Name" testId="field">
      <input id="name" />
    </FormField>
  );
  const { rerender } = render(field(undefined, 'Your full name'), { wrapper: Provider });
  expect(screen.getByTestId('field')).toHaveClass(formSpacing.labelStack);
  expect(screen.getByRole('textbox', { name: 'Name' })).toBeVisible();
  expect(screen.getByText('Your full name')).toBeVisible();

  rerender(field('Required', 'Your full name'));
  expect(screen.getByText('Required')).toBeVisible();
  expect(screen.queryByText('Your full name')).not.toBeInTheDocument();
  rerender(field());
  expect(screen.getByTestId('field')).toHaveTextContent(/^Name$/u);
});

test('uses an explicit submit label when provided', () => {
  render(<FormSubmit>Save</FormSubmit>, { wrapper: Provider });
  expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'submit');
});
