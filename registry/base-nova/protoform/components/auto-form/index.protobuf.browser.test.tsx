import type { MessageShape } from '@bufbuild/protobuf';
import { page } from '@rstest/browser';
import { render } from '@rstest/browser-react';
import { expect, rs, test } from '@rstest/core';
import '@/registry/base-nova/protoform/lib/protobuf-provider/auto-form-example-annotations';
import { AutoFormExampleSchema } from '@/registry/base-nova/protoform/lib/protobuf-provider/gen/auto-form-example_pb';
import { AutoForm } from '.';
import { buildValidProtoDefaults } from './index.protobuf.fixture';
import { observeCallback } from './index.test-utils';

const SUBMIT_BUTTON = /submit/iu;
const FIELD_ERROR_TEXT = /must be at least 3 characters/iu;
const MESSAGE_ERROR_TEXT = /minimum threshold must be less than or equal to maximum threshold/iu;

test('renders registered descriptions and submits protobuf-shaped output', async () => {
  const onSubmit = rs.fn<(message: MessageShape<typeof AutoFormExampleSchema>) => void>();
  const onSubmitSignal = observeCallback(onSubmit);

  await render(
    <AutoForm
      defaultValues={buildValidProtoDefaults()}
      formOptions={{ mode: 'all' }}
      modes={['advanced']}
      onSubmit={onSubmitSignal.handleCall}
      schema={AutoFormExampleSchema}
      withSubmit
    />
  );

  await expect.element(page.getByText('Public handle shown in mentions and admin lists.')).toBeVisible();
  await expect.element(page.getByText('Exactly one preferred contact route can be selected at a time.')).toBeVisible();
  await expect.element(page.getByText(/this field is required\./iu)).toHaveCount(0);
  await expect.element(page.getByText(/use (?:2-40|0-0) characters\./iu)).toHaveCount(0);

  await page.getByRole('button', { name: SUBMIT_BUTTON }).click();

  await onSubmitSignal.after(1);
  expect(onSubmit).toHaveBeenCalledTimes(1);

  const [submissionCall] = onSubmit.mock.calls;
  if (!submissionCall) {
    throw new Error('Expected a submitted protobuf value.');
  }
  const [submittedValue] = submissionCall;
  expect(submittedValue.$typeName).toBe('protoform.v1.AutoFormExample');
  expect(submittedValue.employeeNumber).toBe(4001n);
  expect(submittedValue.storageQuotaBytes).toBe(4096n);
  expect([...submittedValue.avatarBytes]).toStrictEqual([1, 2, 3, 4]);
  expect(submittedValue.labels).toStrictEqual({ team: 'frontend' });
  expect(submittedValue.officeLocations['hq']?.city).toBe('San Francisco');
  expect(submittedValue.preferredContact).toStrictEqual({
    case: 'preferredEmail',
    value: 'forms@protoform.com',
  });
  expect(submittedValue.createdAt?.$typeName).toBe('google.protobuf.Timestamp');
  expect(submittedValue.reminderInterval?.$typeName).toBe('google.protobuf.Duration');
  expect(submittedValue.writablePaths?.paths).toStrictEqual(['profile']);
});

test('shows protobuf field-level and message-level validation feedback', async () => {
  const onSubmit = rs.fn<(message: MessageShape<typeof AutoFormExampleSchema>) => void>();

  await render(
    <AutoForm
      defaultValues={{
        ...buildValidProtoDefaults(),
        maximumThreshold: 4,
        minimumThreshold: 12,
        preferredContact: { case: 'preferredEmail', value: 'forms@protoform.com' },
        username: 'rp',
      }}
      formOptions={{ mode: 'all' }}
      modes={['advanced']}
      onSubmit={onSubmit}
      schema={AutoFormExampleSchema}
      withSubmit
    />
  );

  await page.getByRole('button', { name: SUBMIT_BUTTON }).click();

  await expect.element(page.getByText(FIELD_ERROR_TEXT)).toBeVisible();
  await expect.element(page.getByText(MESSAGE_ERROR_TEXT)).toBeVisible();
  expect(onSubmit).not.toHaveBeenCalled();
});
