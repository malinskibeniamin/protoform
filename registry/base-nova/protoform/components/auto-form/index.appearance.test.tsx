import { describe, expect, rs, test } from '@rstest/core';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AutoForm } from '.';
import { createMockProvider, observeCallback } from './index.test-utils';

const profile = createMockProvider(
  [
    { fieldConfig: { label: 'Name' }, key: 'name', required: true, type: 'string' },
    {
      fieldConfig: { label: 'Address' },
      key: 'address',
      required: false,
      schema: [{ fieldConfig: { label: 'City' }, key: 'city', required: false, type: 'string' }],
      type: 'object',
    },
    {
      fieldConfig: { label: 'Contacts' },
      key: 'contacts',
      required: false,
      schema: [
        {
          key: 'contact',
          required: false,
          schema: [{ fieldConfig: { label: 'Email' }, key: 'email', required: false, type: 'string' }],
          type: 'object',
        },
      ],
      type: 'array',
    },
  ],
  { contacts: [{ email: 'a@example.com' }, { email: 'b@example.com' }] }
);

function nameFieldRoot() {
  return screen.getByRole('textbox', { name: /Name/u }).closest('[data-layout]');
}

describe('autoForm appearance', () => {
  test('keeps the split layout, divided sections, and card array items by default', () => {
    const { container } = render(<AutoForm schema={profile} />);

    expect(nameFieldRoot()).toHaveAttribute('data-layout', 'split');
    expect(screen.getByRole('heading', { name: 'Address' })).toHaveAttribute('data-slot', 'section-heading');
    expect(container.querySelector('[data-slot="section-body"]')).not.toHaveClass('border-l-2');
    expect(container.querySelectorAll('[data-slot="array-item"]')[0]).toHaveClass('rounded-xl');
  });

  test('stacks fields, indents section bodies, and separates array items on request', () => {
    const { container } = render(
      <AutoForm appearance={{ arrayItems: 'separated', layout: 'stacked', sections: 'indented' }} schema={profile} />
    );

    expect(nameFieldRoot()).toHaveAttribute('data-layout', 'stacked');
    expect(container.querySelector('[data-slot="section-body"]')).toHaveClass('border-l-2');
    const items = container.querySelectorAll('[data-slot="array-item"]');
    expect(items).toHaveLength(2);
    expect(items[0]).not.toHaveClass('rounded-xl');
    expect(items[0]).not.toHaveClass('border-t');
    expect(items[1]).toHaveClass('border-t');
  });
});

function singleVariant(required: boolean, customData: Record<string, unknown> = {}) {
  return createMockProvider(
    [
      {
        fieldConfig: { customData, label: 'Delivery' },
        key: 'delivery',
        required,
        schema: [
          {
            fieldConfig: { label: 'Webhook' },
            key: 'webhook',
            required: false,
            schema: [{ fieldConfig: { label: 'Endpoint' }, key: 'endpoint', required: false, type: 'string' }],
            type: 'object',
          },
        ],
        type: 'oneof',
      },
    ],
    { delivery: { case: undefined, value: undefined } }
  );
}

