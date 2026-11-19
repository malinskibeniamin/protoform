import type { DescMessage, MessageShape, MessageValidType } from '@bufbuild/protobuf';
import { createRegistry, isMessage } from '@bufbuild/protobuf';
import { usedTypes } from '@bufbuild/protobuf/reflect';
import type { ValidatorOptions, Violation } from '@bufbuild/protovalidate';
import { createValidator, RuntimeError } from '@bufbuild/protovalidate';
import type { StandardSchemaV1 } from '../core/index.js';
import type { ProtoformMessageFormatter } from '../core/messages.js';
import { formatProtoformMessage } from '../core/messages.js';
import { humanizeValidationError } from './humanize-validation-error.js';

function violationPathKeys(segment: Violation['field'][number]) {
  switch (segment.kind) {
    case 'field':
      return segment.oneof ? [segment.oneof.localName, 'value'] : [segment.localName];
    case 'oneof':
      return [segment.localName];
    case 'list_sub':
      return [segment.index];
    case 'map_sub':
      return [typeof segment.key === 'string' || typeof segment.key === 'number' ? segment.key : String(segment.key)];
    case 'extension':
      return [`[${segment.typeName}]`];
    default:
      throw new TypeError(`Unsupported violation path segment: ${String(segment satisfies never)}`);
  }
}

function violationToIssue(violation: Violation, formatter?: ProtoformMessageFormatter) {
  const path = violation.field.flatMap(violationPathKeys);
  const message = humanizeValidationError(violation.message, formatter);
  const result: StandardSchemaV1.Issue = path.length > 0 ? { message, path } : { message };
  return result;
}

export function createDescriptorAwareStandardSchema<Desc extends DescMessage>(
  desc: Desc,
  options?: ValidatorOptions & { formatMessage?: ProtoformMessageFormatter | undefined }
) {
  const { formatMessage, ...validatorOptions } = options ?? {};
  const registry = createRegistry(
    desc,
    ...usedTypes(desc),
    ...(validatorOptions.registry ? [validatorOptions.registry] : [])
  );
  const validator = createValidator({ ...validatorOptions, registry });

  const standardSchema: StandardSchemaV1<MessageShape<Desc>, MessageValidType<Desc>> = {
    '~standard': {
      validate: (value) => {
        if (typeof value !== 'object' || value === null) {
          return { issues: [{ message: 'Expected an object' }] };
        }
        if (!isMessage(value, desc)) {
          return { issues: [{ message: 'Expected a protobuf message' }] };
        }

        const result = validator.validate(desc, value);
        switch (result.kind) {
          case 'valid':
            return { value: result.message };
          case 'invalid':
            return { issues: result.violations.map((violation) => violationToIssue(violation, formatMessage)) };
          case 'error':
            if (result.error instanceof RuntimeError) {
              return {
                issues: [
                  {
                    message: formatProtoformMessage(
                      formatMessage,
                      'auto_form.validation_failed',
                      {},
                      'Validation could not be completed.'
                    ),
                  },
                ],
              };
            }
            return { issues: [{ message: result.error.message }] };
          default:
            return result satisfies never;
        }
      },
      vendor: 'protoform',
      version: 1,
    },
  };
  return standardSchema;
}
