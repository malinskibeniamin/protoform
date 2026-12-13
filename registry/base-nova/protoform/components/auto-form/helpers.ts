import { getFieldHints } from '@/registry/base-nova/protoform/lib/core/field-model';

import type { ParsedField, SchemaValidation } from './core-types';
import { getLabel, getPathInObject, sortFieldsByOrder } from './field-utils';
import type { AutoFormOptionGroup, AutoFormOptionItem, AutoFormUiRule, FieldTypes } from './types';

export const NUMERIC_OPTION_PATTERN = /^-?\d+$/u;
export const FIELD_MASK_PATH_SPLIT_PATTERN = /[\n,]/u;

export const SECRET_FIELD_PATTERN = /(?<secretKeyword>password|secret|token|api[_-]?key|private[_-]?key|credential)/iu;
export const CONSENT_FIELD_PATTERN = /(?<consentKeyword>accept|agree|consent|terms|policy|opt[-_ ]?in)/iu;
export const URL_FIELD_PATTERN = /(?<urlKeyword>url|uri|website|homepage|link)/iu;
export const EMAIL_FIELD_PATTERN = /(?<emailKeyword>email|e-mail)/iu;
export const CURRENCY_FIELD_PATTERN =
  /(?<currencyKeyword>amount|price|cost|balance|budget|revenue|salary|subtotal|total)/iu;
export const LONG_TEXT_FIELD_PATTERN = /(?<longTextKeyword>bio|description|details|notes?|summary|message|comment)/iu;

export function readDataProviderId(field: ParsedField | undefined) {
  const customData = field?.fieldConfig?.customData;
  if (!(customData && typeof customData === 'object')) {
    return;
  }
  if (typeof customData['dataProvider'] === 'string') {
    return customData['dataProvider'];
  }
  const { ui } = customData;
  return isRecord(ui) && typeof ui['dataProvider'] === 'string' ? ui['dataProvider'] : undefined;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string');
}

function toUiRules(value: unknown) {
  if (!Array.isArray(value)) {
    return;
  }

  const rules: AutoFormUiRule[] = [];

  for (const rule of value) {
    if (!isRecord(rule) || typeof rule['expression'] !== 'string') {
      continue;
    }

    rules.push({
      expression: rule['expression'],
      id: typeof rule['id'] === 'string' ? rule['id'] : undefined,
      message: typeof rule['message'] === 'string' ? rule['message'] : undefined,
    });
  }

  return rules.length > 0 ? rules : undefined;
}

function toOptionItem(value: unknown) {
  if (!isRecord(value) || typeof value['value'] !== 'string') {
    return;
  }

  const result: AutoFormOptionItem | undefined = {
    icon: value['icon'] as AutoFormOptionItem['icon'],
    label:
      typeof value['label'] === 'string' || typeof value['label'] === 'number' ? String(value['label']) : undefined,
    value: value['value'],
  };
  return result;
}

function toOptionGroups(value: unknown) {
  if (!Array.isArray(value)) {
    return;
  }

  const groups: AutoFormOptionGroup[] = [];

  for (const candidate of value) {
    if (!(isRecord(candidate) && Array.isArray(candidate['options']))) {
      continue;
    }

    const options = candidate['options']
      .map(toOptionItem)
      .filter((option): option is AutoFormOptionItem => Boolean(option));
    if (options.length === 0) {
      continue;
    }

    groups.push({
      label:
        typeof candidate['label'] === 'string' || typeof candidate['label'] === 'number'
          ? String(candidate['label'])
          : undefined,
      options,
    });
  }

  return groups.length > 0 ? groups : undefined;
}

interface AnnotatedUi {
  control?: unknown;
  dataProvider?: unknown;
  dropzone?: unknown;
}

function isComplexFieldType(type: unknown) {
  return type === 'array' || type === 'map' || type === 'object';
}

function deriveAnnotatedControl(
  fieldType: unknown,
  protoUi: AnnotatedUi | undefined,
  nested: AnnotatedUi | undefined,
  direct: AnnotatedUi | undefined
) {
  if (isComplexFieldType(fieldType)) {
    return;
  }

  const hasDataProvider = [direct, nested, protoUi].some(
    (ui) => typeof ui?.dataProvider === 'string' && ui.dataProvider !== ''
  );
  if (hasDataProvider) {
    return 'dataProviderSelect' as const;
  }

  const dropzone = direct?.dropzone === true || nested?.dropzone === true || protoUi?.dropzone === true;
  const control = direct?.control ?? nested?.control ?? protoUi?.control;
  return dropzone && control === 'json' ? ('dropzone-json' as const) : undefined;
}

