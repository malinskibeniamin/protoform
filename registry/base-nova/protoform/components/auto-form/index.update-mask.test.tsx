import { create } from '@bufbuild/protobuf';
import { describe, expect, rs, test } from '@rstest/core';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MaskableProfileSchema } from '@/examples/gen/protoform/examples/v1/forms_pb.js';
import { AutoForm, type AutoFormSubmitContext } from '.';
import { observeCallback } from './index.test-utils';

describe('autoForm update masks', () => {
  test('passes only touched protobuf fields to onSubmit', async () => {
    const user = userEvent.setup();
    const onSubmit = rs.fn<(message: unknown, form: unknown, context: AutoFormSubmitContext) => void>();
    const onSubmitSignal = observeCallback(onSubmit);
    render(
      <AutoForm
        defaultValues={create(MaskableProfileSchema, {
          displayName: 'Old name',
          name: 'profiles/123',
        })}
        onSubmit={onSubmitSignal.handleCall}
        schema={MaskableProfileSchema}
        withSubmit
      />
    );

    const displayName = screen.getByLabelText('Display Name', { exact: false });
    await user.clear(displayName);
    await user.type(displayName, 'New name');
    await user.click(screen.getByRole('button', { name: 'Submit' }));

    await onSubmitSignal.after(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[2].updateMask?.paths).toStrictEqual(['display_name']);
  });
});
