import type { DescMessage, MessageShape, MessageValidType } from '@bufbuild/protobuf';
import type { FieldError, FieldErrors, Resolver, ResolverOptions } from 'react-hook-form-v8';
import { get, set } from 'react-hook-form-v8';
import type { FormValues } from '@/registry/base-nova/protoform/lib/core/index.js';
import type { ProtoFormOptions } from '@/registry/base-nova/protoform/lib/protobuf-provider/hook-runtime.js';
import {
  PROTO_FORM_ROOT_ERROR_KEY,
  validateFormValuesAgainstProtoSchema,
} from '@/registry/base-nova/protoform/lib/protobuf-provider/hook-runtime.js';
import {
  humanizeValidationError,
  isGenericValidationMessage,
} from '@/registry/base-nova/protoform/lib/protobuf-provider/humanize-validation-error.js';
import { createDescriptorAwareStandardSchema } from '@/registry/base-nova/protoform/lib/protobuf-provider/validation-schema.js';

type ProtoResolver<Desc extends DescMessage> = (
  values: FormValues,
  context: unknown,
  options: ResolverOptions<FormValues>,
  currentSource?: MessageShape<Desc>
) => ReturnType<Resolver<FormValues, unknown, MessageValidType<Desc>>>;

function validateFieldNatively(
  ref: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  path: string,
  errors: Record<string, FieldError>
) {
  if (!('reportValidity' in ref)) {
    return;
  }
  const error: unknown = get(errors, path);
  const message =
    error !== null && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
      ? error.message
      : '';
  ref.setCustomValidity(message);
  ref.reportValidity();
}

function validateFieldsNatively(errors: Record<string, FieldError>, options: ResolverOptions<FormValues>) {
  for (const [path, field] of Object.entries(options.fields)) {
    if (
      field?.ref instanceof HTMLInputElement ||
      field?.ref instanceof HTMLTextAreaElement ||
      field?.ref instanceof HTMLSelectElement
    ) {
      validateFieldNatively(field.ref, path, errors);
      continue;
    }
    const fieldRefs = field?.refs ?? [];
    for (const ref of fieldRefs) {
      validateFieldNatively(ref, path, errors);
    }
  }
}

function isFieldArrayRoot(names: string[], path: string) {
  const escapedPath = path.replaceAll(/[[\]]/gu, '').replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
  return names.some((name) => new RegExp(`^${escapedPath}\\.\\d+`, 'u').exec(name.replaceAll(/[[\]]/gu, '')));
}

function toNestErrors(flatErrors: Record<string, FieldError>, options: ResolverOptions<FormValues>) {
  if (options.shouldUseNativeValidation === true) {
    validateFieldsNatively(flatErrors, options);
  }
  const nestedErrors: FieldErrors<FormValues> = {};
  for (const path of Object.keys(flatErrors)) {
    const field: unknown = get(options.fields, path);
    const ref: unknown = field !== null && typeof field === 'object' ? Reflect.get(field, 'ref') : undefined;
    const refs: unknown = field !== null && typeof field === 'object' ? Reflect.get(field, 'refs') : undefined;
    const error = Object.assign(flatErrors[path] ?? {}, {
      ref: firstRef(refs) ?? ref,
    });
    if (isFieldArrayRoot(options.names ?? Object.keys(flatErrors), path)) {
      const current: unknown = get(nestedErrors, path);
      const fieldArrayError = { ...(typeof current === 'object' && current !== null ? current : {}) };
      set(fieldArrayError, 'root', error);
      set(nestedErrors, path, fieldArrayError);
    } else {
      set(nestedErrors, path, error);
    }
  }
  return nestedErrors;
}

export function createProtoResolver<Desc extends DescMessage>(
  desc: Desc,
  options: ProtoFormOptions = {},
  source?: MessageShape<Desc>
) {
  const standardSchema = createDescriptorAwareStandardSchema(desc, options);

  const resolver: ProtoResolver<Desc> = async (values, _context, resolverOptions, currentSource = source) => {
    const validationResult = await validateFormValuesAgainstProtoSchema(
      desc,
      values,
      standardSchema,
      options,
      currentSource
    );

    if (!validationResult.issues) {
      if (resolverOptions.shouldUseNativeValidation) {
        validateFieldsNatively({}, resolverOptions);
      }
      return {
        errors: {},
        values: validationResult.value,
      };
    }

    const rawErrors: Record<string, { message: string; isGeneric: boolean }> = {};
    for (const issue of validationResult.issues) {
      if (issue.path.length === 0) {
        continue;
      }
      const path = issue.path.join('.');
      const generic = isGenericValidationMessage(issue.message);
      const existing = rawErrors[path];
      if (!existing) {
        rawErrors[path] = { isGeneric: generic, message: issue.message };
      } else if (existing.isGeneric && !generic) {
        rawErrors[path] = { isGeneric: false, message: issue.message };
      }
    }

    const flatErrors: Record<string, { message: string; type: string }> = {};
    for (const [path, entry] of Object.entries(rawErrors)) {
      flatErrors[path] = {
        message: humanizeValidationError(entry.message, options.formatMessage),
        type: 'validation',
      };
    }

    const nestedErrors = toNestErrors(flatErrors, resolverOptions);
    const rootMessages: string[] = [];
    for (const issue of validationResult.issues) {
      if (issue.path.length === 0) {
        rootMessages.push(humanizeValidationError(issue.message, options.formatMessage));
      }
    }

    const [rootMessage] = rootMessages;
    if (rootMessage !== undefined && rootMessage !== '') {
      const errors = Object.assign(nestedErrors, {
        root: {
          message: rootMessages.join('\n'),
          type: 'validation',
        },
        [PROTO_FORM_ROOT_ERROR_KEY]: {
          message: rootMessage,
          type: 'validation',
        },
      });
      return {
        errors,
        values: {},
      };
    }

    return {
      errors: nestedErrors,
      values: {},
    };
  };
  return resolver;
}

function firstRef(refs: unknown) {
  const ref: unknown = Array.isArray(refs) ? refs[0] : undefined;
  return ref;
}
