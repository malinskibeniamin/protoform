import { describe, expect, rs, test } from '@rstest/core';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SchemaProvider } from '../auto-form/core-types';
import { observeCallback } from '../auto-form/index.test-utils';
import { AutoForm } from '.';

describe('experimental React Hook Form v8 AutoForm conformance', () => {
  test('keeps the v8-native API and submits transformed provider output', async () => {
    const user = userEvent.setup();
    const onSubmit = rs.fn();
    const onSubmitSignal = observeCallback(onSubmit);
    const onFormInit = rs.fn<(form: { register: unknown; control: unknown }) => void>();
    const schema = createNameSchema((values) => ({
      data: { name: values.name.trim().toUpperCase() },
      success: true,
    }));

    render(<AutoForm onFormInit={onFormInit} onSubmit={onSubmitSignal.handleCall} schema={schema} withSubmit />);

    await user.type(screen.getByRole('textbox', { name: /name/iu }), ' ada ');
    await user.click(screen.getByRole('button', { name: 'Submit' }));

    await onSubmitSignal.after(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toStrictEqual({ name: 'ADA' });
    expect(onFormInit.mock.calls[0]?.[0].register).toBeTypeOf('function');
    expect(onFormInit.mock.calls[0]?.[0].control).toBeDefined();
  });

  test('uses v8 field keys to append and remove primitive repeated fields', async () => {
    const user = userEvent.setup();
    const onSubmit = rs.fn();
    const onSubmitSignal = observeCallback(onSubmit);
    const schema: SchemaProvider<{ tags: string[] }> = {
      getDefaultValues: () => ({ tags: ['first'] }),
      parseSchema: () => ({
        fields: [
          {
            key: 'tags',
            required: false,
            schema: [{ key: 'item', required: true, type: 'string' }],
            type: 'array',
          },
        ],
      }),
      validateSchema: (values) => ({ data: values, success: true }),
    };

    render(<AutoForm onSubmit={onSubmitSignal.handleCall} schema={schema} withSubmit />);

    await user.click(screen.getByRole('button', { name: /add tags/iu }));
    const inputs = screen.getAllByRole('textbox');
    await user.type(requireInput(inputs[1]), 'second');

    const [firstRemoveButton] = screen.getAllByRole('button', { name: /remove item/iu });
    if (!firstRemoveButton) {
      throw new Error('Expected the first repeated-field remove button.');
    }
    await user.click(firstRemoveButton);
    await user.click(screen.getByRole('button', { name: 'Submit' }));

    await onSubmitSignal.after(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toStrictEqual({ tags: ['second'] });
  });

  test('renders every provider field failure, focuses the first v8 field, and renders a root error once', async () => {
    const user = userEvent.setup();
    const schema = createNameSchema(() => ({
      errors: [
        { message: 'Name is required.', path: ['name'] },
        { message: 'Name must be unique.', path: ['name'] },
      ],
      success: false,
    }));

    render(<AutoForm schema={schema} withSubmit />);
    await user.click(screen.getByRole('button', { name: 'Submit' }));

    const fieldError = await screen.findByRole('alert');
    const input = screen.getByRole('textbox', { name: /name/iu });
    expect(fieldError).toHaveTextContent('Name is required.');
    expect(fieldError).toHaveTextContent('Name must be unique.');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveFocus();

    cleanup();
    const schemaRoot = createNameSchema(() => ({
      errors: [{ message: 'Provider exploded.', path: [] }],
      success: false,
    }));

    render(<AutoForm schema={schemaRoot} withSubmit />);
    await user.click(screen.getByRole('button', { name: 'Submit' }));

    const rootError = await screen.findByRole('alert');
    expect(rootError.textContent?.match(/Provider exploded\./gu)).toHaveLength(1);
  });
});

function createNameSchema(
  validateSchema: SchemaProvider<{ name: string }>['validateSchema'] = (values) => ({ data: values, success: true })
) {
  return {
    getDefaultValues: () => ({ name: '' }),
    parseSchema: () => ({
      fields: [{ key: 'name', required: true, type: 'string' }],
    }),
    validateSchema,
  };
}

function requireInput(value: unknown) {
  if (!(value instanceof HTMLInputElement)) {
    throw new TypeError('Expected an input element.');
  }
  return value;
}
