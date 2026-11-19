import { BadRequestSchema } from '@buf/googleapis_googleapis.bufbuild_es/google/rpc/error_details_pb.js';
import { Code, ConnectError } from '@connectrpc/connect';
import { describe, expect, test } from '@rstest/core';
import { renderHook } from '@testing-library/react';
import { act } from 'react';

import { AutoFormExampleSchema } from '../../lib/protobuf-provider/gen/auto-form-example_pb';
import { useProtoForm } from '.';

describe('useProtoForm server errors', () => {
  test('humanizes violations mapped through singular and plural server path prefixes and keeps unmapped ones unchanged', () => {
    const { result } = renderHook(() =>
      useProtoForm(AutoFormExampleSchema, {
        serverPathPrefix: 'request',
        serverPathPrefixes: ['spec', 'instance'],
      })
    );
    const error = new ConnectError('Review the highlighted fields.', Code.InvalidArgument, {}, [
      {
        desc: BadRequestSchema,
        value: {
          fieldViolations: [
            { description: 'value is required', field: 'spec.primary_email' },
            { description: 'must contain at least 1 item(s)', field: 'instance.tags' },
            { description: '   ', field: 'request.homepage_url' },
            { description: 'value is required', field: 'other.unknown_field' },
          ],
        },
      },
    ]);

    let mapped: ReturnType<typeof result.current.setServerErrors> | undefined;
    act(() => {
      mapped = result.current.setServerErrors(error);
    });

    expect(result.current.getFieldState('primaryEmail').error?.message).toBe('Enter a value.');
    expect(result.current.getFieldState('tags').error?.message).toBe('Add at least one item.');
    expect(result.current.getFieldState('homepageUrl').error?.message).toBe('Review this value and try again.');
    expect(mapped?.handled).toBe(true);
    expect(mapped?.unmapped).toStrictEqual([{ description: 'value is required', field: 'other.unknown_field' }]);
  });

  test("maps violations on repeated-field items to the item's form path", () => {
    const { result } = renderHook(() => useProtoForm(AutoFormExampleSchema));
    const error = new ConnectError('Review the highlighted fields.', Code.InvalidArgument, {}, [
      {
        desc: BadRequestSchema,
        value: {
          fieldViolations: [{ description: 'value is required', field: 'previous_addresses[0].postal_code' }],
        },
      },
    ]);

    let mapped: ReturnType<typeof result.current.setServerErrors> | undefined;
    act(() => {
      mapped = result.current.setServerErrors(error);
    });

    expect(result.current.getFieldState('previousAddresses.0.postalCode').error?.message).toBe('Enter a value.');
    expect(mapped?.unmapped).toStrictEqual([]);
  });
});

test('retains multiple backend violations for the same field', async () => {
  const { result } = renderHook(() => useProtoForm(AutoFormExampleSchema));
  await Promise.resolve(
    act(() =>
      result.current.setServerErrors(
        new ConnectError('Invalid', Code.InvalidArgument, {}, [
          {
            desc: BadRequestSchema,
            value: {
              fieldViolations: [
                { field: 'primary_email', description: 'Enter an email' },
                { field: 'primary_email', description: 'Use a company email' },
              ],
            },
          },
        ])
      )
    )
  );
  const { error } = result.current.getFieldState('primaryEmail');
  expect(error?.message).toBe('Enter an email');
  expect(Object.values(error?.types ?? {})).toStrictEqual(['Enter an email', 'Use a company email']);
});
