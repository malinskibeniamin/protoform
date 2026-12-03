import { create, fromBinary, toBinary, toJson } from '@bufbuild/protobuf';
import { describe, expect, rs, test } from '@rstest/core';
import { renderHook, waitFor } from '@testing-library/react';
import { act } from 'react';

import '../../lib/protobuf-provider/auto-form-example-annotations.js';

import { AutoFormExampleSchema } from '../../lib/protobuf-provider/gen/auto-form-example_pb.js';

import { useProtoForm, useProtoFormDefaults } from './index.js';

const emptyDefaults = create(AutoFormExampleSchema) as Record<string, unknown>;

function defaults(overrides: Record<string, unknown> = {}) {
  return { ...emptyDefaults, ...overrides };
}

describe('useProtoFormDefaults', () => {
  test('creates typed defaults from a proto schema', () => {
    const result = useProtoFormDefaults(AutoFormExampleSchema, {
      age: 25,
      username: 'default_user',
    });

    expect(result.username).toBe('default_user');
    expect(result.age).toBe(25);
    expect((result as Record<string, unknown>)['$typeName']).toBe('protoform.v1.AutoFormExample');
  });

  test('works with no init (empty message)', () => {
    const result = useProtoFormDefaults(AutoFormExampleSchema);
    expect(result.username).toBe('');
    expect(result.age).toBe(0);
  });
});

describe('useProtoForm', () => {
  test('returns form instance with all proto helpers', () => {
    const { result } = renderHook(() => useProtoForm(AutoFormExampleSchema, { defaultValues: defaults() }));

    expect(result.current.register).toBeDefined();
    expect(result.current.handleSubmit).toBeDefined();
    expect(result.current.formState).toBeDefined();
    expect(result.current.createMessage).toBeDefined();
    expect(result.current.createUpdateMask).toBeDefined();
    expect(result.current.setOneofValue).toBeDefined();
    expect(result.current.getNestedErrors).toBeDefined();
  });

  test('reflects invalid state when mode enables continuous validation', async () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults(),
        mode: 'all',
      })
    );

    await waitFor(() => {
      expect(result.current.formState.isValid).toBe(false);
    });
  });

  test('produces field-level errors for invalid values', async () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({ username: 'ab' }),
        mode: 'all',
      })
    );

    await act(async () => {
      await result.current.trigger();
    });

    await waitFor(() => {
      expect(result.current.formState.errors.username).toBeDefined();
      expect(result.current.formState.errors.username?.message).toMatch(/3/u);
    });
  });

  test('clears errors when values become valid', async () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({ username: 'ab' }),
        mode: 'all',
      })
    );

    await act(async () => {
      await result.current.trigger();
    });

    await waitFor(() => {
      expect(result.current.formState.errors.username).toBeDefined();
    });

    await act(async () => {
      result.current.setValue('username', 'valid_user');
      await result.current.trigger();
    });

    await waitFor(() => {
      expect(result.current.formState.errors.username).toBeUndefined();
    });
  });
});

describe('useProtoForm — update mask', () => {
  test('preserves message clearing when a sibling is edited afterward', async () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({
          primaryEmail: 'old@example.com',
          shippingAddress: { city: 'Warsaw', lineOne: '1 Main Street' },
        }),
      })
    );

    act(() => {
      result.current.setValue('shippingAddress', undefined, { shouldDirty: true });
    });
    act(() => {
      result.current.setValue('primaryEmail', 'new@example.com', { shouldDirty: true });
    });

    await waitFor(() => {
      expect(result.current.createUpdateMask().paths).toStrictEqual(['primary_email', 'shipping_address']);
    });
    expect(result.current.createMessage().shippingAddress).toBeUndefined();
    expect(result.current.createMessage().primaryEmail).toBe('new@example.com');
  });

  test('derives the mask from fields changed through react-hook-form', async () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({
          primaryEmail: 'old@example.com',
          shippingAddress: { city: 'Warsaw', lineOne: '1 Main Street' },
        }),
      })
    );

    act(() => {
      result.current.setValue('primaryEmail', 'new@example.com', {
        shouldDirty: true,
      });
      result.current.setValue('shippingAddress.city', 'Krakow', {
        shouldDirty: true,
      });
    });

    await waitFor(() => {
      expect(result.current.createUpdateMask().paths).toStrictEqual(['primary_email', 'shipping_address.city']);
    });
  });

  test('starts a new mask baseline after reset', async () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({
          primaryEmail: 'old@example.com',
          shippingAddress: { city: 'Warsaw', lineOne: '1 Main Street' },
        }),
      })
    );

    act(() => {
      result.current.setValue('primaryEmail', 'saved@example.com', {
        shouldDirty: true,
      });
    });
    act(() => {
      result.current.reset(result.current.getValues());
      result.current.setValue('shippingAddress.city', 'Gdansk', {
        shouldDirty: true,
      });
    });

    await waitFor(() => {
      expect(result.current.createUpdateMask().paths).toStrictEqual(['shipping_address.city']);
    });
  });
});

