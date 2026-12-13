import { FieldBehavior } from '@buf/googleapis_googleapis.bufbuild_es/google/api/field_behavior_pb.js';
import type { DescField, DescMessage, DescOneof, MessageShape, MessageValidType } from '@bufbuild/protobuf';
import { create, getExtension, ScalarType } from '@bufbuild/protobuf';
import { FieldOptionsSchema, isWrapperDesc, MessageOptionsSchema, OneofOptionsSchema } from '@bufbuild/protobuf/wkt';
import type {
  FieldRenderHints,
  ParsedField,
  ParsedSchema,
  ProviderCustomData,
  SchemaProvider,
  SchemaValidation,
  StandardSchemaV1,
} from '../core/index.js';
import type { ProtoResourceMetadata, ProtoResourceReference } from './aip.js';
import { getProtoFieldBehaviors, getProtoResourceMetadata, getProtoResourceReference } from './aip.js';
import type { ProtoAnnotations } from './annotations.js';
import { getRegisteredProtoAnnotations } from './annotations.js';
import type { EnumField, ListField, MapField, MessageField } from './descriptor-utils.js';
import {
  ANY_TYPE,
  cloneField,
  DURATION_TYPE,
  FIELD_MASK_TYPE,
  is64BitScalar,
  LIST_VALUE_TYPE,
  STRUCT_TYPE,
  TIMESTAMP_TYPE,
  tracksPresence,
  VALUE_TYPE,
} from './descriptor-utils.js';
import type { FieldRules, MessageRules, OneofRules, StringRules } from './gen/buf/validate/validate_pb.js';
import {
  field as fieldExtension,
  message as messageExtension,
  oneof as oneofExtension,
} from './gen/buf/validate/validate_pb.js';
import type {
  NormalizedProtoIssue as RuntimeNormalizedProtoIssue,
  NormalizedProtoValidationResult as RuntimeNormalizedProtoValidationResult,
  ProtoAnyFormValue as RuntimeProtoAnyFormValue,
  ProtoConversionOptions as RuntimeProtoConversionOptions,
  ProtoFormOptions as RuntimeProtoFormOptions,
  ProtoMapFormEntry as RuntimeProtoMapFormEntry,
  ProtoValidationContext as RuntimeProtoValidationContext,
} from './hook-runtime.js';
import {
  PROTO_FORM_ROOT_ERROR_KEY as RUNTIME_PROTO_FORM_ROOT_ERROR_KEY,
  formValuesToProto as runtimeFormValuesToProto,
  formValuesToProtoInit as runtimeFormValuesToProtoInit,
  preserveProtoMessageSource as runtimePreserveProtoMessageSource,
  protoFormValuesToPayload as runtimeProtoFormValuesToPayload,
  protoPayloadToFormValues as runtimeProtoPayloadToFormValues,
  protoToFormValues as runtimeProtoToFormValues,
  validateFormValuesAgainstProtoSchema as runtimeValidateFormValuesAgainstProtoSchema,
} from './hook-runtime.js';
import type { ProtoFieldUiConfig, ProtoMessageUiConfig } from './ui-options.js';
import { getProtoFieldUi, getProtoMessageUi, getProtoOneofUi } from './ui-options.js';
import { createDescriptorAwareStandardSchema } from './validation-schema.js';

export const PROTO_FORM_ROOT_ERROR_KEY = RUNTIME_PROTO_FORM_ROOT_ERROR_KEY;
export const formValuesToProto = runtimeFormValuesToProto;
export const formValuesToProtoInit = runtimeFormValuesToProtoInit;
export const preserveProtoMessageSource = runtimePreserveProtoMessageSource;
export const protoFormValuesToPayload = runtimeProtoFormValuesToPayload;
export const protoPayloadToFormValues = runtimeProtoPayloadToFormValues;
export const protoToFormValues = runtimeProtoToFormValues;
export const validateFormValuesAgainstProtoSchema = runtimeValidateFormValuesAgainstProtoSchema;

export interface NormalizedProtoIssue extends RuntimeNormalizedProtoIssue {}
export type NormalizedProtoValidationResult<Output> = RuntimeNormalizedProtoValidationResult<Output>;
export interface ProtoAnyFormValue extends RuntimeProtoAnyFormValue {}
export interface ProtoConversionOptions extends RuntimeProtoConversionOptions {}
export interface ProtoFormOptions extends RuntimeProtoFormOptions {}
export interface ProtoMapFormEntry extends RuntimeProtoMapFormEntry {}
export interface ProtoValidationContext extends RuntimeProtoValidationContext {}