describe('single-variant oneofs', () => {
  test('a required oneof with one variant selects it and renders its fields without a picker', async () => {
    const user = userEvent.setup();
    const onSubmit = rs.fn();
    const onSubmitSignal = observeCallback(onSubmit);
    render(<AutoForm onSubmit={onSubmitSignal.handleCall} schema={singleVariant(true)} withSubmit />);

    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Delivery' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Delivery' }).closest('[data-layout]')).toHaveAttribute(
      'data-layout',
      'split'
    );
    expect(screen.queryByRole('heading', { name: 'Webhook' })).toBeNull();
    await user.click(screen.getByRole('textbox', { name: /Endpoint/u }));
    await user.paste('https://hooks.example.com');
    await user.click(screen.getByRole('button', { name: 'Submit' }));

    await onSubmitSignal.after(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({
      delivery: { case: 'webhook', value: { endpoint: 'https://hooks.example.com' } },
    });
  });

  test('a required oneof with one variant keeps its field test id', () => {
    render(<AutoForm schema={singleVariant(true)} testId="delivery-form" />);

    expect(screen.getByTestId('delivery-form-field-delivery')).toContainElement(
      screen.getByRole('heading', { name: 'Delivery' })
    );
  });

  test('selecting the sole required variant leaves the form clean', async () => {
    const onDirtyChange = rs.fn<(dirty: boolean) => void>();
    render(<AutoForm onDirtyChange={onDirtyChange} schema={singleVariant(true)} />);

    expect(await screen.findByRole('textbox', { name: /Endpoint/u })).toBeVisible();
    expect(onDirtyChange.mock.calls.map(([dirty]) => dirty)).toStrictEqual([false]);
  });

  test('a disabled required oneof with one variant is not selected for the user', async () => {
    const onDirtyChange = rs.fn<(dirty: boolean) => void>();
    const onDirtyChangeSignal = observeCallback(onDirtyChange);
    render(
      <AutoForm onDirtyChange={onDirtyChangeSignal.handleCall} schema={singleVariant(true, { immutable: true })} />
    );

    await onDirtyChangeSignal.after(1);
    expect(onDirtyChange).toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Delivery' })).toBeVisible();
    expect(screen.queryByRole('textbox', { name: /Endpoint/u })).toBeNull();
  });

  test('an optional oneof with one variant toggles it with a switch', async () => {
    const user = userEvent.setup();
    render(<AutoForm schema={singleVariant(false)} />);

    expect(screen.queryByRole('combobox')).toBeNull();
    const toggle = screen.getByRole('switch', { name: 'Delivery' });
    expect(screen.queryByRole('textbox', { name: /Endpoint/u })).toBeNull();
    await user.click(toggle);
    expect(screen.getByRole('textbox', { name: /Endpoint/u })).toBeVisible();
    await user.click(toggle);
    expect(screen.queryByRole('textbox', { name: /Endpoint/u })).toBeNull();
  });

  test('a oneof with several variants keeps the picker and does not repeat the variant heading', () => {
    const schema = createMockProvider(
      [
        {
          fieldConfig: { label: 'Delivery' },
          key: 'delivery',
          required: false,
          schema: [
            {
              fieldConfig: { label: 'Webhook' },
              key: 'webhook',
              required: false,
              schema: [{ fieldConfig: { label: 'Endpoint' }, key: 'endpoint', required: false, type: 'string' }],
              type: 'object',
            },
            {
              fieldConfig: { label: 'Queue' },
              key: 'queue',
              required: false,
              schema: [{ fieldConfig: { label: 'Topic' }, key: 'topic', required: false, type: 'string' }],
              type: 'object',
            },
          ],
          type: 'oneof',
        },
      ],
      { delivery: { case: 'webhook', value: { endpoint: '' } } }
    );
    render(<AutoForm schema={schema} />);

    const picker = screen.getByRole('combobox', { name: 'Delivery' });
    expect(within(picker).getByText('Webhook')).toBeVisible();
    expect(screen.getByRole('textbox', { name: /Endpoint/u })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Webhook' })).toBeNull();
  });
});

test('selects built-in renderers and anchors root rows and the submit action', () => {
  const schema = createMockProvider(
    [
      { key: 'name', required: true, type: 'string' },
      { key: 'latitude', required: true, type: 'number' },
      {
        key: 'extraSettings',
        required: true,
        schema: [{ key: 'retries', required: true, type: 'number' }],
        type: 'object',
      },
      {
        key: 'environment',
        options: [
          ['development', 'Development'],
          ['staging', 'Staging'],
          ['production', 'Production'],
        ],
        required: true,
        type: 'select',
      },
    ],
    { environment: 'production', extraSettings: { retries: 2 }, latitude: 12 }
  );

  render(
    <AutoForm
      fieldConfig={{
        extraSettings: { fieldType: 'json' },
        latitude: { inputProps: { max: 90, min: -90 } },
      }}
      schema={schema}
      withSubmit
    />
  );

  expect(screen.getByRole('textbox', { name: /name/iu }).closest('[data-slot="auto-form-field-row"]')).not.toBeNull();
  expect(screen.getByRole('button', { name: 'Submit' }).parentElement).toHaveAttribute(
    'data-slot',
    'auto-form-actions'
  );
  expect(screen.getByRole('slider')).toBeVisible();
  expect(screen.getByRole('spinbutton', { name: /latitude/iu })).toBeVisible();
  expect(screen.getByRole('button', { name: /switch to form/iu })).toBeVisible();
  const productionOption = screen.getByRole('radio', { name: 'Production' });
  expect(productionOption.tagName).toBe('BUTTON');
  expect(productionOption.closest('label')).toBeNull();
  expect(productionOption).toHaveAttribute('data-selected', 'true');
  expect(screen.getByRole('radio', { name: 'Development' })).toHaveAttribute('data-selected', 'false');
  expect(productionOption.parentElement?.className).toContain('sm:grid-cols-2');
});
