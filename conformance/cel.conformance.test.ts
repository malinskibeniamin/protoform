import { create } from '@bufbuild/protobuf';
import { createValidator } from '@bufbuild/protovalidate';
import { describe, expect, test } from '@rstest/core';

import { createProtoFormSchema, ProtoProvider } from '../registry/base-nova/protoform/lib/protobuf-provider/index.js';
import { CelRuleMatrixSchema } from './gen/protoform/conformance/v1/conformance_pb.js';
import {
  InvalidCelCompileSchema,
  InvalidCelRuntimeSchema,
  InvalidCelTypeSchema,
  InvalidCelUnknownSchema,
} from './gen/protoform/conformance/v1/expected_failures_pb.js';
import { TransitiveCelConsumerSchema } from './gen/protoform/conformance/v1/transitive_cel_pb.js';

const validForm = {
  booleanValue: 'ok',
  child: { name: 'child-primary' },
  children: [{ name: 'child-one' }, { name: 'child-two' }],
  messageValue: 'ok',
  secondMessageValue: 'ok',
  stringValue: 'ok',
};

function paths(
  issues:
    | readonly {
        path?: readonly (PropertyKey | { key: PropertyKey })[] | undefined;
      }[]
    | undefined
): string[][] {
  return (issues ?? []).map((issue) =>
    (issue.path ?? []).map((segment) =>
      String(typeof segment === 'object' && segment !== null && 'key' in segment ? segment.key : segment)
    )
  );
}

describe('cel validation conformance', () => {
  test('resolves transitive imported and nested enum symbols through Standard Schema', async () => {
    const schema = createProtoFormSchema(TransitiveCelConsumerSchema);

    const valid = await schema['~standard'].validate({
      deployment: { environment: 20, releaseTrack: 7 },
    });
    const invalid = await schema['~standard'].validate({
      deployment: { environment: 10, releaseTrack: 9 },
    });

    expect(valid.issues).toBeUndefined();
    expect(invalid.issues).toStrictEqual([
      {
        message: 'Production deployments require the stable release track.',
        path: ['deployment'],
      },
    ]);
  });

  test('resolves transitive imported and nested enum symbols through ProtoProvider', () => {
    const provider = new ProtoProvider(TransitiveCelConsumerSchema);

    expect(
      provider.validateSchema({
        deployment: { environment: 20, releaseTrack: 7 },
      })
    ).toMatchObject({ success: true });
    expect(
      provider.validateSchema({
        deployment: { environment: 10, releaseTrack: 9 },
      })
    ).toStrictEqual({
      errors: [
        {
          message: 'Production deployments require the stable release track.',
          path: ['deployment'],
        },
      ],
      success: false,
    });
  });

  test('blocks a CEL runtime failure safely and recovers for valid input', () => {
    const provider = new ProtoProvider(InvalidCelRuntimeSchema);

    expect(provider.validateSchema({ value: 0 })).toStrictEqual({
      errors: [{ message: 'Validation could not be completed.', path: [] }],
      success: false,
    });
    expect(provider.validateSchema({ value: 1 })).toMatchObject({ success: true, data: { value: 1 } });
  });

  test('preserves a field boolean CEL rule id, message, and form path', async () => {
    const message = create(CelRuleMatrixSchema, {
      ...validForm,
      booleanValue: 'bad',
    });
    const validatorResult = createValidator().validate(CelRuleMatrixSchema, message);
    const standardResult = await createProtoFormSchema(CelRuleMatrixSchema)['~standard'].validate({
      ...validForm,
      booleanValue: 'bad',
    });

    expect(validatorResult).toMatchObject({
      kind: 'invalid',
      violations: [
        expect.objectContaining({
          message: 'boolean field rule failed',
          ruleId: 'cel.field.boolean',
        }),
      ],
    });
    expect(paths(standardResult.issues)).toContainEqual(['booleanValue']);
  });

  test('preserves a dynamic field CEL error string and stable form path', async () => {
    const result = await createProtoFormSchema(CelRuleMatrixSchema)['~standard'].validate({
      ...validForm,
      stringValue: 'bad',
    });

    expect(result.issues).toStrictEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: 'received bad',
          path: ['stringValue'],
        }),
      ])
    );
  });

  test('preserves nested and repeated message CEL paths including every index', async () => {
    const result = await createProtoFormSchema(CelRuleMatrixSchema)['~standard'].validate({
      ...validForm,
      child: { name: 'bad' },
      children: [{ name: 'bad-one' }, { name: 'bad-two' }],
    });

    expect(paths(result.issues)).toStrictEqual(
      expect.arrayContaining([['child'], ['children', '0'], ['children', '1']])
    );
  });

  test('returns every message and field CEL violation without dropping any', async () => {
    const result = await createProtoFormSchema(CelRuleMatrixSchema)['~standard'].validate({
      ...validForm,
      booleanValue: 'bad',
      messageValue: 'bad',
      secondMessageValue: 'bad',
      stringValue: 'bad',
    });
    const messages = (result.issues ?? []).map((issue) => issue.message);

    expect(messages).toStrictEqual(
      expect.arrayContaining([
        'boolean field rule failed',
        'received bad',
        'first message rule failed',
        'second message rule failed',
      ])
    );
    expect(result.issues).toHaveLength(4);
  });

  test('returns a safe root issue for a CEL compile error', async () => {
    const result = await createProtoFormSchema(InvalidCelCompileSchema)['~standard'].validate({ value: 1 });

    expect(paths(result.issues)).toStrictEqual([[]]);
    expect(result.issues?.[0]?.message).toBeTruthy();
  });

  test.each([
    ['wrong result type', InvalidCelTypeSchema, 1],
    ['unknown field', InvalidCelUnknownSchema, 1],
    ['evaluation error', InvalidCelRuntimeSchema, 0],
  ] as const)('fails closed with a safe root issue for %s', async (_name, schema, value) => {
    const result = await createProtoFormSchema(schema)['~standard'].validate({
      value,
    });

    expect(result.issues).toStrictEqual([{ message: 'Validation could not be completed.', path: [] }]);
    expect(result).not.toHaveProperty('value');
  });
});
