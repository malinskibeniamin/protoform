import type { MessageShape } from '@bufbuild/protobuf';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { describe, expect, rs, test } from '@rstest/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildValidProtoDefaults } from './index.protobuf.fixture';
import { observeCallback } from './index.test-utils';

import '@/registry/base-nova/protoform/lib/protobuf-provider/auto-form-example-annotations';

import { formValuesToProto } from '@/registry/base-nova/protoform/lib/protobuf-provider';
import {
  AddressSchema,
  AutoFormExampleSchema,
} from '@/registry/base-nova/protoform/lib/protobuf-provider/gen/auto-form-example_pb';

import { AutoForm } from '.';

const TAGS_ADD_BUTTON = /add tags/iu;
const REMOVE_ITEM_BUTTON = /remove item/iu;
const PREFERRED_CONTACT_LABEL = /preferred contact/iu;
const PREFERRED_PHONE_LABEL = /preferred phone/iu;
const SUBMIT_BUTTON = /submit/iu;
const hideOtherFields = (...visibleFields: string[]) =>
  Object.fromEntries(
    AutoFormExampleSchema.members
      .filter((member) => !visibleFields.includes(member.localName))
      .map((member) => [member.localName, { customData: { hidden: true } }])
  );

const contactFieldConfig = hideOtherFields('preferredContact');
const sourceFieldConfig = hideOtherFields('username', 'employeeNumber');
const tagsFieldConfig = hideOtherFields('tags');

function wireFields(fields: MessageShape<typeof AutoFormExampleSchema>['$unknown']) {
  return Array.from(fields ?? [], ({ no, wireType, data }) => ({ no, wireType, data: [...data] }));
}