export type ProtoFieldType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'select'
  | 'object'
  | 'array'
  | 'oneof'
  | 'map'
  | 'bytes'
  | 'int64'
  | 'timestamp'
  | 'duration'
  | 'fieldMask'
  | 'json';

export type ProtoFieldRenderType =
  | ProtoFieldType
  | 'textarea'
  | 'password'
  | 'email'
  | 'url'
  | 'currency'
  | 'checkbox'
  | 'switch'
  | 'toggle'
  | 'radio'
  | 'combobox'
  | 'multiselect'
  | 'choicebox'
  | 'toggleGroup'
  | 'keyValue'
  | 'dataProviderSelect'
  | 'dropzone-json';

type ProtoJsonKind = 'struct' | 'value' | 'listValue' | 'any';

type ParsedProtoField = ParsedField<ProtoFieldRenderType>;
type ParsedProtoSchema = ParsedSchema<ProtoFieldRenderType>;

export interface ProtoFieldCustomData extends ProviderCustomData {
  allowedPaths?: string[] | undefined;
  deprecated?: boolean | undefined;
  desc?: DescField | undefined;
  fieldBehaviors?: readonly FieldBehavior[] | undefined;
  fieldRules?: FieldRules | undefined;
  hidden?: boolean | undefined;
  identifier?: boolean | undefined;
  immutable?: boolean | undefined;
  inputOnly?: boolean | undefined;
  inputType?: string | undefined;
  jsonKind?: ProtoJsonKind | undefined;
  keyField?: ParsedProtoField | undefined;
  maxItems?: number | undefined;
  maxPairs?: number | undefined;
  messageRules?: MessageRules | undefined;
  minItems?: number | undefined;
  minPairs?: number | undefined;
  oneof?: DescOneof | undefined;
  oneofRules?: OneofRules | undefined;
  recursive?: boolean | undefined;
  resource?: ProtoResourceMetadata | undefined;
  resourceReference?: ProtoResourceReference | undefined;
  ruleExample?: string | undefined;
  source: 'proto';
  supportsUnset?: boolean | undefined;
  ui?: ProtoFieldUiConfig | undefined;
  valueField?: ParsedProtoField | undefined;
}

type ProtoFieldConfig = ParsedProtoField['fieldConfig'] & {
  customData?: ProtoFieldCustomData;
};

interface ProtoParserContext {
  ancestors: ReadonlySet<string>;
  annotations?: ProtoAnnotations | undefined;
  messageUi?: ProtoMessageUiConfig | undefined;
  operation?: 'create' | 'update' | undefined;
}

export function isProtoMessageDescriptor(value: unknown): value is DescMessage {
  return (
    value !== null &&
    typeof value === 'object' &&
    'kind' in value &&
    (value as { kind?: unknown }).kind === 'message' &&
    'typeName' in value &&
    typeof (value as { typeName?: unknown }).typeName === 'string' &&
    'members' in value &&
    Array.isArray((value as { members?: unknown }).members)
  );
}

export function getProtoFieldCustomData<FieldType extends string>(field: ParsedField<FieldType>) {
  const customData: ProtoFieldCustomData | undefined = (field.fieldConfig as ProtoFieldConfig | undefined)?.customData;
  return customData;
}

function getFieldRules(field: DescField) {
  return getExtension(field.proto.options ?? create(FieldOptionsSchema), fieldExtension);
}

function getMessageRules(desc: DescMessage) {
  return getExtension(desc.proto.options ?? create(MessageOptionsSchema), messageExtension);
}

function getOneofRules(oneof: DescOneof) {
  return getExtension(oneof.proto.options ?? create(OneofOptionsSchema), oneofExtension);
}

const UNSPECIFIED_PATTERN = /(?:unspecified|unknown)$/iu;
const CAMEL_BOUNDARY_PATTERN = /(?<lowerOrDigit>[a-z0-9])(?<uppercase>[A-Z])/gu;
const WORD_SEPARATOR_PATTERN = /[_.-]+/gu;
const WHITESPACE_PATTERN = /\s+/gu;

function isUnspecifiedEnumValue(enumValue: { number: number; localName: string; name?: string }) {
  if (enumValue.number !== 0) {
    return false;
  }
  return (
    UNSPECIFIED_PATTERN.test(enumValue.localName) ||
    (typeof enumValue.name === 'string' && UNSPECIFIED_PATTERN.test(enumValue.name))
  );
}