export function getFieldUiConfig<TFieldType extends string = string>(field: ParsedField<TFieldType>) {
  const protoUi = getFieldHints(field);
  const customData = isRecord(field.fieldConfig?.customData) ? field.fieldConfig.customData : undefined;
  const nestedUi = customData && isRecord(customData['ui']) ? customData['ui'] : undefined;

  const direct = customData
    ? {
        control:
          typeof customData['control'] === 'string' ? (customData['control'] as FieldTypes<TFieldType>) : undefined,
        description: typeof customData['description'] === 'string' ? customData['description'] : undefined,
        disabledWhen: toUiRules(customData['disabledWhen']),
        example: typeof customData['example'] === 'string' ? customData['example'] : undefined,
        help: typeof customData['help'] === 'string' ? customData['help'] : undefined,
        optionGroups: toOptionGroups(customData['optionGroups']),
        optionLabels: isStringRecord(customData['optionLabels']) ? customData['optionLabels'] : undefined,
        placeholder: typeof customData['placeholder'] === 'string' ? customData['placeholder'] : undefined,
        summaryLabel: typeof customData['summaryLabel'] === 'string' ? customData['summaryLabel'] : undefined,
        visibleWhen: toUiRules(customData['visibleWhen']),
      }
    : undefined;

  const nested =
    nestedUi === undefined
      ? undefined
      : {
          control:
            typeof nestedUi['control'] === 'string' ? (nestedUi['control'] as FieldTypes<TFieldType>) : undefined,
          description: typeof nestedUi['description'] === 'string' ? nestedUi['description'] : undefined,
          disabledWhen: toUiRules(nestedUi['disabledWhen']),
          example: typeof nestedUi['example'] === 'string' ? nestedUi['example'] : undefined,
          help: typeof nestedUi['help'] === 'string' ? nestedUi['help'] : undefined,
          optionGroups: toOptionGroups(nestedUi['optionGroups']),
          optionLabels: isStringRecord(nestedUi['optionLabels']) ? nestedUi['optionLabels'] : undefined,
          placeholder: typeof nestedUi['placeholder'] === 'string' ? nestedUi['placeholder'] : undefined,
          summaryLabel: typeof nestedUi['summaryLabel'] === 'string' ? nestedUi['summaryLabel'] : undefined,
          visibleWhen: toUiRules(nestedUi['visibleWhen']),
        };

  const annotatedControl = deriveAnnotatedControl(field.type, protoUi, nested, direct);

  const config: {
    control?: FieldTypes<TFieldType> | undefined;
    placeholder?: string | undefined;
    example?: string | undefined;
    help?: string | undefined;
    description?: string | undefined;
    visibleWhen?: AutoFormUiRule[] | undefined;
    disabledWhen?: AutoFormUiRule[] | undefined;
    summaryLabel?: string | undefined;
    optionGroups?: AutoFormOptionGroup[] | undefined;
    optionLabels?: Record<string, string> | undefined;
  } = {
    ...protoUi,
    ...nested,
    ...direct,
    control:
      [
        typeof field.fieldConfig?.fieldType === 'string'
          ? (field.fieldConfig.fieldType as FieldTypes<TFieldType>)
          : undefined,
        annotatedControl,
        direct?.control,
        nested?.control,
      ].find(Boolean) ?? (protoUi?.control as FieldTypes<TFieldType> | undefined),
    description: [direct?.description, nested?.description].find(Boolean) ?? protoUi?.description,
    disabledWhen: [direct?.disabledWhen, nested?.disabledWhen].find(Boolean) ?? toUiRules(protoUi?.disabledWhen),
    example: [direct?.example, nested?.example].find(Boolean) ?? protoUi?.example,
    help: [direct?.help, nested?.help].find(Boolean) ?? protoUi?.help,
    optionGroups: direct?.optionGroups || nested?.optionGroups,
    optionLabels: direct?.optionLabels ?? nested?.optionLabels,
    placeholder:
      [
        typeof field.fieldConfig?.inputProps?.['placeholder'] === 'string'
          ? field.fieldConfig.inputProps['placeholder']
          : undefined,
        direct?.placeholder,
        nested?.placeholder,
      ].find(Boolean) ?? protoUi?.placeholder,
    summaryLabel: [direct?.summaryLabel, nested?.summaryLabel].find(Boolean) ?? protoUi?.summaryLabel,
    visibleWhen: [direct?.visibleWhen, nested?.visibleWhen].find(Boolean) ?? toUiRules(protoUi?.visibleWhen),
  };
  return config;
}

