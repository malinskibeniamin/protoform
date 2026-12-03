import type { DescMessage } from '@bufbuild/protobuf';
import { create, createFileRegistry } from '@bufbuild/protobuf';
import {
  FieldDescriptorProto_Label,
  FieldDescriptorProto_Type,
  FileDescriptorProtoSchema,
} from '@bufbuild/protobuf/wkt';

import { formValuesToProtoInit } from './provider.js';

declare const { describe, expect, test }: typeof import('bun:test');

function createConversionFixture(): DescMessage {
  const file = create(FileDescriptorProtoSchema, {
    enumType: [
      {
        name: 'State',
        value: [
          { name: 'STATE_UNSPECIFIED', number: 0 },
          { name: 'STATE_READY', number: 1 },
        ],
      },
    ],
    messageType: [
      {
        field: [
          {
            jsonName: 'labels',
            label: FieldDescriptorProto_Label.REPEATED,
            name: 'labels',
            number: 1,
            type: FieldDescriptorProto_Type.STRING,
          },
        ],
        name: 'Nested',
      },
      {
        field: [
          {
            jsonName: 'labels',
            label: FieldDescriptorProto_Label.REPEATED,
            name: 'labels',
            number: 1,
            type: FieldDescriptorProto_Type.STRING,
          },
          {
            jsonName: 'numbers',
            label: FieldDescriptorProto_Label.REPEATED,
            name: 'numbers',
            number: 2,
            type: FieldDescriptorProto_Type.INT32,
          },
          {
            jsonName: 'payloads',
            label: FieldDescriptorProto_Label.REPEATED,
            name: 'payloads',
            number: 3,
            type: FieldDescriptorProto_Type.BYTES,
          },
          {
            jsonName: 'states',
            label: FieldDescriptorProto_Label.REPEATED,
            name: 'states',
            number: 4,
            type: FieldDescriptorProto_Type.ENUM,
            typeName: '.test.State',
          },
          {
            jsonName: 'children',
            label: FieldDescriptorProto_Label.REPEATED,
            name: 'children',
            number: 5,
            type: FieldDescriptorProto_Type.MESSAGE,
            typeName: '.test.Nested',
          },
          {
            jsonName: 'nested',
            label: FieldDescriptorProto_Label.OPTIONAL,
            name: 'nested',
            number: 6,
            type: FieldDescriptorProto_Type.MESSAGE,
            typeName: '.test.Nested',
          },
          {
            jsonName: 'nestedChoice',
            label: FieldDescriptorProto_Label.OPTIONAL,
            name: 'nested_choice',
            number: 7,
            oneofIndex: 0,
            type: FieldDescriptorProto_Type.MESSAGE,
            typeName: '.test.Nested',
          },
        ],
        name: 'Root',
        oneofDecl: [{ name: 'choice' }],
      },
    ],
    name: 'conversion_fixture.proto',
    package: 'test',
    syntax: 'proto3',
  });
  const descriptor = createFileRegistry(file, () => undefined).getMessage('test.Root');
  if (!descriptor) {
    throw new Error('Expected the conversion fixture descriptor.');
  }
  return descriptor;
}

const ConversionFixtureSchema = createConversionFixture();

describe('empty repeated string conversion', () => {
  test('discards empty and whitespace-only strings by default without changing other list types', () => {
    const converted = formValuesToProtoInit(ConversionFixtureSchema, {
      children: [{ labels: [''] }, { labels: ['child'] }],
      labels: ['foo', '', '   ', 'bar'],
      numbers: [0, 2],
      payloads: ['', 'AQ=='],
      states: [0, 1],
    });

    expect(converted['labels']).toStrictEqual(['foo', 'bar']);
    expect(converted['numbers']).toStrictEqual([0, 2]);
    expect(converted['payloads']).toStrictEqual([new Uint8Array(), new Uint8Array([1])]);
    expect(converted['states']).toStrictEqual([0, 1]);
    expect(converted['children']).toStrictEqual([{ labels: [] }, { labels: ['child'] }]);
  });

  test('preserves empty strings for configured root, nested, and oneof-message fields', () => {
    const converted = formValuesToProtoInit(
      ConversionFixtureSchema,
      {
        choice: {
          case: 'nestedChoice',
          value: { labels: ['oneof', '', '   '] },
        },
        labels: ['root', '', '   '],
        nested: { labels: ['nested', '', '   '] },
      },
      {
        emptyRepeatedStringPolicies: {
          'choice.nestedChoice.labels': 'preserve',
          labels: 'preserve',
          'nested.labels': 'preserve',
        },
      }
    );

    expect(converted['labels']).toStrictEqual(['root', '', '   ']);
    expect(converted['nested']).toStrictEqual({ labels: ['nested', '', '   '] });
    expect(converted['choice']).toStrictEqual({
      case: 'nestedChoice',
      value: { labels: ['oneof', '', '   '] },
    });
  });
});
