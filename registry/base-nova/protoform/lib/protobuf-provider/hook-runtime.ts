import type {
  DescField,
  DescMessage,
  JsonValue,
  MessageInitShape,
  MessageShape,
  MessageValidType,
} from '@bufbuild/protobuf';
import {
  clone,
  create,
  fromJson,
  fromJsonString,
  isMessage,
  ScalarType,
  toJson,
  toJsonString,
} from '@bufbuild/protobuf';
import { base64Decode, base64Encode } from '@bufbuild/protobuf/wire';
import type { FieldMask } from '@bufbuild/protobuf/wkt';
import {
  DurationSchema,
  isWrapperDesc,
  ListValueSchema,
  StructSchema,
  TimestampSchema,
  timestampDate,
  timestampFromDate,
  ValueSchema,
} from '@bufbuild/protobuf/wkt';
import type { ValidatorOptions } from '@bufbuild/protovalidate';
import type { EmptyRepeatedStringPolicy, FormValues, StandardSchemaV1 } from '../core/index.js';
import type { ProtoformMessageFormatter } from '../core/messages.js';
import type { ListField, MapField, MessageField } from './descriptor-utils.js';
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
import type { ProtoFormShape } from './form-values.js';
import { protoPathToFormPath } from './proto-error-path.js';

const TRAILING_FRACTION_ZEROES = /0+$/u;
const TIMESTAMP_FRACTION = /\.(?<fraction>\d{1,9})/u;

const PROTO_JSON_FALLBACK_TYPES = new Set([
  TIMESTAMP_TYPE,
  DURATION_TYPE,
  FIELD_MASK_TYPE,
  STRUCT_TYPE,
  VALUE_TYPE,
  LIST_VALUE_TYPE,
  ANY_TYPE,
]);

export const PROTO_FORM_ROOT_ERROR_KEY = '__protoFormRoot__';

type SchemaIssue = StandardSchemaV1.Issue;
type AnyObject = Record<string, unknown>;

export interface ProtoAnyFormValue {
  typeUrl?: string;
  valueBase64?: string;
}

export interface ProtoMapFormEntry {
  key: unknown;
  value: unknown;
}

export interface ProtoConversionOptions {
  emptyRepeatedStringPolicies?: Readonly<Record<string, EmptyRepeatedStringPolicy>> | undefined;
}