export function getRootErrorMessage(rootError: unknown): string | undefined;
export function getRootErrorMessage(rootError: unknown) {
  const hasRootError = Boolean(rootError);
  if (!hasRootError) {
    return;
  }

  if (typeof rootError === 'string') {
    return rootError;
  }

  if (typeof rootError !== 'object' || rootError === null) {
    return;
  }
  const message: unknown = Reflect.get(rootError, 'message');
  if (typeof message === 'string') {
    return message;
  }

  return Object.values(rootError)
    .map((value) => getRootErrorMessage(value))
    .filter((entry): entry is string => Boolean(entry))
    .join('\n');
}

export function getFieldErrorMessage(errors: unknown, path: string[], collection = false) {
  const nestedError = isRecord(errors) ? getPathInObject(errors, path) : undefined;
  if (nestedError === null || typeof nestedError !== 'object') {
    return;
  }
  const message: unknown = Reflect.get(nestedError, 'message');
  if (typeof message === 'string') {
    return message;
  }
  if (!collection) {
    return;
  }
  const root: unknown = Reflect.get(nestedError, 'root');
  const rootMessage: unknown = root !== null && typeof root === 'object' ? Reflect.get(root, 'message') : undefined;
  return typeof rootMessage === 'string' ? rootMessage : undefined;
}

export function createEmptyFieldValue(field: ParsedField | undefined): unknown;
export function createEmptyFieldValue(field: ParsedField | undefined) {
  if (!field) {
    return;
  }

  const protoData = getFieldHints(field);

  switch (field.type) {
    case 'string':
    case 'bytes':
    case 'duration':
    case 'int64':
    case 'timestamp':
      return '';
    case 'number':
      return;
    case 'boolean':
      return protoData?.supportsUnset === true && !field.required ? undefined : false;
    case 'select':
      if (field.required && field.options && field.options.length > 0) {
        const firstOptionValue = field.options[0]?.[0];
        return firstOptionValue !== undefined && firstOptionValue !== ''
          ? Number(firstOptionValue) || firstOptionValue
          : undefined;
      }
      return;
    case 'fieldMask':
      return [];
    case 'json':
      if (protoData?.jsonKind === 'listValue') {
        return [];
      }
      if (protoData?.jsonKind === 'any') {
        return { typeUrl: '', valueBase64: '' };
      }
      return {};
    case 'array':
      return [];
    case 'map':
      return [];
    case 'oneof':
      return { case: undefined, value: undefined };
    case 'object':
      return {};
    case 'date':
      return '';
    default:
      return;
  }
}

function isKeyValueScalarField(field: ParsedField | undefined) {
  if (!field) {
    return false;
  }

  const renderType = resolveRenderFieldType(field);
  return ['string', 'email', 'url', 'password', 'currency', 'number', 'int64', 'select', 'combobox'].includes(
    renderType
  );
}

function isSimpleKeyValueLikeObject(field: ParsedField | undefined) {
  if (!(field?.type === 'object' && field.schema?.length === 2)) {
    return false;
  }

  const keyField = field.schema.find((candidate) => candidate.key === 'key');
  const valueField = field.schema.find((candidate) => candidate.key === 'value');
  return (
    keyField !== undefined &&
    valueField !== undefined &&
    isKeyValueScalarField(keyField) &&
    isKeyValueScalarField(valueField)
  );
}