describe('useProtoForm — createMessage', () => {
  test('preserves configured empty repeated strings', () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({ tags: ['alpha', '', 'omega'] }),
        emptyRepeatedStringPolicies: { tags: 'preserve' },
      })
    );

    expect(result.current.createMessage().tags).toStrictEqual(['alpha', '', 'omega']);
  });

  test('preserves unknown fields from parsed default values', () => {
    const originalBytes = toBinary(
      AutoFormExampleSchema,
      create(AutoFormExampleSchema, { age: 25, username: 'unknown_fields' })
    );
    const unknownFieldBytes = [0xb8, 0x3e, 0x07];
    const parsedDefaultValues = fromBinary(
      AutoFormExampleSchema,
      Uint8Array.from([...originalBytes, ...unknownFieldBytes])
    );
    const defaultValues = defaults({
      $typeName: parsedDefaultValues.$typeName,
      $unknown: parsedDefaultValues.$unknown,
      age: parsedDefaultValues.age,
      username: parsedDefaultValues.username,
    });
    const { result } = renderHook(() => useProtoForm(AutoFormExampleSchema, { defaultValues }));

    act(() => {
      result.current.setValue('age', 26, { shouldDirty: true });
    });

    const message = result.current.createMessage();
    const editedBytes = toBinary(AutoFormExampleSchema, message);
    expect(message.age).toBe(26);
    expect(message.$unknown).toStrictEqual(parsedDefaultValues.$unknown);
    expect([...editedBytes].slice(-unknownFieldBytes.length)).toStrictEqual(unknownFieldBytes);
  });

  test('builds a protobuf message from current form values', () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({ age: 25, username: 'test_user' }),
      })
    );

    const message = result.current.createMessage();
    expect(message.$typeName).toBe('protoform.v1.AutoFormExample');
    expect(message.username).toBe('test_user');
    expect(message.age).toBe(25);
  });

  test('strips stale protobuf metadata from RHF internal state', async () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({
          preferredContact: { case: 'preferredEmail', value: 'a@b.com' },
          username: 'stale_test',
        }),
      })
    );

    await act(async () => {
      result.current.setOneofValue('preferredContact', 'preferredPhone', '+1555');
      await result.current.trigger();
    });

    const message = result.current.createMessage();
    const json = toJson(AutoFormExampleSchema, message);
    expect(json).toStrictEqual(expect.objectContaining({ preferredPhone: '+1555' }));
    expect(message.preferredContact.case).toBe('preferredPhone');
    expect(message.preferredContact.value).toBe('+1555');
  });

  test('produces a message that survives JSON round-trip', () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({
          accessTier: 2,
          age: 30,
          primaryEmail: 'rt@example.com',
          username: 'roundtrip_user',
        }),
      })
    );

    const message = result.current.createMessage();
    const json = toJson(AutoFormExampleSchema, message);

    expect(json).toStrictEqual(
      expect.objectContaining({
        accessTier: 'ACCESS_TIER_EDITOR',
        age: 30,
        primaryEmail: 'rt@example.com',
        username: 'roundtrip_user',
      })
    );
  });
});

