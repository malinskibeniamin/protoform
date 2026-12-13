import type { DescMessage, MessageValidType } from '@bufbuild/protobuf';
import type { FormValues, StandardSchemaV1 } from '../core/index.js';
import type { ProtoFormOptions } from './hook-runtime.js';
import { validateFormValuesAgainstProtoSchema } from './hook-runtime.js';
import { createDescriptorAwareStandardSchema } from './validation-schema.js';

function isFormValueObject(value: unknown): value is FormValues {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createProtoFormSchema<Input extends object = FormValues, Desc extends DescMessage = DescMessage>(
  desc: Desc,
  options: ProtoFormOptions = {}
) {
  const messageSchema = createDescriptorAwareStandardSchema(desc, options);

  const standardSchema: StandardSchemaV1<Input, MessageValidType<Desc>> = {
    '~standard': {
      validate: (value) => {
        if (!isFormValueObject(value)) {
          return {
            issues: [{ message: 'Expected form values to be an object.', path: [] }],
          };
        }
        return validateFormValuesAgainstProtoSchema(desc, value, messageSchema, options);
      },
      vendor: 'protoform',
      version: 1,
    },
  };
  return standardSchema;
}