export interface ProtoFormOptions extends ValidatorOptions, ProtoConversionOptions {
  formatMessage?: ProtoformMessageFormatter | undefined;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireMessage<Desc extends DescMessage>(value: unknown, desc: Desc) {
  if (!isMessage(value, desc)) {
    throw new TypeError(`Expected a ${desc.typeName} message.`);
  }
  return value;
}

function requireMessageFields(value: unknown) {
  if (!isPlainObject(value)) {
    throw new TypeError('Expected protobuf message fields to be an object.');
  }
  return value;
}

function readOneofSelection(value: unknown) {
  if (value === undefined || value === null) {
    return;
  }
  const selection = requireMessageFields(value);
  const selectedCase = selection['case'];
  if (selectedCase === undefined || selectedCase === '') {
    return;
  }
  if (typeof selectedCase !== 'string') {
    throw new TypeError('Expected a known oneof case.');
  }
  return { case: selectedCase, value: selection['value'] };
}

function toDateTimeLocalValue(timestamp: MessageShape<typeof TimestampSchema> | undefined) {
  if (!timestamp) {
    return;
  }

  const date = timestampDate({ ...timestamp, nanos: Math.floor(timestamp.nanos / 1_000_000) * 1_000_000 });
  if (Number.isNaN(date.getTime())) {
    return;
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');

  const seconds = String(date.getSeconds()).padStart(2, '0');
  const fraction = date.getMilliseconds()
    ? `.${String(date.getMilliseconds()).padStart(3, '0').replace(TRAILING_FRACTION_ZEROES, '')}`
    : '';
  const secondsPart = date.getSeconds() !== 0 || fraction !== '' ? [':', seconds, fraction].join('') : '';
  return `${year}-${month}-${day}T${hours}:${minutes}${secondsPart}`;
}

function objectHasValues(value: Record<string, unknown>) {
  const result: boolean = Object.values(value).some((entry) => {
    if (entry === undefined || entry === null) {
      return false;
    }
    if (typeof entry === 'string') {
      return entry.trim().length > 0;
    }
    if (Array.isArray(entry)) {
      return entry.length > 0;
    }
    if (typeof entry === 'object') {
      return isPlainObject(entry) ? objectHasValues(entry) : true;
    }
    return true;
  });
  return result;
}

function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return true;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (Array.isArray(value)) {
    return value.every(isJsonValue);
  }
  return isPlainObject(value) && Object.values(value).every(isJsonValue);
}

function requireJsonValue(value: unknown) {
  if (!isJsonValue(value)) {
    throw new TypeError('Expected a JSON-compatible value.');
  }
  return value;
}

function messageFieldToFormValue(field: Extract<DescField, { fieldKind: 'message' }>, value: unknown) {
  const hasValue = Boolean(value);
  if (isWrapperDesc(field.message)) {
    const wrappedScalar = field.message.fields[0]?.scalar;
    if (wrappedScalar === ScalarType.BYTES) {
      return value instanceof Uint8Array ? base64Encode(value) : undefined;
    }
    if (is64BitScalar(wrappedScalar)) {
      return typeof value === 'bigint' ? value.toString() : (value ?? undefined);
    }
    return value;
  }

  switch (field.message.typeName) {
    case TIMESTAMP_TYPE:
      return value === undefined || value === null
        ? undefined
        : toDateTimeLocalValue(requireMessage(value, TimestampSchema));
    case DURATION_TYPE:
      return hasValue
        ? toJsonString(DurationSchema, requireMessage(value, DurationSchema)).replaceAll('"', '')
        : undefined;
    case FIELD_MASK_TYPE: {
      if (value === undefined || value === null) {
        return;
      }
      if (
        !(
          isPlainObject(value) &&
          Array.isArray(value['paths']) &&
          value['paths'].every((path): path is string => typeof path === 'string')
        )
      ) {
        throw new TypeError('Expected FieldMask paths to contain only strings.');
      }
      return value['paths'];
    }
    case STRUCT_TYPE:
      if (isMessage(value, StructSchema)) {
        return toJson(StructSchema, value);
      }
      return isPlainObject(value) && isJsonValue(value) ? structuredClone(value) : undefined;
    case VALUE_TYPE:
      if (isMessage(value, ValueSchema)) {
        return toJson(ValueSchema, value);
      }
      return isJsonValue(value) ? structuredClone(value) : undefined;
    case LIST_VALUE_TYPE:
      if (isMessage(value, ListValueSchema)) {
        return toJson(ListValueSchema, value);
      }
      return Array.isArray(value) && isJsonValue(value) ? structuredClone(value) : undefined;
    case ANY_TYPE:
      return isPlainObject(value)
        ? {
            typeUrl: typeof value['typeUrl'] === 'string' ? value['typeUrl'] : '',
            valueBase64: value['value'] instanceof Uint8Array ? base64Encode(value['value']) : '',
          }
        : undefined;
    default:
      return hasValue ? messageToFormValues(field.message, requireMessageFields(value)) : undefined;
  }
}

function fieldToFormValue(field: DescField, value: unknown) {
  switch (field.fieldKind) {
    case 'scalar': {
      if (field.scalar === ScalarType.BYTES) {
        return value instanceof Uint8Array ? base64Encode(value) : undefined;
      }
      if (is64BitScalar(field.scalar)) {
        return typeof value === 'bigint' ? value.toString() : (value ?? undefined);
      }
      return value;
    }
    case 'enum':
      return value;
    case 'message':
      return messageFieldToFormValue(field, value);
    case 'list':
      return Array.isArray(value) ? value.map((item) => listItemToFormValue(field, item)) : [];
    case 'map': {
      if (!isPlainObject(value)) {
        return [];
      }
      return Object.entries(value).map(
        ([key, entryValue]) =>
          ({
            key: mapKeyToFormValue(field, key),
            value: mapValueToFormValue(field, entryValue),
          }) satisfies ProtoMapFormEntry
      );
    }
    default:
      return value;
  }
}

function listItemToFormValue(field: ListField, value: unknown) {
  const hasValue = Boolean(value);
  if (field.listKind === 'message' && hasValue) {
    if (isWrapperDesc(field.message)) {
      return value;
    }
    return messageToFormValues(field.message, requireMessageFields(value));
  }

  if (field.listKind === 'scalar' && field.scalar === ScalarType.BYTES) {
    return value instanceof Uint8Array ? base64Encode(value) : undefined;
  }

  if (field.listKind === 'scalar' && is64BitScalar(field.scalar)) {
    return typeof value === 'bigint' ? value.toString() : value;
  }

  return value;
}

function mapValueToFormValue(field: MapField, value: unknown) {
  const hasValue = Boolean(value);
  if (field.mapKind === 'message' && hasValue) {
    if (isWrapperDesc(field.message)) {
      return value;
    }
    return messageToFormValues(field.message, requireMessageFields(value));
  }

  if (field.mapKind === 'scalar' && field.scalar === ScalarType.BYTES) {
    return value instanceof Uint8Array ? base64Encode(value) : undefined;
  }

  if (field.mapKind === 'scalar' && is64BitScalar(field.scalar)) {
    return typeof value === 'bigint' ? value.toString() : value;
  }

  return value;
}

function mapKeyToFormValue(field: MapField, key: string) {
  if (field.mapKey === ScalarType.BOOL) {
    return key === 'true';
  }
  if (is64BitScalar(field.mapKey) || field.mapKey === ScalarType.STRING) {
    return key;
  }
  return Number(key);
}

function messageToFormValues(desc: DescMessage, value: AnyObject) {
  const result: Record<string, unknown> = {};

  for (const member of desc.members) {
    if (member.kind === 'oneof') {
      const oneofValue = readOneofSelection(value[member.localName]);
      if (!oneofValue) {
        result[member.localName] = { case: undefined, value: undefined };
        continue;
      }

      const activeField = member.fields.find((field) => field.localName === oneofValue.case);
      if (activeField === undefined) {
        throw new TypeError(`Unknown oneof case: ${oneofValue.case}.`);
      }
      result[member.localName] = {
        case: oneofValue.case,
        value: activeField === undefined ? oneofValue.value : fieldToFormValue(activeField, oneofValue.value),
      };
      continue;
    }

    result[member.localName] = fieldToFormValue(member, value[member.localName]);
  }

  return result;
}

export function protoToFormValues<Desc extends DescMessage>(desc: Desc, value?: MessageShape<Desc>) {
  const baseValue = (value ?? create(desc)) as AnyObject;
  return messageToFormValues(desc, baseValue) as ProtoFormShape<Desc>;
}

function normalizeBooleanValue(value: unknown) {
  if (value === undefined || value === null || value === '') {
    return;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  return Boolean(value);
}

function normalizeNumberValue(value: unknown) {
  if (value === undefined || value === null || value === '') {
    return;
  }
  if (typeof value === 'number') {
    return Number.isNaN(value) ? undefined : value;
  }
  const parsed = Number(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function normalizeFloatingPointValue(value: unknown) {
  if (value === undefined || value === null || value === '') {
    return;
  }
  if (typeof value === 'number') {
    return value;
  }
  if (value === 'NaN') {
    return Number.NaN;
  }
  const parsed = Number(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function normalizeBigIntValue(value: unknown) {
  if (value === undefined || value === null || value === '') {
    return;
  }
  if (typeof value === 'bigint') {
    return value;
  }
  if (typeof value === 'number' && Number.isSafeInteger(value)) {
    return BigInt(value);
  }
  if (typeof value !== 'string') {
    return;
  }
  let normalized: bigint;
  try {
    normalized = BigInt(value);
  } catch {
    return;
  }
  return normalized;
}

function normalizeScalarValue(field: DescField, value: unknown) {
  if (field.scalar === ScalarType.STRING) {
    if (typeof value === 'string') {
      return value;
    }

    if (value === undefined || value === null) {
      return;
    }

    return String(value);
  }
  if (field.scalar === ScalarType.BOOL) {
    return normalizeBooleanValue(value);
  }
  if (field.scalar === ScalarType.BYTES) {
    if (typeof value === 'string') {
      return base64Decode(value);
    }

    return value instanceof Uint8Array ? value : undefined;
  }
  if (field.scalar === ScalarType.FLOAT || field.scalar === ScalarType.DOUBLE) {
    return normalizeFloatingPointValue(value);
  }
  if (is64BitScalar(field.scalar)) {
    return normalizeBigIntValue(value);
  }
  return normalizeNumberValue(value);
}

function normalizeMessageFieldValue(
  field: MessageField,
  value: unknown,
  options: ProtoConversionOptions,
  path: readonly string[]
) {
  if (isWrapperDesc(field.message)) {
    const wrappedScalar = field.message.fields[0]?.scalar;
    const wrappedField = cloneField(field, {
      fieldKind: 'scalar',
      scalar: wrappedScalar,
    });
    return normalizeScalarValue(wrappedField, value);
  }

  switch (field.message.typeName) {
    case TIMESTAMP_TYPE:
      if (typeof value !== 'string' || value === '') {
        return;
      }
      {
        const timestamp = timestampFromDate(new Date(value));
        const fraction = TIMESTAMP_FRACTION.exec(value)?.groups?.['fraction'];
        if (fraction !== undefined && fraction !== '') {
          timestamp.nanos = Number(fraction.padEnd(9, '0'));
        }
        return timestamp;
      }
    case DURATION_TYPE:
      return typeof value === 'string' && value !== ''
        ? fromJsonString(DurationSchema, JSON.stringify(value))
        : undefined;
    case FIELD_MASK_TYPE:
      return Array.isArray(value) && value.length > 0
        ? {
            paths: value.filter((entry): entry is string => typeof entry === 'string'),
          }
        : undefined;
    case STRUCT_TYPE:
      return value === undefined ? undefined : fromJson(StructSchema, requireJsonValue(value ?? {}));
    case VALUE_TYPE:
      return value === undefined ? undefined : fromJson(ValueSchema, requireJsonValue(value));
    case LIST_VALUE_TYPE:
      return value === undefined ? undefined : fromJson(ListValueSchema, requireJsonValue(value));
    case ANY_TYPE: {
      const anyValue = isPlainObject(value) ? (value as ProtoAnyFormValue) : undefined;
      if (
        !(
          (anyValue?.typeUrl !== undefined && anyValue.typeUrl !== '') ||
          (anyValue?.valueBase64 !== undefined && anyValue.valueBase64 !== '')
        )
      ) {
        return;
      }
      return {
        typeUrl: anyValue?.typeUrl ?? '',
        value: base64Decode(anyValue?.valueBase64 ?? ''),
      };
    }
    default: {
      const nested = isPlainObject(value) ? messageToProtoInit(field.message, value, options, path) : undefined;
      if (!(nested && objectHasValues(nested))) {
        return tracksPresence(field) ? undefined : nested;
      }
      return nested;
    }
  }
}

function listItemToProtoValue(
  field: ListField,
  value: unknown,
  options: ProtoConversionOptions,
  path: readonly string[]
) {
  if (field.listKind === 'scalar') {
    return normalizeScalarValue(
      cloneField(field, {
        fieldKind: 'scalar',
        oneof: undefined,
      }),
      value
    );
  }
  if (field.listKind === 'enum') {
    return value === undefined || value === '' ? undefined : Number(value);
  }
  if (isWrapperDesc(field.message)) {
    return value;
  }
  return isPlainObject(value) ? messageToProtoInit(field.message, value, options, path) : undefined;
}

function mapValueToProtoValue(
  field: MapField,
  value: unknown,
  options: ProtoConversionOptions,
  path: readonly string[]
) {
  if (field.mapKind === 'scalar') {
    return normalizeScalarValue(
      cloneField(field, {
        fieldKind: 'scalar',
        oneof: undefined,
      }),
      value
    );
  }
  if (field.mapKind === 'enum') {
    return value === undefined || value === '' ? undefined : Number(value);
  }
  if (isWrapperDesc(field.message)) {
    return value;
  }
  return isPlainObject(value) ? messageToProtoInit(field.message, value, options, path) : undefined;
}

function repeatedListEntries(
  field: ListField,
  value: unknown,
  options: ProtoConversionOptions,
  path: readonly string[]
) {
  if (!Array.isArray(value)) {
    return [];
  }
  const entries: unknown[] = value;
  const policy = options.emptyRepeatedStringPolicies?.[path.join('.')];
  if (field.listKind !== 'scalar' || field.scalar !== ScalarType.STRING || policy === 'preserve') {
    return entries;
  }
  return entries.filter((entry) => typeof entry !== 'string' || entry.trim().length > 0);
}

function fieldToProtoValue(field: DescField, value: unknown, options: ProtoConversionOptions, path: readonly string[]) {
  switch (field.fieldKind) {
    case 'scalar':
      return normalizeScalarValue(field, value);
    case 'enum':
      return value === undefined || value === '' ? undefined : Number(value);
    case 'message':
      return normalizeMessageFieldValue(field, value, options, path);
    case 'list':
      return repeatedListEntries(field, value, options, path).map((entry) =>
        listItemToProtoValue(field, entry, options, path)
      );
    case 'map': {
      const entries = isPlainObject(value)
        ? Object.entries(value).map(([key, mapValue]) => ({ key, value: mapValue }))
        : value;
      return Array.isArray(entries)
        ? Object.fromEntries(
            entries
              .map((entry) => {
                if (!isPlainObject(entry)) {
                  return null;
                }
                const mapKey = entry['key'];
                if (mapKey === undefined || mapKey === null || mapKey === '') {
                  return null;
                }
                return [String(mapKey), mapValueToProtoValue(field, entry['value'], options, path)] as const;
              })
              .filter((entry): entry is readonly [string, unknown] => entry !== null)
          )
        : {};
    }
    default:
      return value;
  }
}

function messageToProtoInit(
  desc: DescMessage,
  value: AnyObject,
  options: ProtoConversionOptions,
  path: readonly string[]
) {
  const result: Record<string, unknown> = {};

  for (const member of desc.members) {
    if (member.kind === 'oneof') {
      const oneofValue = readOneofSelection(value[member.localName]);
      if (!oneofValue) {
        continue;
      }

      const activeField = member.fields.find((field) => field.localName === oneofValue.case);
      if (activeField === undefined) {
        throw new TypeError(`Unknown oneof case: ${oneofValue.case}.`);
      }

      result[member.localName] = {
        case: oneofValue.case,
        value: fieldToProtoValue(activeField, oneofValue.value, options, [
          ...path,
          member.localName,
          activeField.localName,
        ]),
      };
      continue;
    }

    const normalized = fieldToProtoValue(member, value[member.localName], options, [...path, member.localName]);
    if (normalized === undefined && tracksPresence(member)) {
      continue;
    }
    result[member.localName] = normalized;
  }

  return result;
}

export function formValuesToProtoInit<Desc extends DescMessage>(
  desc: Desc,
  values: Record<string, unknown>,
  options: ProtoConversionOptions = {}
) {
  return messageToProtoInit(desc, values, options, []) as MessageInitShape<Desc>;
}

export class ProtoEditCompatibilityError extends TypeError {
  override name = 'ProtoEditCompatibilityError';
}

function knownMessageValuesEqual(
  desc: DescMessage,
  left: AnyObject,
  right: AnyObject,
  preserveTimestampPrecision: boolean
) {
  if (!(isMessage(left, desc) && isMessage(right, desc))) {
    return false;
  }
  if (toJsonString(desc, left) === toJsonString(desc, right)) {
    return true;
  }
  if (!(preserveTimestampPrecision && isMessage(left, desc))) {
    return false;
  }
  const comparable = clone(desc, left);
  try {
    preserveMessageUnknownFields(desc, comparable, right, true);
  } catch (error) {
    if (error instanceof ProtoEditCompatibilityError) {
      return false;
    }
    throw error;
  }
  return toJsonString(desc, comparable) === toJsonString(desc, right);
}

function preserveRepeatedMessageUnknownFields(
  desc: DescMessage,
  target: unknown[],
  source: unknown[],
  preserveTimestampPrecision: boolean
) {
  const matchedSourceIndexes = new Set<number>();
  const matchedTargetIndexes = new Set<number>();

  for (const [targetIndex, targetValue] of target.entries()) {
    if (!isPlainObject(targetValue)) {
      continue;
    }
    const candidates = source.flatMap((candidateSourceValue, candidateSourceIndex) =>
      !matchedSourceIndexes.has(candidateSourceIndex) &&
      isPlainObject(candidateSourceValue) &&
      knownMessageValuesEqual(desc, targetValue, candidateSourceValue, preserveTimestampPrecision)
        ? [candidateSourceIndex]
        : []
    );
    if (candidates.length !== 1) {
      continue;
    }
    const [sourceIndex] = candidates;
    if (sourceIndex === undefined) {
      continue;
    }
    const sourceValue = source[sourceIndex];
    if (!isPlainObject(sourceValue)) {
      continue;
    }
    const competingTargetCount = target.filter(
      (candidate, candidateIndex) =>
        !matchedTargetIndexes.has(candidateIndex) &&
        isPlainObject(candidate) &&
        knownMessageValuesEqual(desc, candidate, sourceValue, preserveTimestampPrecision)
    ).length;
    if (competingTargetCount !== 1) {
      continue;
    }
    preserveMessageUnknownFields(desc, targetValue, sourceValue, preserveTimestampPrecision);
    matchedSourceIndexes.add(sourceIndex);
    matchedTargetIndexes.add(targetIndex);
  }

  if (target.length !== source.length) {
    return;
  }

  for (const [index, targetValue] of target.entries()) {
    const sourceValue = source[index];
    if (
      matchedTargetIndexes.has(index) ||
      matchedSourceIndexes.has(index) ||
      !isPlainObject(targetValue) ||
      !isPlainObject(sourceValue)
    ) {
      continue;
    }
    preserveMessageUnknownFields(desc, targetValue, sourceValue, preserveTimestampPrecision);
  }
}

function preserveFieldUnknownFields(
  field: DescField,
  target: unknown,
  source: unknown,
  preserveTimestampPrecision: boolean
) {
  switch (field.fieldKind) {
    case 'message':
      if (isPlainObject(target) && isPlainObject(source)) {
        preserveMessageUnknownFields(field.message, target, source, preserveTimestampPrecision);
      }
      return;
    case 'list':
      if (field.listKind === 'message' && Array.isArray(target) && Array.isArray(source)) {
        preserveRepeatedMessageUnknownFields(field.message, target, source, preserveTimestampPrecision);
      }
      return;
    case 'map':
      if (field.mapKind === 'message' && isPlainObject(target) && isPlainObject(source)) {
        for (const [key, targetValue] of Object.entries(target)) {
          const sourceValue = source[key];
          if (isPlainObject(targetValue) && isPlainObject(sourceValue)) {
            preserveMessageUnknownFields(field.message, targetValue, sourceValue, preserveTimestampPrecision);
          }
        }
      }
      return;
    case 'enum':
    case 'scalar':
      return;
    default:
      throw new TypeError(`Unsupported field: ${String(field satisfies never)}`);
  }
}

function preserveMessageUnknownFields(
  desc: DescMessage,
  target: AnyObject,
  source: AnyObject,
  preserveTimestampPrecision = false
) {
  if (
    preserveTimestampPrecision &&
    isMessage(target, TimestampSchema) &&
    isMessage(source, TimestampSchema) &&
    target.nanos % 1_000_000 === 0
  ) {
    const sourceValue = toDateTimeLocalValue(source);
    if (sourceValue !== undefined && sourceValue !== '' && sourceValue === toDateTimeLocalValue(target)) {
      target.seconds = source.seconds;
      target.nanos = source.nanos;
    }
  }
  const sourceUnknownFields = source['$unknown'];
  if (Array.isArray(sourceUnknownFields) && sourceUnknownFields.length > 0) {
    const ambiguousOneof = desc.oneofs.find(
      (oneof) =>
        readOneofSelection(source[oneof.localName]) === undefined &&
        readOneofSelection(target[oneof.localName]) !== undefined
    );
    if (ambiguousOneof !== undefined) {
      throw new ProtoEditCompatibilityError(
        `The stored ${ambiguousOneof.name} oneof may select an option in unknown wire fields. Load an updated schema before selecting an option.`
      );
    }
  }
  const hasUnknownFields = Boolean(sourceUnknownFields);
  if (hasUnknownFields) {
    target['$unknown'] = structuredClone(sourceUnknownFields);
  }

  for (const member of desc.members) {
    if (member.kind === 'oneof') {
      const targetOneof = target[member.localName];
      const sourceOneof = source[member.localName];
      if (!(isPlainObject(targetOneof) && isPlainObject(sourceOneof))) {
        continue;
      }
      const targetCase = targetOneof['case'];
      if (typeof targetCase !== 'string' || targetCase !== sourceOneof['case']) {
        continue;
      }
      const activeField = member.fields.find((field) => field.localName === targetCase);
      if (activeField !== undefined) {
        preserveFieldUnknownFields(activeField, targetOneof['value'], sourceOneof['value'], preserveTimestampPrecision);
      }
      continue;
    }

    preserveFieldUnknownFields(member, target[member.localName], source[member.localName], preserveTimestampPrecision);
  }
}

export function preserveProtoMessageSource<Desc extends DescMessage>(
  desc: Desc,
  target: MessageShape<Desc>,
  source?: MessageShape<Desc>
) {
  if (!source) {
    return target;
  }
  const message = clone(desc, target);
  preserveMessageUnknownFields(desc, message, source);
  return message;
}

export function formValuesToProto<Desc extends DescMessage>(
  desc: Desc,
  values: Record<string, unknown>,
  source?: MessageShape<Desc>,
  options: ProtoConversionOptions = {}
) {
  const message = create(desc, formValuesToProtoInit(desc, values, options));
  if (source) {
    preserveMessageUnknownFields(desc, message, source, true);
  }
  return message;
}

export function protoFormValuesToPayload<Desc extends DescMessage>(
  desc: Desc,
  values: Record<string, unknown>,
  options?: ProtoConversionOptions
): unknown;
export function protoFormValuesToPayload<Desc extends DescMessage>(
  desc: Desc,
  values: Record<string, unknown>,
  options: ProtoConversionOptions = {}
) {
  try {
    const init = formValuesToProtoInit(desc, values, options);
    const message = create(desc, init);
    return toJson(desc, message, { alwaysEmitImplicit: true });
  } catch {
    try {
      return formValuesToProtoInit(desc, values, options);
    } catch {
      return values;
    }
  }
}

export function protoPayloadToFormValues<Desc extends DescMessage>(desc: Desc, payload: unknown) {
  let formValues: FormValues;
  try {
    const message = fromJson(desc, requireJsonValue(payload ?? {}));
    formValues = protoToFormValues(desc, message);
  } catch {
    return;
  }
  return formValues;
}

function normalizeIssuePath(desc: DescMessage, issue: SchemaIssue, values: Record<string, unknown>) {
  if (!issue.path || issue.path.length === 0) {
    return [];
  }

  const normalizedPath: (string | number)[] = [];
  let currentDesc: DescMessage | undefined = desc;

  for (let index = 0; index < issue.path.length; index += 1) {
    const segment: StandardSchemaV1.PathSegment | PropertyKey | undefined = issue.path[index];
    const key = segment !== null && typeof segment === 'object' && 'key' in segment ? segment.key : segment;

    if (typeof key === 'number') {
      normalizedPath.push(key);
      continue;
    }

    if (!currentDesc || typeof key !== 'string') {
      normalizedPath.push(String(key));
      continue;
    }

    const matchedField: DescField | undefined = currentDesc.field[key];
    const oneof = currentDesc.oneofs.find((candidate) => candidate.localName === key);

    if (oneof !== undefined) {
      normalizedPath.push(oneof.localName);
      currentDesc = undefined;
      continue;
    }

    if (!matchedField) {
      normalizedPath.push(key);
      currentDesc = undefined;
      continue;
    }

    normalizedPath.push(matchedField.localName);

    if (matchedField.fieldKind === 'map') {
      const nextSegment = issue.path[index + 1];
      const mapKey =
        typeof nextSegment === 'object' && nextSegment && 'key' in nextSegment ? nextSegment.key : nextSegment;
      const candidateEntries = values[matchedField.localName];
      const mapEntries: unknown[] = Array.isArray(candidateEntries) ? candidateEntries : [];
      const mapIndex =
        typeof mapKey === 'string'
          ? mapEntries.findIndex((entry) => isPlainObject(entry) && entry['key'] === mapKey)
          : -1;

      if (mapIndex !== -1 && issue.path.length > index + 2 && matchedField.mapKind === 'message') {
        normalizedPath.push(mapIndex, 'value');
        currentDesc = matchedField.message;
        index += 1;
        continue;
      }

      return normalizedPath;
    }

    if (matchedField.fieldKind === 'message') {
      if (isWrapperDesc(matchedField.message) || PROTO_JSON_FALLBACK_TYPES.has(matchedField.message.typeName)) {
        return normalizedPath;
      }
      currentDesc = matchedField.message;
      continue;
    }

    if (matchedField.fieldKind === 'list' && matchedField.listKind === 'message') {
      if (isWrapperDesc(matchedField.message) || PROTO_JSON_FALLBACK_TYPES.has(matchedField.message.typeName)) {
        return normalizedPath;
      }
      const nextSegment = issue.path[index + 1];
      const nextKey =
        typeof nextSegment === 'object' && nextSegment && 'key' in nextSegment ? nextSegment.key : nextSegment;
      if (typeof nextKey === 'number') {
        const listEntries = values[matchedField.localName];
        if (!Array.isArray(listEntries) || nextKey >= listEntries.length) {
          return normalizedPath;
        }
      }
      currentDesc = matchedField.message;
      continue;
    }

    currentDesc = undefined;
  }

  return normalizedPath;
}

export interface NormalizedProtoIssue {
  message: string;
  path: (string | number)[];
}

export type NormalizedProtoValidationResult<Output> =
  StandardSchemaV1.SuccessResult<Output> | { readonly issues: readonly NormalizedProtoIssue[] };

export interface ProtoValidationContext {
  validationMask?: FieldMask | undefined;
}

const SIGNED_32_SCALARS = new Set([ScalarType.INT32, ScalarType.SINT32, ScalarType.SFIXED32]);
const UNSIGNED_32_SCALARS = new Set([ScalarType.UINT32, ScalarType.FIXED32]);
const SIGNED_64_SCALARS = new Set([ScalarType.INT64, ScalarType.SINT64, ScalarType.SFIXED64]);
const UNSIGNED_64_SCALARS = new Set([ScalarType.UINT64, ScalarType.FIXED64]);
const SIGNED_32_MIN = -2_147_483_648;
const SIGNED_32_MAX = 2_147_483_647;
const UNSIGNED_32_MAX = 4_294_967_295;
const SIGNED_64_MIN = -9_223_372_036_854_775_808n;
const SIGNED_64_MAX = 9_223_372_036_854_775_807n;
const UNSIGNED_64_MAX = 18_446_744_073_709_551_615n;

function getScalarConversionIssue(scalar: ScalarType | undefined, value: unknown) {
  if (scalar === undefined || value === undefined || value === null || value === '') {
    return;
  }
  if (SIGNED_32_SCALARS.has(scalar)) {
    const numericValue = normalizeNumberValue(value);
    if (
      numericValue === undefined ||
      !Number.isInteger(numericValue) ||
      numericValue < SIGNED_32_MIN ||
      numericValue > SIGNED_32_MAX
    ) {
      return 'Enter a signed 32-bit integer.';
    }
  }
  if (UNSIGNED_32_SCALARS.has(scalar)) {
    const numericValue = normalizeNumberValue(value);
    if (
      numericValue === undefined ||
      !Number.isInteger(numericValue) ||
      numericValue < 0 ||
      numericValue > UNSIGNED_32_MAX
    ) {
      return 'Enter an unsigned 32-bit integer.';
    }
  }
  if (SIGNED_64_SCALARS.has(scalar)) {
    const bigintValue = normalizeBigIntValue(value);
    if (bigintValue === undefined || bigintValue < SIGNED_64_MIN || bigintValue > SIGNED_64_MAX) {
      return 'Enter a signed 64-bit integer.';
    }
  }
  if (!UNSIGNED_64_SCALARS.has(scalar)) {
    return;
  }
  const bigintValue = normalizeBigIntValue(value);
  return bigintValue === undefined || bigintValue < 0n || bigintValue > UNSIGNED_64_MAX
    ? 'Enter an unsigned 64-bit integer.'
    : undefined;
}

function getMessageConversionIssue(field: MessageField, value: unknown) {
  if (value === undefined || value === null || value === '') {
    return;
  }
  if (field.message.typeName === FIELD_MASK_TYPE) {
    return Array.isArray(value) && value.every((path) => typeof path === 'string' && path.trim() !== '')
      ? undefined
      : 'Enter field paths as non-empty strings.';
  }
  if (field.message.typeName === TIMESTAMP_TYPE) {
    return typeof value === 'string' && !Number.isNaN(new Date(value).getTime())
      ? undefined
      : 'Enter a valid date and time.';
  }
  if (field.message.typeName === DURATION_TYPE) {
    if (typeof value !== 'string') {
      return 'Enter a valid duration.';
    }
    try {
      fromJsonString(DurationSchema, JSON.stringify(value));
      return;
    } catch {
      return 'Enter a valid duration.';
    }
  }
  if (field.message.typeName !== ANY_TYPE || !isPlainObject(value)) {
    return;
  }
  const { valueBase64 } = value as ProtoAnyFormValue;
  if (valueBase64 === undefined || valueBase64 === '') {
    return;
  }
  let issue: string | undefined;
  try {
    base64Decode(valueBase64);
  } catch {
    issue = 'Enter valid base64 data.';
  }
  return issue;
}

function getMapConversionIssue(value: unknown) {
  if (!Array.isArray(value)) {
    return;
  }
  const keys = value.flatMap((entry) => {
    if (!isPlainObject(entry)) {
      return [];
    }
    const { key } = entry;
    return key === undefined || key === null || key === '' ? [] : [String(key)];
  });
  return new Set(keys).size === keys.length ? undefined : 'Map keys must be unique.';
}

function getFieldConversionIssues(
  field: DescField,
  value: unknown,
  path: Array<string | number>
): NormalizedProtoIssue[];
function getFieldConversionIssues(field: DescField, value: unknown, path: Array<string | number>) {
  let message: string | undefined;
  switch (field.fieldKind) {
    case 'scalar':
      message = getScalarConversionIssue(field.scalar, value);
      break;
    case 'enum':
      break;
    case 'message':
      if (isWrapperDesc(field.message)) {
        message = getScalarConversionIssue(field.message.fields[0]?.scalar, value);
        break;
      }
      message = getMessageConversionIssue(field, value);
      if (!PROTO_JSON_FALLBACK_TYPES.has(field.message.typeName) && isPlainObject(value)) {
        return getFormConversionIssues(field.message, value, path);
      }
      break;
    case 'list':
      return Array.isArray(value)
        ? value.flatMap((entry, index) =>
            getFieldConversionIssues(cloneField(field, { fieldKind: field.listKind, oneof: undefined }), entry, [
              ...path,
              index,
            ])
          )
        : [];
    case 'map': {
      message = getMapConversionIssue(value);
      const issues: NormalizedProtoIssue[] = message !== undefined && message !== '' ? [{ message, path }] : [];
      const valueField = cloneField(field, { fieldKind: field.mapKind, oneof: undefined });
      if (Array.isArray(value)) {
        return [
          ...issues,
          ...value.flatMap((entry, index) =>
            isPlainObject(entry) ? getFieldConversionIssues(valueField, entry['value'], [...path, index, 'value']) : []
          ),
        ];
      }
      return isPlainObject(value)
        ? [
            ...issues,
            ...Object.entries(value).flatMap(([key, entry]) =>
              getFieldConversionIssues(valueField, entry, [...path, key])
            ),
          ]
        : issues;
    }
    default:
      return field satisfies never;
  }
  return message !== undefined && message !== '' ? [{ message, path }] : [];
}

function getFormConversionIssues(
  desc: DescMessage,
  values: Record<string, unknown>,
  path: Array<string | number> = []
) {
  const result: NormalizedProtoIssue[] = desc.members.flatMap((member) => {
    if (member.kind === 'oneof') {
      const selection = values[member.localName];
      if (selection === undefined || selection === null) {
        return [];
      }
      const issue = [{ message: 'Choose a known oneof case.', path: [...path, member.localName] }];
      if (!isPlainObject(selection)) {
        return issue;
      }
      if (selection['case'] === undefined || selection['case'] === '') {
        return [];
      }
      const selected = member.fields.find((field) => field.localName === selection['case']);
      return selected
        ? getFieldConversionIssues(selected, selection['value'], [...path, member.localName, 'value'])
        : issue;
    }
    return getFieldConversionIssues(member, values[member.localName], [...path, member.localName]);
  });
  return result;
}

function toFailureResult(error: unknown) {
  const failure: {
    readonly issues: readonly NormalizedProtoIssue[];
  } = {
    issues: [
      {
        message: error instanceof Error ? error.message : 'Failed to validate protobuf form values.',
        path: [],
      },
    ],
  };
  return failure;
}

function normalizeValidationResult<Desc extends DescMessage>(
  desc: Desc,
  values: Record<string, unknown>,
  validationResult: StandardSchemaV1.Result<MessageValidType<Desc>>,
  fallbackValue: MessageShape<Desc>,
  context: ProtoValidationContext
) {
  if (validationResult.issues) {
    const issues = filterValidationIssues(
      desc,
      validationResult.issues.map((issue) => ({
        message: issue.message,
        path: normalizeIssuePath(desc, issue, values),
      })),
      context.validationMask
    );
    if (issues.length === 0) {
      const result: NormalizedProtoValidationResult<MessageValidType<Desc>> = {
        value: fallbackValue as MessageValidType<Desc>,
      };
      return result;
    }
    const result: NormalizedProtoValidationResult<MessageValidType<Desc>> = {
      issues,
    };
    return result;
  }

  return validationResult;
}

function filterValidationIssues(
  desc: DescMessage,
  issues: readonly NormalizedProtoIssue[],
  validationMask?: FieldMask
) {
  if (!validationMask || validationMask.paths.includes('*')) {
    return issues;
  }

  const formPaths = validationMask.paths.flatMap((path) => {
    const formPath = protoPathToFormPath(desc, path);
    return formPath !== null && formPath !== '' ? [formPath] : [];
  });

  return issues.filter((issue) => {
    if (issue.path.length === 0) {
      return true;
    }
    const issuePath = issue.path.join('.');
    return formPaths.some(
      (formPath) =>
        issuePath === formPath || issuePath.startsWith(`${formPath}.`) || formPath.startsWith(`${issuePath}.`)
    );
  });
}

export function validateFormValuesAgainstProtoSchema<Desc extends DescMessage>(
  desc: Desc,
  values: Record<string, unknown>,
  schema: StandardSchemaV1<MessageShape<Desc>, MessageValidType<Desc>>,
  options?: ProtoConversionOptions,
  source?: MessageShape<Desc>,
  context?: ProtoValidationContext
):
  | NormalizedProtoValidationResult<MessageValidType<Desc>>
  | Promise<NormalizedProtoValidationResult<MessageValidType<Desc>>>;
export function validateFormValuesAgainstProtoSchema<Desc extends DescMessage>(
  desc: Desc,
  values: Record<string, unknown>,
  schema: StandardSchemaV1<MessageShape<Desc>, MessageValidType<Desc>>,
  options: ProtoConversionOptions = {},
  source?: MessageShape<Desc>,
  context: ProtoValidationContext = {}
) {
  try {
    const conversionIssues = filterValidationIssues(
      desc,
      getFormConversionIssues(desc, values),
      context.validationMask
    );
    if (conversionIssues.length > 0) {
      return { issues: conversionIssues };
    }
    const message = formValuesToProto(desc, values, source, options);
    const validationResult = schema['~standard'].validate(message);

    if (validationResult instanceof Promise) {
      return (async () => {
        try {
          return normalizeValidationResult(desc, values, await validationResult, message, context);
        } catch (error) {
          return toFailureResult(error);
        }
      })();
    }

    return normalizeValidationResult(desc, values, validationResult, message, context);
  } catch (error) {
    return toFailureResult(error);
  }
}
