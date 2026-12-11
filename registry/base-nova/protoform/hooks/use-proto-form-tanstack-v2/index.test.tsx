import type { MessageShape } from '@bufbuild/protobuf';
import { describe, expect, rs, test } from '@rstest/core';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

import '../../lib/protobuf-provider/auto-form-example-annotations';
import { AutoFormExampleSchema } from '../../lib/protobuf-provider/gen/auto-form-example_pb';
import { useProtoForm } from '.';

describe('experimental TanStack Form v2 useProtoForm', () => {
  test('keeps the v2-native form surface and adds protobuf message, mask, and oneof helpers', () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: {
          age: 0,
          preferredContact: {
            case: 'preferredEmail',
            value: 'ada@example.com',
          },
          username: '',
        },
      })
    );

    expect(result.current.Field).toBeTypeOf('function');
    expect(result.current.Subscribe).toBeTypeOf('function');
    expect(result.current.atom).toBeDefined();
    expect('store' in result.current).toBe(false);
    expect(result.current.createMessage).toBeTypeOf('function');
    expect(result.current.createUpdateMask).toBeTypeOf('function');
    expect(result.current.setOneofValue).toBeTypeOf('function');

    act(() => {
      result.current.setFieldValue('username', 'ada_user');
    });

    expect(result.current.createMessage().username).toBe('ada_user');
    expect(result.current.createUpdateMask().paths).toStrictEqual(['username']);

    act(() => {
      result.current.setOneofValue('preferredContact', 'preferredPhone', '+48123456789');
    });

    expect(result.current.createMessage().preferredContact).toStrictEqual({
      case: 'preferredPhone',
      value: '+48123456789',
    });
  });

  test('runs protobuf validation through the v2 validator pipeline alongside native validators and exposes the validated message', async () => {
    const onSubmit = rs.fn();
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: {
          age: 0,
          username: 'ab',
        },
        onSubmit,
      })
    );

    let errors: Awaited<ReturnType<typeof result.current.handleSubmit>> = [];
    await Promise.resolve(
      act(async () => {
        errors = await result.current.handleSubmit();
      })
    );

    expect(onSubmit).not.toHaveBeenCalled();
    expect(errors).not.toHaveLength(0);
    expect(result.current.state.isInvalid).toBe(true);

    const onValidSubmit =
      rs.fn<(result: { validatorOutputs: readonly [undefined, MessageShape<typeof AutoFormExampleSchema>] }) => void>();
    const { result: valid } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: buildValidProtoFormValues(),
        onSubmit: onValidSubmit,
        validators: [{ run: () => undefined, triggers: [] }],
      })
    );

    await Promise.resolve(
      act(async () => {
        await valid.current.handleSubmit();
      })
    );

    expect(onValidSubmit).toHaveBeenCalledTimes(1);
    const [call] = onValidSubmit.mock.calls;
    if (!call) {
      throw new Error('Expected native form submission');
    }
    const [{ validatorOutputs }] = call;
    expect(validatorOutputs).toHaveLength(2);
    expect(validatorOutputs[0]).toBeUndefined();
    expect(validatorOutputs[1].$typeName).toBe('protoform.v1.AutoFormExample');
    expect(validatorOutputs[1].username).toBe('protoform_admin');

    const onSubmitNative = rs.fn();
    let nativeValidations = 0;
    function nativeValidator() {
      nativeValidations += 1;
      return { fields: { username: 'Native validation failed.' } };
    }
    const { result: resultNative } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: {
          age: 25,
          username: 'valid_user',
        },
        onSubmit: onSubmitNative,
        validators: [{ run: nativeValidator, triggers: [] }],
      })
    );

    await Promise.resolve(
      act(async () => {
        await resultNative.current.handleSubmit();
      })
    );

    expect(nativeValidations).toBe(1);
    expect(onSubmitNative).not.toHaveBeenCalled();
  });
});

function buildValidProtoFormValues() {
  return {
    accessTier: 3,
    age: 34,
    avatarBytes: 'AQIDBA==',
    bio: 'A protobuf-backed form with Buf reflection and Protovalidate.',
    createdAt: '2026-03-17T09:00',
    employeeNumber: '4001',
    homepageUrl: 'https://protoform.com',
    labels: [{ key: 'team', value: 'frontend' }],
    maximumThreshold: 10,
    minimumThreshold: 5,
    officeLocations: [
      {
        key: 'hq',
        value: {
          city: 'San Francisco',
          country: 1,
          lineOne: '500 Harbor Way',
          postalCode: '94107',
          state: 'CA',
        },
      },
    ],
    preferredContact: {
      case: 'preferredEmail',
      value: 'forms@protoform.com',
    },
    primaryEmail: 'forms@protoform.com',
    reminderInterval: '300s',
    resourceId: '123e4567-e89b-12d3-a456-426614174000',
    shippingAddress: {
      city: 'San Francisco',
      country: 1,
      lineOne: '500 Harbor Way',
      postalCode: '94107',
      state: 'CA',
    },
    storageQuotaBytes: '4096',
    tags: ['forms'],
    username: 'protoform_admin',
    writablePaths: ['profile'],
  };
}