export function resolveRenderFieldType<TFieldType extends string = string>(
  field: ParsedField<TFieldType>
): FieldTypes<TFieldType>;
export function resolveRenderFieldType<TFieldType extends string = string>(field: ParsedField<TFieldType>) {
  const uiConfig = getFieldUiConfig(field);
  if (uiConfig.control !== undefined && uiConfig.control !== '') {
    return uiConfig.control;
  }

  const label = String(field.fieldConfig?.label ?? getLabel(field));
  const identity = `${field.key} ${label}`.toLowerCase();
  const inputType = String(field.fieldConfig?.inputProps?.['type'] ?? getFieldHints(field)?.inputType ?? '');
  const maxLength = Number(field.fieldConfig?.inputProps?.['maxLength'] ?? 0);

  if (field.type === 'boolean') {
    const protoData = getFieldHints(field);
    if (protoData?.supportsUnset === true && !field.required) {
      return 'boolean';
    }
    if (CONSENT_FIELD_PATTERN.test(identity)) {
      return 'checkbox';
    }
    return 'switch';
  }

  if (field.type === 'select') {
    const optionCount = field.options?.length ?? 0;
    if (optionCount > 8) {
      return 'combobox';
    }
    if (optionCount > 0 && optionCount <= 3) {
      return 'radio';
    }
    return 'select';
  }

  if (field.type === 'string') {
    if (SECRET_FIELD_PATTERN.test(identity) || inputType === 'password') {
      return 'password';
    }
    if (inputType === 'email' || EMAIL_FIELD_PATTERN.test(identity)) {
      return 'email';
    }
    if (inputType === 'url' || URL_FIELD_PATTERN.test(identity)) {
      return 'url';
    }
    if (CURRENCY_FIELD_PATTERN.test(identity)) {
      return 'currency';
    }
    if (inputType === 'textarea' || maxLength > 120 || LONG_TEXT_FIELD_PATTERN.test(identity)) {
      return 'textarea';
    }
  } else if (field.type === 'number') {
    const min = Number(field.fieldConfig?.inputProps?.['min']);
    const max = Number(field.fieldConfig?.inputProps?.['max']);

    if (Number.isFinite(min) && Number.isFinite(max)) {
      return 'slider';
    }
  } else if (field.type === 'array') {
    const itemField = field.schema?.[0];
    if (itemField?.type === 'select' && itemField.options && itemField.options.length > 0) {
      return 'multiselect';
    }
    if (isSimpleKeyValueLikeObject(itemField)) {
      return 'keyValue';
    }
  } else if (field.type === 'map') {
    const keyField = field.schema?.[0];
    const valueField = field.schema?.[1];
    if (isKeyValueScalarField(keyField) && isKeyValueScalarField(valueField)) {
      return 'keyValue';
    }
  }

  return field.type as FieldTypes<TFieldType>;
}

function buildRangeHint(field: ParsedField) {
  const min = field.fieldConfig?.inputProps?.['min'];
  const max = field.fieldConfig?.inputProps?.['max'];

  if (Number.isFinite(min) && Number.isFinite(max)) {
    return `Accepted range: ${min} to ${max}.`;
  }
  if (Number.isFinite(min)) {
    return `Accepted minimum: ${min}.`;
  }
  return Number.isFinite(max) ? `Accepted maximum: ${max}.` : undefined;
}

function buildFallbackHelp(field: ParsedField) {
  const renderType = resolveRenderFieldType(field);
  const hasPattern = Boolean(field.fieldConfig?.inputProps?.['pattern']);
  const hints = [
    hasPattern ? 'Follow the expected format for this value.' : undefined,
    renderType === 'multiselect' ? 'Choose one or more options.' : undefined,
    renderType === 'radio' || renderType === 'select' || renderType === 'combobox'
      ? 'Choose one of the available options.'
      : undefined,
    renderType === 'slider' ? undefined : buildRangeHint(field),
    renderType === 'keyValue' ? 'Add one or more key-value pairs.' : undefined,
    renderType === 'json' ? 'Provide valid JSON for this field.' : undefined,
    field.type === 'duration' ? 'Use protobuf duration syntax like 300s.' : undefined,
    field.type === 'fieldMask' ? 'Enter one field path per line, or separate them with commas.' : undefined,
  ].find((hint): hint is string => Boolean(hint));

  return hints ?? '';
}

export function getFieldHelpText(field: ParsedField) {
  const uiConfig = getFieldUiConfig(field);
  const descriptionText = getFieldDescriptionText(field);

  const parts = [
    uiConfig.help,
    uiConfig.example !== undefined && uiConfig.example !== '' ? `Example: ${uiConfig.example}` : undefined,
  ].filter((value): value is string => Boolean(value));

  const tooltip = [...new Set(parts)].join(' ');

  if (tooltip && tooltip === descriptionText) {
    return '';
  }

  return tooltip;
}