function humanize(input: string) {
  return input
    .replaceAll(CAMEL_BOUNDARY_PATTERN, '$<lowerOrDigit> $<uppercase>')
    .replaceAll(WORD_SEPARATOR_PATTERN, ' ')
    .replaceAll(WHITESPACE_PATTERN, ' ')
    .trim()
    .split(' ')
    .map((word) => {
      const lower = word.toLowerCase();
      if (word === word.toUpperCase() && word.length > 1) {
        return word.charAt(0) + lower.slice(1);
      }
      return word.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

const NORMALIZE_SEPARATOR_PATTERN = /[\s_-]+/gu;

function formatEnumLabel(enumLocalName: string, enumTypeName: string) {
  const typePrefixNormalized = enumTypeName.toLowerCase().replaceAll(NORMALIZE_SEPARATOR_PATTERN, '');
  const valueNormalized = enumLocalName.toLowerCase().replaceAll(NORMALIZE_SEPARATOR_PATTERN, '');
  if (valueNormalized.startsWith(typePrefixNormalized) && valueNormalized.length > typePrefixNormalized.length) {
    const stripped = enumLocalName.slice(typePrefixNormalized.length);
    if (stripped.length > 0) {
      return humanize(stripped);
    }
  }
  return humanize(enumLocalName);
}

function buildEnumOptions(
  values: readonly {
    number: number;
    localName: string;
    name?: string;
  }[],
  enumTypeName: string
) {
  const seenNumbers = new Set<number>();

  const options: [string, string][] = [];
  for (const value of values) {
    if (isUnspecifiedEnumValue(value) || seenNumbers.has(value.number)) {
      continue;
    }
    seenNumbers.add(value.number);
    options.push([String(value.number), formatEnumLabel(value.localName, enumTypeName)]);
  }
  return options;
}

function bigIntToNumber(value: bigint | undefined) {
  if (value === undefined) {
    return;
  }
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : undefined;
}

function getStringInputType(rules: StringRules | undefined) {
  switch (rules?.wellKnown.case) {
    case 'email':
      return 'email';
    case 'uri':
      return 'url';
    case 'uuid':
      return 'text';
    default:
      return;
  }
}

function withFieldUi(customData: ProtoFieldCustomData, field: DescField) {
  const result: ProtoFieldCustomData = {
    ...customData,
    ui: getProtoFieldUi(field),
  };
  return result;
}

function withOneofUi(customData: ProtoFieldCustomData, oneof: DescOneof) {
  const result: ProtoFieldCustomData = {
    ...customData,
    ui: getProtoOneofUi(oneof),
  };
  return result;
}

type ProtoInputProps = Record<string, string | number | boolean | undefined>;

function hintsFromCustomData(data: ProtoFieldCustomData | undefined) {
  if (!data) {
    return;
  }
  const { ui } = data;
  const hints: FieldRenderHints = {};
  const assign = <Key extends keyof FieldRenderHints>(key: Key, value: FieldRenderHints[Key] | undefined) => {
    if (value !== undefined) {
      hints[key] = value;
    }
  };

  assign('control', ui?.control);
  assign('inputType', data.inputType);
  assign('placeholder', ui?.placeholder);
  assign('example', ui?.example ?? data.ruleExample);
  assign('help', ui?.help);
  assign('description', ui?.description);
  assign('summaryLabel', ui?.summaryLabel);
  assign('sensitive', ui?.sensitive);
  assign('step', ui?.step);
  assign('docsUrl', ui?.docsUrl);
  assign('visibleWhen', ui?.visibleWhen);
  assign('disabledWhen', ui?.disabledWhen);
  assign('supportsUnset', data.supportsUnset);
  assign('jsonKind', data.jsonKind);
  assign('minItems', data.minItems);
  assign('maxItems', data.maxItems);
  assign('minPairs', data.minPairs);
  assign('maxPairs', data.maxPairs);
  assign('allowedPaths', data.allowedPaths);
  assign('dataProvider', ui?.dataProvider);
  assign('deprecated', data.deprecated);
  assign('dropzone', ui?.dropzone);

  return Object.keys(hints).length > 0 ? hints : undefined;
}

function attachRenderHints(field: ParsedProtoField) {
  const hints = hintsFromCustomData((field.fieldConfig as ProtoFieldConfig | undefined)?.customData);
  if (hints) {
    field.hints = hints;
  }
  return field;
}

function buildFieldConfig(customData: ProtoFieldCustomData, inputProps: ProtoInputProps = {}, description?: string) {
  const fieldType = customData.ui?.control as ProtoFieldRenderType | undefined;

  const parsedField: ProtoFieldConfig = {
    customData,
    description,
    fieldType,
    inputProps: {
      ...(customData.ui?.placeholder !== undefined && customData.ui.placeholder !== ''
        ? { placeholder: customData.ui.placeholder }
        : {}),
      ...inputProps,
    },
  };
  return parsedField;
}

function getMessageDescription(desc: DescMessage, context: ProtoParserContext) {
  return context.annotations?.messages?.[desc.typeName];
}

function getFieldDescription(field: DescField, context: ProtoParserContext) {
  return context.annotations?.fields?.[`${field.parent.typeName}.${field.localName}`];
}

function getOneofDescription(oneof: DescOneof, context: ProtoParserContext) {
  return context.annotations?.oneofs?.[`${oneof.parent.typeName}.${oneof.localName}`];
}

function extractNumericBounds(rules: FieldRules | undefined) {
  const typeCase = rules?.type.case;
  if (!typeCase) {
    const result: {
      min?: number | undefined;
      max?: number | undefined;
      step?: string | undefined;
    } = {};
    return result;
  }

  const numericRules = rules.type.value as {
    lessThan?: { case?: string; value?: number | bigint };
    greaterThan?: { case?: string; value?: number | bigint };
  };

  const step = ['float', 'double'].includes(typeCase) ? 'any' : '1';
  let min: number | undefined;
  let max: number | undefined;

  if (numericRules.greaterThan?.case === 'gte') {
    min = Number(numericRules.greaterThan.value);
  } else if (numericRules.greaterThan?.case === 'gt') {
    const greaterThan = Number(numericRules.greaterThan.value);
    min = Number.isFinite(greaterThan) ? greaterThan + (step === '1' ? 1 : 0) : undefined;
  }

  if (numericRules.lessThan?.case === 'lte') {
    max = Number(numericRules.lessThan.value);
  } else if (numericRules.lessThan?.case === 'lt') {
    const lessThan = Number(numericRules.lessThan.value);
    max = Number.isFinite(lessThan) ? lessThan - (step === '1' ? 1 : 0) : undefined;
  }

  if (min !== undefined && max !== undefined && min > max) {
    const result: {
      min?: number | undefined;
      max?: number | undefined;
      step?: string | undefined;
    } = { step };
    return result;
  }

  const result: {
    min?: number | undefined;
    max?: number | undefined;
    step?: string | undefined;
  } = { max, min, step };
  return result;
}

function buildStringField(field: DescField, rules: FieldRules, context: ProtoParserContext) {
  const stringRules = rules.type.case === 'string' ? rules.type.value : undefined;
  const inputType = getStringInputType(stringRules);

  const parsedField: ParsedProtoField = {
    fieldConfig: buildFieldConfig(
      withFieldUi(
        {
          desc: field,
          fieldRules: rules,
          inputType,
          ruleExample: stringRules?.example[0],
          source: 'proto',
          supportsUnset: tracksPresence(field),
        },
        field
      ),
      {
        maxLength: bigIntToNumber(stringRules?.maxLen),
        minLength: bigIntToNumber(stringRules?.minLen),
        pattern: stringRules?.pattern || undefined,
        type: inputType,
      },
      getFieldDescription(field, context)
    ),
    key: field.localName,
    required: rules.required,
    type: 'string',
  };
  return parsedField;
}

function buildNumberField(field: DescField, rules: FieldRules, context: ProtoParserContext) {
  const { min, max, step } = extractNumericBounds(rules);
  const isInt64 = is64BitScalar(field.scalar);

  const parsedField: ParsedProtoField = {
    fieldConfig: buildFieldConfig(
      withFieldUi(
        {
          desc: field,
          fieldRules: rules,
          source: 'proto',
          supportsUnset: tracksPresence(field),
        },
        field
      ),
      {
        ...(max === undefined ? {} : { max }),
        ...(min === undefined ? {} : { min }),
        step,
      },
      getFieldDescription(field, context)
    ),
    key: field.localName,
    required: rules.required,
    type: isInt64 ? 'int64' : 'number',
  };
  return parsedField;
}

function buildBooleanField(field: DescField, rules: FieldRules, context: ProtoParserContext) {
  const parsedField: ParsedProtoField = {
    fieldConfig: buildFieldConfig(
      withFieldUi(
        {
          desc: field,
          fieldRules: rules,
          source: 'proto',
          supportsUnset: tracksPresence(field),
        },
        field
      ),
      {},
      getFieldDescription(field, context)
    ),
    key: field.localName,
    required: rules.required,
    type: 'boolean',
  };
  return parsedField;
}

function buildBytesField(field: DescField, rules: FieldRules, context: ProtoParserContext) {
  const parsedField: ParsedProtoField = {
    fieldConfig: buildFieldConfig(
      withFieldUi(
        {
          desc: field,
          fieldRules: rules,
          source: 'proto',
          supportsUnset: tracksPresence(field),
        },
        field
      ),
      {},
      getFieldDescription(field, context)
    ),
    key: field.localName,
    required: rules.required,
    type: 'bytes',
  };
  return parsedField;
}

function buildEnumField(field: EnumField, rules: FieldRules, context: ProtoParserContext) {
  const parsedField: ParsedProtoField = {
    fieldConfig: buildFieldConfig(
      withFieldUi(
        {
          desc: field,
          fieldRules: rules,
          source: 'proto',
          supportsUnset: tracksPresence(field),
        },
        field
      ),
      {},
      getFieldDescription(field, context)
    ),
    key: field.localName,
    options: buildEnumOptions(field.enum.values, field.enum.name),
    required: rules.required,
    type: 'select',
  };
  return parsedField;
}

function buildJsonField(field: DescField, rules: FieldRules, jsonKind: ProtoJsonKind, context: ProtoParserContext) {
  const parsedField: ParsedProtoField = {
    fieldConfig: buildFieldConfig(
      withFieldUi(
        {
          desc: field,
          fieldRules: rules,
          jsonKind,
          source: 'proto',
          supportsUnset: tracksPresence(field),
        },
        field
      ),
      {},
      getFieldDescription(field, context)
    ),
    key: field.localName,
    required: rules.required,
    type: 'json',
  };
  return parsedField;
}

function buildRecursiveField(
  field: DescField,
  rules: FieldRules | undefined,
  context: ProtoParserContext,
  key = field.localName
) {
  const parsedField: ParsedProtoField = {
    fieldConfig: buildFieldConfig(
      {
        desc: field,
        fieldRules: rules,
        recursive: true,
        source: 'proto',
        supportsUnset: tracksPresence(field),
      },
      {},
      getFieldDescription(field, context)
    ),
    key,
    required: Boolean(rules?.required),
    type: 'json',
  };
  return parsedField;
}

function buildMessageField(field: MessageField, rules: FieldRules, context: ProtoParserContext) {
  if (isWrapperDesc(field.message)) {
    const wrappedScalar = field.message.fields[0]?.scalar;
    if (wrappedScalar === ScalarType.BOOL) {
      return buildBooleanField(field, rules, context);
    }
    if (wrappedScalar === ScalarType.BYTES) {
      return buildBytesField(field, rules, context);
    }
    if (wrappedScalar === ScalarType.STRING) {
      return buildStringField(field, rules, context);
    }
    return buildNumberField(field, rules, context);
  }

  const description = getFieldDescription(field, context);

  if (context.ancestors.has(field.message.typeName)) {
    return buildRecursiveField(field, rules, context);
  }

  switch (field.message.typeName) {
    case TIMESTAMP_TYPE: {
      const parsedField: ParsedProtoField = {
        fieldConfig: buildFieldConfig(
          withFieldUi(
            {
              desc: field,
              fieldRules: rules,
              source: 'proto',
              supportsUnset: tracksPresence(field),
            },
            field
          ),
          {},
          description
        ),
        key: field.localName,
        required: rules.required,
        type: 'timestamp',
      };
      return parsedField;
    }
    case DURATION_TYPE: {
      const parsedField: ParsedProtoField = {
        fieldConfig: buildFieldConfig(
          withFieldUi(
            {
              desc: field,
              fieldRules: rules,
              source: 'proto',
              supportsUnset: tracksPresence(field),
            },
            field
          ),
          {},
          description
        ),
        key: field.localName,
        required: rules.required,
        type: 'duration',
      };
      return parsedField;
    }
    case FIELD_MASK_TYPE: {
      const parsedField: ParsedProtoField = {
        fieldConfig: buildFieldConfig(
          withFieldUi(
            {
              allowedPaths: rules.type.case === 'fieldMask' ? rules.type.value.in : undefined,
              desc: field,
              fieldRules: rules,
              source: 'proto',
              supportsUnset: tracksPresence(field),
            },
            field
          ),
          {},
          description
        ),
        key: field.localName,
        required: rules.required,
        type: 'fieldMask',
      };
      return parsedField;
    }
    case STRUCT_TYPE:
      return buildJsonField(field, rules, 'struct', context);
    case VALUE_TYPE:
      return buildJsonField(field, rules, 'value', context);
    case LIST_VALUE_TYPE:
      return buildJsonField(field, rules, 'listValue', context);
    case ANY_TYPE:
      return buildJsonField(field, rules, 'any', context);
    default: {
      const parsedField: ParsedProtoField = {
        fieldConfig: buildFieldConfig(
          withFieldUi(
            {
              desc: field,
              fieldRules: rules,
              messageRules: getMessageRules(field.message),
              source: 'proto',
              supportsUnset: tracksPresence(field),
            },
            field
          ),
          {},
          description ?? getMessageDescription(field.message, context)
        ),
        key: field.localName,
        required: rules.required,
        schema: parseProtoSchemaInternal(field.message, context.annotations, context.ancestors, context.operation)
          .fields,
        type: 'object',
      };
      return parsedField;
    }
  }
}

function buildListItemField(field: ListField, context: ProtoParserContext, itemRules?: FieldRules) {
  const syntheticField = cloneField(field, {
    localName: 'value',
  });

  if (field.listKind === 'scalar') {
    if (field.scalar === ScalarType.STRING) {
      return buildStringField(syntheticField, itemRules ?? getFieldRules(field), context);
    }
    if (field.scalar === ScalarType.BOOL) {
      return buildBooleanField(syntheticField, itemRules ?? getFieldRules(field), context);
    }
    if (field.scalar === ScalarType.BYTES) {
      return buildBytesField(syntheticField, itemRules ?? getFieldRules(field), context);
    }
    return buildNumberField(syntheticField, itemRules ?? getFieldRules(field), context);
  }

  if (field.listKind === 'enum') {
    const parsedField: ParsedProtoField = {
      fieldConfig: buildFieldConfig({
        desc: field,
        fieldRules: itemRules,
        source: 'proto',
      }),
      key: 'value',
      options: buildEnumOptions(field.enum.values, field.enum.name),
      required: false,
      type: 'select',
    };
    return parsedField;
  }

  if (context.ancestors.has(field.message.typeName)) {
    return buildRecursiveField(field, itemRules, context, 'value');
  }

  const parsedField: ParsedProtoField = {
    fieldConfig: buildFieldConfig(
      {
        desc: field,
        fieldRules: itemRules,
        source: 'proto',
      },
      {},
      getMessageDescription(field.message, context)
    ),
    key: 'value',
    required: false,
    schema: parseProtoSchemaInternal(field.message, context.annotations, context.ancestors, context.operation).fields,
    type: 'object',
  };
  return parsedField;
}

function buildArrayField(field: ListField, rules: FieldRules, context: ProtoParserContext) {
  const repeatedRules = rules.type.case === 'repeated' ? rules.type.value : undefined;
  const parsedField: ParsedProtoField = {
    fieldConfig: buildFieldConfig(
      withFieldUi(
        {
          desc: field,
          fieldRules: rules,
          maxItems: bigIntToNumber(repeatedRules?.maxItems),
          minItems: bigIntToNumber(repeatedRules?.minItems),
          source: 'proto',
        },
        field
      ),
      {},
      getFieldDescription(field, context)
    ),
    key: field.localName,
    required: Boolean(rules.required || repeatedRules?.minItems),
    schema: [buildListItemField(field, context, repeatedRules?.items)],
    type: 'array',
  };
  return parsedField;
}

function buildMapKeyField(field: MapField, rules: FieldRules | undefined, context: ProtoParserContext) {
  const syntheticField = cloneField(field, {
    fieldKind: 'scalar',
    localName: 'key',
    oneof: undefined,
    scalar: field.mapKey,
  });

  if (field.mapKey === ScalarType.BOOL) {
    return buildBooleanField(syntheticField, rules ?? getFieldRules(field), context);
  }
  if (field.mapKey === ScalarType.STRING) {
    return buildStringField(syntheticField, rules ?? getFieldRules(field), context);
  }
  return buildNumberField(syntheticField, rules ?? getFieldRules(field), context);
}

function buildMapValueField(field: MapField, rules: FieldRules | undefined, context: ProtoParserContext) {
  const syntheticField = cloneField(field, {
    localName: 'value',
  });

  if (field.mapKind === 'scalar') {
    if (field.scalar === ScalarType.STRING) {
      return buildStringField(syntheticField, rules ?? getFieldRules(field), context);
    }
    if (field.scalar === ScalarType.BOOL) {
      return buildBooleanField(syntheticField, rules ?? getFieldRules(field), context);
    }
    if (field.scalar === ScalarType.BYTES) {
      return buildBytesField(syntheticField, rules ?? getFieldRules(field), context);
    }
    return buildNumberField(syntheticField, rules ?? getFieldRules(field), context);
  }

  if (field.mapKind === 'enum') {
    const parsedField: ParsedProtoField = {
      fieldConfig: buildFieldConfig({
        desc: field,
        fieldRules: rules,
        source: 'proto',
      }),
      key: 'value',
      options: buildEnumOptions(field.enum.values, field.enum.name),
      required: false,
      type: 'select',
    };
    return parsedField;
  }

  return buildMessageField(syntheticField as MessageField, rules ?? getFieldRules(field), context);
}

function buildMapField(field: MapField, rules: FieldRules, context: ProtoParserContext) {
  const mapRules = rules.type.case === 'map' ? rules.type.value : undefined;
  const keyField = buildMapKeyField(field, mapRules?.keys, context);
  const valueField = buildMapValueField(field, mapRules?.values, context);

  const parsedField: ParsedProtoField = {
    fieldConfig: buildFieldConfig(
      withFieldUi(
        {
          desc: field,
          fieldRules: rules,
          keyField,
          maxPairs: bigIntToNumber(mapRules?.maxPairs),
          minPairs: bigIntToNumber(mapRules?.minPairs),
          source: 'proto',
          valueField,
        },
        field
      ),
      {},
      getFieldDescription(field, context)
    ),
    key: field.localName,
    required: Boolean(rules.required || mapRules?.minPairs),
    schema: [keyField, valueField],
    type: 'map',
  };
  return parsedField;
}

function buildOneofField(oneof: DescOneof, context: ProtoParserContext) {
  const oneofRules = getOneofRules(oneof);
  return attachRenderHints({
    fieldConfig: buildFieldConfig(
      withOneofUi(
        {
          oneof,
          oneofRules,
          source: 'proto',
        },
        oneof
      ),
      {},
      getOneofDescription(oneof, context)
    ),
    key: oneof.localName,
    required: oneofRules.required,
    schema: oneof.fields.map((field) => buildProtoField(field, context)),
    type: 'oneof',
  });
}

function buildProtoField(field: DescField, context: ProtoParserContext) {
  const rules = getFieldRules(field);

  let result: ParsedProtoField;
  switch (field.fieldKind) {
    case 'scalar': {
      if (field.scalar === ScalarType.STRING) {
        result = buildStringField(field, rules, context);
        break;
      }
      if (field.scalar === ScalarType.BOOL) {
        result = buildBooleanField(field, rules, context);
        break;
      }
      if (field.scalar === ScalarType.BYTES) {
        result = buildBytesField(field, rules, context);
        break;
      }
      result = buildNumberField(field, rules, context);
      break;
    }
    case 'enum':
      result = buildEnumField(field, rules, context);
      break;
    case 'message':
      result = buildMessageField(field, rules, context);
      break;
    case 'list':
      result = buildArrayField(field, rules, context);
      break;
    case 'map':
      result = buildMapField(field, rules, context);
      break;
    default:
      throw new Error(`Unsupported protobuf field kind: ${(field as DescField).fieldKind}`);
  }

  if (result.fieldConfig) {
    const { customData } = result.fieldConfig as ProtoFieldConfig;
    if (customData) {
      const fieldBehaviors = getProtoFieldBehaviors(field);
      const isIdentifier = fieldBehaviors.includes(FieldBehavior.IDENTIFIER);
      const isImmutable = fieldBehaviors.includes(FieldBehavior.IMMUTABLE);
      customData.fieldBehaviors = fieldBehaviors;
      if (field.proto.options?.deprecated === true) {
        customData.deprecated = true;
      }
      customData.hidden =
        fieldBehaviors.includes(FieldBehavior.OUTPUT_ONLY) || (isIdentifier && context.operation === 'create');
      customData.identifier = isIdentifier;
      customData.immutable =
        (isImmutable && context.operation !== 'create') || (isIdentifier && context.operation === 'update');
      customData.inputOnly = fieldBehaviors.includes(FieldBehavior.INPUT_ONLY);
      customData.resourceReference = getProtoResourceReference(field);
      const messageDesc =
        field.fieldKind === 'message' ||
        (field.fieldKind === 'list' && field.listKind === 'message') ||
        (field.fieldKind === 'map' && field.mapKind === 'message')
          ? field.message
          : undefined;
      customData.resource = messageDesc ? getProtoResourceMetadata(messageDesc) : undefined;
      result.required ||=
        fieldBehaviors.includes(FieldBehavior.REQUIRED) || (isIdentifier && context.operation === 'update');
    }
  }

  return attachRenderHints(result);
}

export function getProtoMessageUiConfig(desc: DescMessage) {
  const config: ProtoMessageUiConfig | undefined = getProtoMessageUi(desc);
  return config;
}

function parseProtoSchemaInternal(
  desc: DescMessage,
  annotations: ProtoAnnotations | undefined,
  ancestors: ReadonlySet<string>,
  operation?: 'create' | 'update'
) {
  const messageUi = getProtoMessageUi(desc);
  const context: ProtoParserContext = {
    ancestors: new Set([...ancestors, desc.typeName]),
    annotations,
    messageUi,
    operation: operation ?? inferProtoOperation(desc),
  };
  const schema: ParsedProtoSchema = {
    fields: desc.members.map((member) =>
      member.kind === 'oneof' ? buildOneofField(member, context) : buildProtoField(member, context)
    ),
  };
  return schema;
}

export function parseProtoSchema(desc: DescMessage, annotations = getRegisteredProtoAnnotations(desc)) {
  const schema: ParsedProtoSchema = parseProtoSchemaInternal(desc, annotations, new Set(), undefined);
  return schema;
}

const CREATE_REQUEST_PATTERN = /^Create.+Request$/u;
const UPDATE_REQUEST_PATTERN = /^Update.+Request$/u;

function inferProtoOperation(desc: DescMessage) {
  const messageName = desc.typeName.split('.').at(-1) ?? '';
  if (CREATE_REQUEST_PATTERN.test(messageName)) {
    return 'create' as const;
  }
  return UPDATE_REQUEST_PATTERN.test(messageName) ? ('update' as const) : undefined;
}

function mapResultToSchemaValidation<Desc extends DescMessage>(
  result: NormalizedProtoValidationResult<MessageValidType<Desc>>
) {
  if (result.issues) {
    const failure: SchemaValidation = {
      errors: result.issues.map((issue) => ({
        message: issue.message,
        path: issue.path,
      })),
      success: false,
    };
    return failure;
  }

  const success: SchemaValidation = { data: result.value, success: true };
  return success;
}

function validateProtoValues<Desc extends DescMessage>(
  desc: Desc,
  values: Record<string, unknown>,
  schema: StandardSchemaV1<MessageShape<Desc>, MessageValidType<Desc>>,
  options: ProtoConversionOptions
) {
  const result = validateFormValuesAgainstProtoSchema(desc, values, schema, options);
  if (result instanceof Promise) {
    return result.then((resolved) => mapResultToSchemaValidation<Desc>(resolved));
  }
  return mapResultToSchemaValidation<Desc>(result);
}

export class ProtoProvider<Desc extends DescMessage = DescMessage> implements SchemaProvider<Record<string, unknown>> {
  private readonly desc: Desc;
  private readonly options: ProtoFormOptions;
  private readonly parsedSchema: ParsedProtoSchema;
  private readonly standardSchema: StandardSchemaV1<MessageShape<Desc>, MessageValidType<Desc>>;

  constructor(desc: Desc, options: ProtoFormOptions = {}) {
    this.desc = desc;
    this.options = options;
    this.parsedSchema = parseProtoSchema(desc);
    this.standardSchema = createDescriptorAwareStandardSchema(desc, options);
  }

  parseSchema() {
    const schema: ParsedSchema = this.parsedSchema;
    return schema;
  }

  validateSchema(values: Record<string, unknown>) {
    const validationResult = validateProtoValues(this.desc, values, this.standardSchema, this.options);
    if (validationResult instanceof Promise) {
      const result: SchemaValidation = {
        errors: [
          {
            message:
              'ProtoProvider does not support async validation rules. Use createProtoResolver() for async protovalidate flows.',
            path: [],
          },
        ],
        success: false,
      };
      return result;
    }
    return validationResult;
  }

  getDefaultValues() {
    const defaultValues: Record<string, unknown> = protoToFormValues(this.desc);
    return defaultValues;
  }

  getMessageDescriptor() {
    return this.desc;
  }
}

export function isProtoProvider(value: unknown): value is ProtoProvider {
  return value instanceof ProtoProvider;
}