describe('autoForm – protobuf forms', () => {
  test('shows the root compatibility error instead of submitting over an unrecognized stored branch', async () => {
    const user = userEvent.setup();
    const onSubmit = rs.fn();
    const known = formValuesToProto(AutoFormExampleSchema, {
      ...buildValidProtoDefaults(),
      preferredContact: { case: undefined },
    });
    const source = fromBinary(
      AutoFormExampleSchema,
      Uint8Array.from([...toBinary(AutoFormExampleSchema, known), 0xfa, 0xf0, 0x04, 0])
    );
    render(
      <AutoForm
        defaultValues={source}
        fieldConfig={contactFieldConfig}
        modes={['advanced']}
        onSubmit={onSubmit}
        schema={AutoFormExampleSchema}
        withSubmit
      />
    );
    await user.click(screen.getByRole('combobox', { name: PREFERRED_CONTACT_LABEL }));
    await user.click(await screen.findByRole('option', { name: PREFERRED_PHONE_LABEL }));
    await user.type(await screen.findByLabelText(PREFERRED_PHONE_LABEL), '+14155550123');
    await user.click(screen.getByRole('button', { name: SUBMIT_BUTTON }));
    expect(await screen.findByText(/unknown wire fields/u)).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test('hydrates and preserves the edit source message through the React Hook Form adapter', async () => {
    const user = userEvent.setup();
    const onSubmit = rs.fn<(message: MessageShape<typeof AutoFormExampleSchema>) => void>();
    const onSubmitSignal = observeCallback(onSubmit);
    const base = formValuesToProto(AutoFormExampleSchema, buildValidProtoDefaults());
    if (!base.shippingAddress) {
      throw new Error('Expected valid defaults to include a shipping address.');
    }
    const addressWithUnknown = fromBinary(
      AddressSchema,
      Uint8Array.from([...toBinary(AddressSchema, base.shippingAddress), 0x98, 0x06, 0x01])
    );
    const knownSource = create(AutoFormExampleSchema, {
      ...base,
      shippingAddress: addressWithUnknown,
    });
    const source = fromBinary(
      AutoFormExampleSchema,
      Uint8Array.from([...toBinary(AutoFormExampleSchema, knownSource), 0x98, 0x06, 0x02])
    );

    const { unmount } = render(
      <AutoForm
        defaultValues={source}
        fieldConfig={sourceFieldConfig}
        modes={['advanced']}
        onSubmit={onSubmitSignal.handleCall}
        schema={AutoFormExampleSchema}
        withSubmit
      />
    );
    expect(screen.getByDisplayValue('protoform_admin')).toBeVisible();
    expect(screen.getByDisplayValue('4001')).toBeVisible();
    await user.click(screen.getByRole('button', { name: SUBMIT_BUTTON }));
    await onSubmitSignal.after(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);

    const [submissionCall] = onSubmit.mock.calls;
    if (!submissionCall) {
      throw new Error('Expected an edited protobuf value.');
    }
    const [submitted] = submissionCall;
    if (!(submitted.shippingAddress && source.shippingAddress)) {
      throw new Error('Expected submitted and source shipping addresses.');
    }
    expect(wireFields(submitted.$unknown)).toStrictEqual([{ no: 99, wireType: 0, data: [2] }]);
    expect(wireFields(submitted.shippingAddress.$unknown)).toStrictEqual([{ no: 99, wireType: 0, data: [1] }]);

    unmount();
    onSubmit.mockClear();
    render(
      <AutoForm
        defaultValues={source}
        fieldConfig={sourceFieldConfig}
        modes={['advanced']}
        onSubmit={onSubmitSignal.handleCall}
        resolver={async (values) => ({
          errors: {},
          values: formValuesToProto(AutoFormExampleSchema, {
            ...values,
            username: 'normalized_admin',
          }),
        })}
        schema={AutoFormExampleSchema}
        withSubmit
      />
    );
    await user.click(screen.getByRole('button', { name: SUBMIT_BUTTON }));
    await onSubmitSignal.after(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);

    const [normalizedCall] = onSubmit.mock.calls;
    if (!normalizedCall) {
      throw new Error('Expected a normalized protobuf value.');
    }
    const [normalized] = normalizedCall;
    expect(normalized.username).toBe('normalized_admin');
    expect(wireFields(normalized.$unknown)).toStrictEqual([{ no: 99, wireType: 0, data: [2] }]);
  });

  test('switches protobuf oneof cases and submits the latest selection', async () => {
    const user = userEvent.setup();
    const onSubmit = rs.fn<(message: MessageShape<typeof AutoFormExampleSchema>) => void>();
    const onSubmitSignal = observeCallback(onSubmit);

    render(
      <AutoForm
        defaultValues={buildValidProtoDefaults()}
        fieldConfig={contactFieldConfig}
        formOptions={{ mode: 'all' }}
        modes={['advanced']}
        onSubmit={onSubmitSignal.handleCall}
        schema={AutoFormExampleSchema}
        withSubmit
      />
    );

    fireEvent.click(screen.getByRole('combobox', { name: PREFERRED_CONTACT_LABEL }));

    const phoneOption = await screen.findByRole('option', { name: PREFERRED_PHONE_LABEL });
    fireEvent.pointerEnter(phoneOption, { pointerType: 'touch' });
    fireEvent.pointerDown(phoneOption, { pointerType: 'touch' });
    fireEvent.click(phoneOption);

    const phoneInput = await screen.findByLabelText(PREFERRED_PHONE_LABEL);
    fireEvent.change(phoneInput, { target: { value: '+14155550123' } });

    await user.click(screen.getByRole('button', { name: SUBMIT_BUTTON }));

    await onSubmitSignal.after(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);

    expect(onSubmit.mock.calls[0]?.[0].preferredContact).toStrictEqual({
      case: 'preferredPhone',
      value: '+14155550123',
    });
  });

  test('updates protobuf collection values when rows are added and removed', async () => {
    const user = userEvent.setup();
    const onSubmit = rs.fn<(message: MessageShape<typeof AutoFormExampleSchema>) => void>();
    const onSubmitSignal = observeCallback(onSubmit);

    render(
      <AutoForm
        defaultValues={buildValidProtoDefaults()}
        fieldConfig={tagsFieldConfig}
        modes={['advanced']}
        onSubmit={onSubmitSignal.handleCall}
        schema={AutoFormExampleSchema}
        testId="tags-form"
        withSubmit
      />
    );

    expect(screen.getByDisplayValue('forms')).toBeInTheDocument();
    const removeButtonsBefore = screen.getAllByRole('button', { name: REMOVE_ITEM_BUTTON });
    const initialRemoveCount = removeButtonsBefore.length;

    await user.click(screen.getByRole('button', { name: TAGS_ADD_BUTTON }));

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: REMOVE_ITEM_BUTTON })).toHaveLength(initialRemoveCount + 1);
    });

    const addedTag = screen.getAllByRole('textbox').at(1);
    if (!addedTag) {
      throw new Error('Expected an input for the newly added tag.');
    }
    await user.type(addedTag, 'billing');
    await user.click(screen.getByRole('button', { name: SUBMIT_BUTTON }));
    await onSubmitSignal.after(1);
    expect(onSubmit.mock.calls[0]?.[0].tags).toStrictEqual(['forms', 'billing']);

    const [removeOriginal] = screen.getAllByRole('button', { name: REMOVE_ITEM_BUTTON });
    if (!removeOriginal) {
      throw new Error('Expected a remove button for the first tag.');
    }
    await user.click(removeOriginal);

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: REMOVE_ITEM_BUTTON })).toHaveLength(initialRemoveCount);
    });
    await user.click(screen.getByRole('button', { name: SUBMIT_BUTTON }));
    await onSubmitSignal.after(2);
    expect(onSubmit.mock.calls[1]?.[0].tags).toStrictEqual(['billing']);
  });
});