export function getFieldDocsUrl(field: ParsedField) {
  const customData = field.fieldConfig?.customData;
  if (!(customData && typeof customData === 'object')) {
    return;
  }
  if (typeof customData['docsUrl'] === 'string' && customData['docsUrl'] !== '') {
    return customData['docsUrl'];
  }
  const { ui } = customData;
  return isRecord(ui) && typeof ui['docsUrl'] === 'string' && ui['docsUrl'] !== '' ? ui['docsUrl'] : undefined;
}

export function getFieldDescriptionText(field: ParsedField) {
  const uiConfig = getFieldUiConfig(field);

  if (uiConfig.description !== undefined && uiConfig.description !== '') {
    return uiConfig.description;
  }

  const configDescription =
    typeof field.fieldConfig?.description === 'string' ? field.fieldConfig.description : undefined;
  if (configDescription !== undefined && configDescription !== '') {
    return configDescription;
  }

  if (uiConfig.example !== undefined && uiConfig.example !== '') {
    return `Example: ${uiConfig.example}`;
  }

  const fallback = buildFallbackHelp(field);
  return fallback.length > 0 ? fallback : undefined;
}

function hasSimpleRequiredCount(field: ParsedField) {
  const hints = getFieldHints(field);
  return (hints?.minItems ?? 0) > 0 || (hints?.minPairs ?? 0) > 0;
}

export function defaultClassifyField(field: ParsedField) {
  const customData = isRecord(field.fieldConfig?.customData) ? field.fieldConfig.customData : undefined;
  if (customData?.['advanced'] === true) {
    return 'advanced';
  }
  if (customData?.['advanced'] === false) {
    return 'simple';
  }
  return field.required || hasSimpleRequiredCount(field) ? 'simple' : 'advanced';
}

export function deriveSimpleFields<TFieldType extends string = string>(
  fields: ParsedField<TFieldType>[] | undefined,
  classifyField?: (field: ParsedField<TFieldType>) => 'simple' | 'advanced'
): ParsedField<TFieldType>[];
export function deriveSimpleFields<TFieldType extends string = string>(
  fields: ParsedField<TFieldType>[] | undefined,
  classifyField: (field: ParsedField<TFieldType>) => 'simple' | 'advanced' = defaultClassifyField
) {
  if (!fields) {
    return [];
  }

  return sortFieldsByOrder(
    fields.flatMap((field) => {
      const simpleChildren = deriveSimpleFields(field.schema, classifyField);
      const hasRequiredDescendants = simpleChildren.length > 0;
      const classification = classifyField(field);
      const isSimple = classification === 'simple';

      if (field.type === 'object') {
        if (isSimple && !hasRequiredDescendants && field.schema && field.schema.length > 0) {
          return [{ ...field, schema: field.schema }];
        }
        if (isSimple || hasRequiredDescendants) {
          return [{ ...field, schema: hasRequiredDescendants ? simpleChildren : field.schema }];
        }
        return [];
      }

      if (field.type === 'oneof') {
        if (isSimple || hasRequiredDescendants) {
          return [{ ...field, schema: field.schema }];
        }
        return [];
      }

      if (field.type === 'array' || field.type === 'map') {
        if (isSimple || hasRequiredDescendants) {
          return [{ ...field, schema: hasRequiredDescendants ? simpleChildren : field.schema }];
        }
        return [];
      }

      return isSimple ? [field] : [];
    })
  );
}

export function collectLeafFieldPaths(fields: ParsedField[], path: string[] = []) {
  const paths: string[] = fields.flatMap((field) => {
    const nextPath = [...path, field.key];
    const renderType = resolveRenderFieldType(field);

    if (renderType === 'object' || renderType === 'array' || renderType === 'map' || renderType === 'oneof') {
      return field.schema && field.schema.length > 0
        ? collectLeafFieldPaths(field.schema, nextPath)
        : [nextPath.join('.')];
    }

    return [nextPath.join('.')];
  });
  return paths;
}