describe('useProtoForm — nested messages', () => {
  test('handles nested object values and creates message', () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({
          shippingAddress: {
            city: 'Portland',
            lineOne: '100 Main St',
            state: 'OR',
          },
        }),
      })
    );

    const message = result.current.createMessage();
    expect(message.shippingAddress?.lineOne).toBe('100 Main St');
    expect(message.shippingAddress?.city).toBe('Portland');
  });

  test('validates nested field constraints', async () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({
          shippingAddress: { city: 'x', lineOne: 'ab' },
          username: 'valid_user',
        }),
        mode: 'all',
      })
    );

    await act(async () => {
      await result.current.trigger();
    });

    await waitFor(() => {
      const { errors } = result.current.formState;
      const hasNestedErrors =
        errors.shippingAddress !== undefined || Object.keys(errors).some((k) => k.startsWith('shippingAddress'));
      expect(hasNestedErrors).toBe(true);
    });
  });
});

describe('useProtoForm — oneof fields', () => {
  test('creates message with oneof values from defaults', () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({
          preferredContact: { case: 'preferredEmail', value: 'oneof@test.com' },
          username: 'oneof_user',
        }),
      })
    );

    const message = result.current.createMessage();
    expect(message.preferredContact.case).toBe('preferredEmail');
    expect(message.preferredContact.value).toBe('oneof@test.com');
  });

  test('handles unset oneof gracefully', () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({ username: 'no_contact' }),
      })
    );

    const message = result.current.createMessage();
    expect(message.preferredContact.case).toBeUndefined();
  });

  test('setOneofValue switches oneof branch without casts', async () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({
          preferredContact: { case: 'preferredEmail', value: 'first@test.com' },
        }),
      })
    );

    await act(async () => {
      result.current.setOneofValue('preferredContact', 'preferredPhone', '+1234567890');
      await result.current.trigger();
    });

    const message = result.current.createMessage();
    expect(message.preferredContact.case).toBe('preferredPhone');
    expect(message.preferredContact.value).toBe('+1234567890');
  });

  test('throws when setOneofValue targets a non-oneof field', () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({ username: 'guard_test' }),
      })
    );

    expect(() => {
      result.current.setOneofValue('username', 'someCase', 'someValue');
    }).toThrow('target is not a oneof field');
  });
});

describe('useProtoForm — getNestedErrors', () => {
  test('returns undefined when no errors exist', async () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({ username: 'valid_user' }),
      })
    );

    await waitFor(() => {
      expect(result.current.getNestedErrors('shippingAddress.lineOne')).toBeUndefined();
    });
  });

  test('drills into nested error objects', async () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        defaultValues: defaults({
          shippingAddress: { city: 'x', lineOne: 'ab' },
          username: 'valid_user',
        }),
        mode: 'all',
      })
    );

    await act(async () => {
      await result.current.trigger();
    });

    await waitFor(() => {
      const errors = result.current.getNestedErrors('shippingAddress');
      expect(errors).toBeDefined();
    });
  });
});

describe('unknown oneof edit sources', () => {
  for (const baseline of ['native', 'async', 'reset', 'reset callback']) {
    test(`${baseline} defaults report ambiguous selections through the normal submit resolver`, async () => {
      const known = create(AutoFormExampleSchema, { username: 'valid_user' });
      const source = fromBinary(
        AutoFormExampleSchema,
        Uint8Array.from([...toBinary(AutoFormExampleSchema, known), 0xfa, 0xf0, 0x04, 0])
      );
      const onSubmit = rs.fn();
      const initial = baseline === 'reset' ? known : source;
      const suppliedDefaults = baseline === 'async' ? () => Promise.resolve(source) : initial;
      const { result } = renderHook(() => useProtoForm(AutoFormExampleSchema, { defaultValues: suppliedDefaults }));
      expect(result.current.formState.errors.root).toBeUndefined();
      await waitFor(() => expect(result.current.getValues('username')).toBe('valid_user'));
      await act(async () => {
        if (baseline === 'reset') {
          result.current.reset(source);
        }
        if (baseline === 'reset callback') {
          result.current.reset((values) => ({ ...values, username: 'reset_user' }));
        }
        result.current.setOneofValue('preferredContact', 'preferredEmail', 'forms@example.com', {
          shouldValidate: false,
        });
        await result.current.handleSubmit(onSubmit)();
      });
      await waitFor(() => expect(result.current.formState.errors.root?.message).toContain('unknown wire fields'));
      expect(onSubmit).not.toHaveBeenCalled();
      expect(() => result.current.createMessage()).toThrow(/unknown wire fields/u);
    });
  }
});
