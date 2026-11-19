import { describe, expect, rs, test } from '@rstest/core';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AutoForm } from '.';
import { createMockProvider, observeCallback } from './index.test-utils';

describe('autoForm – onFieldChange callback', () => {
  test('calls onFieldChange when a field value changes', async () => {
    const user = userEvent.setup();
    const onFieldChange = rs.fn();
    const onFieldChangeSignal = observeCallback(onFieldChange);
    const schema = createMockProvider([
      { key: 'name', required: true, type: 'string' },
      { key: 'email', required: true, type: 'string' },
    ]);

    render(
      <AutoForm
        defaultValues={{ email: '', name: 'test' }}
        onFieldChange={onFieldChangeSignal.handleCall}
        schema={schema}
        testId="fieldchange"
        withSubmit
      />
    );

    const nameInput = screen.getByDisplayValue('test');
    await user.clear(nameInput);
    await user.type(nameInput, 'hello');

    await onFieldChangeSignal.after(1);
    expect(onFieldChange).toHaveBeenCalledWith('name', expect.anything(), expect.anything());

    const nameCalls = onFieldChange.mock.calls.filter((args: unknown[]) => args[0] === 'name');
    expect(nameCalls.length).toBeGreaterThan(0);
    const lastCall = nameCalls.at(-1);
    if (!lastCall) {
      throw new Error('Expected a name field change callback.');
    }
    expect(lastCall[1]).toBe('hello');
  });
});