export function filterFieldsByPaths(fields: ParsedField[], paths: string[], currentPath?: string[]): ParsedField[];
export function filterFieldsByPaths(fields: ParsedField[], paths: string[], currentPath: string[] = []) {
  if (paths.length === 0) {
    return [];
  }
  const pathSet = new Set(paths);

  return sortFieldsByOrder(
    fields.flatMap((field) => {
      const nextPath = [...currentPath, field.key];
      const fullPath = nextPath.join('.');
      const matchesDirectly = pathSet.has(fullPath);
      const hasDescendantMatch = paths.some((path) => path.startsWith(`${fullPath}.`));

      if (!(matchesDirectly || hasDescendantMatch)) {
        return [];
      }

      if (!field.schema || field.schema.length === 0 || matchesDirectly) {
        return [
          {
            ...field,
            schema: matchesDirectly ? field.schema : filterFieldsByPaths(field.schema ?? [], paths, nextPath),
          },
        ];
      }

      return [{ ...field, schema: filterFieldsByPaths(field.schema, paths, nextPath) }];
    })
  );
}

export function projectValuesToFields(values: Record<string, unknown>, fields: ParsedField[]) {
  const projected: Record<string, unknown> = {};

  for (const field of fields) {
    const value = values[field.key];
    if (value === undefined) {
      continue;
    }

    if (field.type === 'object' && isRecord(value) && field.schema && field.schema.length > 0) {
      projected[field.key] = projectValuesToFields(value, field.schema);
      continue;
    }

    projected[field.key] = value;
  }

  return projected;
}

export function isMeaningfulValue(value: unknown): boolean;
export function isMeaningfulValue(value: unknown) {
  if (value === undefined || value === null) {
    return false;
  }
  if (typeof value === 'string') {
    return value.trim().length > 0;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (isRecord(value)) {
    return Object.values(value).some((entry) => isMeaningfulValue(entry));
  }
  return true;
}

export function stringifySummaryValue(value: unknown) {
  if (value === undefined || value === null) {
    return '—';
  }
  if (typeof value === 'boolean') {
    return value === true ? 'Yes' : 'No';
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return `${value.length} item${value.length === 1 ? '' : 's'}`;
  }
  if (isRecord(value)) {
    return `${Object.keys(value).length} field${Object.keys(value).length === 1 ? '' : 's'}`;
  }
  return String(value);
}

export function flattenSummaryEntries(
  payload: unknown,
  prefix?: string
): Array<{ key: string; value: unknown; isComplex: boolean }>;
export function flattenSummaryEntries(payload: unknown, prefix = '') {
  if (!isRecord(payload)) {
    return [];
  }

  return Object.entries(payload).flatMap(([key, value]) => {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (!isMeaningfulValue(value)) {
      return [];
    }

    if (isRecord(value)) {
      const nested = flattenSummaryEntries(value, nextKey);
      return nested.length > 0 ? nested : [{ isComplex: true, key: nextKey, value }];
    }

    if (Array.isArray(value) && value.some((entry) => isRecord(entry) || Array.isArray(entry))) {
      return [{ isComplex: true, key: nextKey, value }];
    }

    return [{ isComplex: Array.isArray(value), key: nextKey, value }];
  });
}

export function isValidationSuccess(
  validation: SchemaValidation
): validation is Extract<SchemaValidation, { success: true }> {
  return validation.success;
}

export function normalizeKeyValueEntries(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map((entry) => {
    if (!isRecord(entry)) {
      return { key: '', value: '' };
    }

    return {
      key: entry['key'] === undefined || entry['key'] === null ? '' : String(entry['key']),
      value: entry['value'] === undefined || entry['value'] === null ? '' : String(entry['value']),
    };
  });
}

export function denormalizeKeyValueEntries(entries: Array<{ key: string; value: string }>, field: ParsedField) {
  const valueField =
    field.type === 'map'
      ? field.schema?.[1]
      : field.schema?.[0]?.schema?.find((candidate) => candidate.key === 'value');

  const convertedEntries: Array<{ key: unknown; value: unknown }> = entries.map((entry) => ({
    key: entry.key,
    value: normalizeCollectionScalar(entry.value, valueField),
  }));
  return convertedEntries;
}

function normalizeCollectionScalar(value: string, field: ParsedField | undefined) {
  if (!field) {
    return value;
  }

  const renderType = resolveRenderFieldType(field);
  if (renderType === 'number') {
    return value === '' ? undefined : Number(value);
  }
  if (renderType === 'int64') {
    return value;
  }
  if (
    renderType === 'select' &&
    field.options?.every(([optionValue]) => NUMERIC_OPTION_PATTERN.test(optionValue)) === true
  ) {
    return value === '' ? undefined : Number(value);
  }
  return value;
}
