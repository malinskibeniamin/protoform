import { expect, test } from '@rstest/core';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactHookFormDemo } from '../catalog/react-hook-form';

const EMAIL_LABEL = /^Email/u;

test('the React Hook Form demo exposes its live form through built-in DevTools', async () => {
  const user = userEvent.setup();
  render(<ReactHookFormDemo />);

  await user.click(screen.getByRole('button', { name: 'Show dev panel' }));
  const panel = screen.getByRole('complementary', { name: 'React Hook Form DevTools' });
  await user.type(within(panel).getByRole('searchbox', { name: 'Filter fields' }), 'email');
  expect(within(panel).getByText('email', { exact: true })).toBeInTheDocument();

  const email = screen.getByRole('textbox', { name: EMAIL_LABEL });
  await user.clear(email);
  await user.type(email, 'ada@example.com');
  expect(within(panel).getByText('"ada@example.com"', { exact: true })).toBeInTheDocument();

  await user.click(within(panel).getByRole('button', { name: 'Close dev panel' }));
  expect(screen.getByRole('button', { name: 'Show dev panel' })).toHaveFocus();
  expect(email).toHaveValue('ada@example.com');
});
