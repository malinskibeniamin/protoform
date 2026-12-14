'use client';

import type { FormAsyncValidateOrFn, FormOptions, FormValidateOrFn, ReactFormExtendedApi } from '@tanstack/react-form';
import { useForm, useSelector } from '@tanstack/react-form';
import React from 'react';

import type { SchemaValidationError } from '../core-types';
import type { AutoFormArrayController, AutoFormEngine, AutoFormFieldController } from '../engine';
import { AutoFormEngineProvider, errorMessages, useDirtyStateNotification } from '../engine';
import { getPathInObject } from '../field-utils';

type FormValues = Record<string, unknown>;
type SyncValidator = FormValidateOrFn<FormValues> | undefined;
type AsyncValidator = FormAsyncValidateOrFn<FormValues> | undefined;

export type TanStackFormOptions = FormOptions<
  FormValues,
  SyncValidator,
  SyncValidator,
  AsyncValidator,
  SyncValidator,
  AsyncValidator,
  SyncValidator,
  AsyncValidator,
  SyncValidator,
  AsyncValidator,
  AsyncValidator,
  unknown
>;

export type TanStackAutoFormApi = ReactFormExtendedApi<
  FormValues,
  SyncValidator,
  SyncValidator,
  AsyncValidator,
  SyncValidator,
  AsyncValidator,
  SyncValidator,
  AsyncValidator,
  SyncValidator,
  AsyncValidator,
  AsyncValidator,
  unknown
>;

type TanStackSubmitPayload = Parameters<NonNullable<TanStackFormOptions['onSubmit']>>[0];

interface TanStackEngineContextValue {
  clearFieldErrors: (name: string) => void;
  fieldErrors: Map<string, string[]>;
  form: TanStackAutoFormApi;
  registerRef: (name: string, element: HTMLElement | null) => void;
}

const TanStackEngineContext = React.createContext<TanStackEngineContextValue | null>(null);

function useTanStackEngineContext() {
  const context = React.useContext(TanStackEngineContext);
  if (context === null) {
    throw new Error('TanStack AutoForm controls must be rendered inside the TanStack engine.');
  }
  return context;
}

function TanStackFieldController({
  children,
  name,
}: {
  children: (controller: AutoFormFieldController) => React.ReactNode;
  name: string;
}) {
  const { clearFieldErrors, fieldErrors, form, registerRef } = useTanStackEngineContext();

  return (
    <form.Field name={name}>
      {(field) => {
        const messages = [...errorMessages(field.state.meta.errors), ...(fieldErrors.get(name) ?? [])];
        return children({
          errors: [...new Set(messages)],
          name,
          onBlur: field.handleBlur,
          onChange: (value, options) => {
            clearFieldErrors(name);
            if (options) {
              form.setFieldValue(name, value, {
                dontUpdateMeta: options.shouldDirty === false && options.shouldTouch === false,
                dontValidate: options.shouldValidate === false,
              });
              return;
            }
            field.handleChange(value);
          },
          ref: (element) => registerRef(name, element),
          value: field.state.value,
        });
      }}
    </form.Field>
  );
}

function TanStackArrayController({
  children,
  name,
}: {
  children: (controller: AutoFormArrayController) => React.ReactNode;
  name: string;
}) {
  'use no memo';

  const { form } = useTanStackEngineContext();
  const value = useSelector(form.store, (state) => getPathInObject(state.values, name.split('.')));
  const arrayValue: unknown[] = Array.isArray(value) ? value : [];
  const collectionId = React.useId();
  const nextItemIdRef = React.useRef(0);
  const keysRef = React.useRef<string[]>([]);

  React.useEffect(
    function syncArrayKeys() {
      while (keysRef.current.length < arrayValue.length) {
        nextItemIdRef.current += 1;
        keysRef.current.push(`${collectionId}-${nextItemIdRef.current}`);
      }
      if (keysRef.current.length > arrayValue.length) {
        keysRef.current.length = arrayValue.length;
      }
    },
    [arrayValue.length, collectionId]
  );

  return children({
    append: (item) => {
      nextItemIdRef.current += 1;
      keysRef.current.push(`${collectionId}-${nextItemIdRef.current}`);
      form.setFieldValue(name, [...arrayValue, item]);
    },
    items: arrayValue.map((item, index) => ({
      key: keysRef.current[index] ?? `auto-form-item-${index}`,
      value: item,
    })),
    remove: (index) => {
      keysRef.current.splice(index, 1);
      form.setFieldValue(
        name,
        arrayValue.filter((_, itemIndex) => itemIndex !== index)
      );
    },
  });
}

function setErrorAtPath(target: Record<string, unknown>, path: string[], messages: string[]) {
  let current = target;
  for (const [index, segment] of path.entries()) {
    if (index === path.length - 1) {
      current[segment] = { message: messages.join('\n') };
      return;
    }
    const existing = current[segment];
    if (isValueRecord(existing)) {
      current = existing;
      continue;
    }
    const nested: Record<string, unknown> = {};
    current[segment] = nested;
    current = nested;
  }
}

function validationErrorsByPath(errors: SchemaValidationError[]) {
  const byPath = new Map<string, string[]>();
  for (const error of errors) {
    if (error.path.length === 0) {
      continue;
    }
    const path = error.path.join('.');
    byPath.set(path, [...(byPath.get(path) ?? []), error.message]);
  }
  return byPath;
}

function setDirtyAtPath(target: Record<string, unknown>, path: string[]) {
  let current = target;
  for (const [index, segment] of path.entries()) {
    if (index === path.length - 1) {
      current[segment] = true;
      return;
    }
    const existing = current[segment];
    if (isValueRecord(existing)) {
      current = existing;
    } else {
      const nested: Record<string, unknown> = {};
      current[segment] = nested;
      current = nested;
    }
  }
}

function dirtyFieldsFromMeta(fieldMeta: Record<string, { isDefaultValue?: boolean; isDirty?: boolean } | undefined>) {
  const dirtyFields: Record<string, unknown> = {};
  for (const [path, meta] of Object.entries(fieldMeta)) {
    if (meta?.isDirty && !meta.isDefaultValue) {
      setDirtyAtPath(dirtyFields, path.split('.'));
    }
  }
  return dirtyFields;
}

function formValuesEqual(left: unknown, right: unknown): boolean;
function formValuesEqual(left: unknown, right: unknown) {
  if (Object.is(left, right)) {
    return true;
  }
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') {
    return false;
  }
  if (left instanceof Date && right instanceof Date) {
    return left.getTime() === right.getTime();
  }
  if (left instanceof Map && right instanceof Map) {
    if (left.size !== right.size) {
      return false;
    }
    return [...left].every(([key, value]) => right.has(key) && formValuesEqual(value, right.get(key)));
  }
  if (left instanceof Set && right instanceof Set) {
    return left.size === right.size && [...left].every((value) => right.has(value));
  }

  const leftRecord = left;
  const rightRecord = right;
  const leftKeys = Object.keys(leftRecord);
  const rightKeys = Object.keys(rightRecord);
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every(
      (key) =>
        Object.hasOwn(rightRecord, key) && formValuesEqual(Reflect.get(leftRecord, key), Reflect.get(rightRecord, key))
    )
  );
}

export interface TanStackEngineProps {
  children: (engine: AutoFormEngine) => React.ReactNode;
  defaultValues: FormValues;
  formOptions?: TanStackFormOptions | undefined;
  onDirtyChange?: ((isDirty: boolean) => void) | undefined;
  values?: FormValues | undefined;
}

export function TanStackEngine({ children, defaultValues, formOptions, values, onDirtyChange }: TanStackEngineProps) {
  'use no memo';

  const submitRef = React.useRef<((values: FormValues) => void | Promise<void>) | undefined>(undefined);
  const nativeSubmissionRef = React.useRef<TanStackSubmitPayload | undefined>(undefined);
  const formDefaultValuesRef = React.useRef(defaultValues);
  const nativeOnSubmit = formOptions?.onSubmit;
  const form = useForm<
    FormValues,
    SyncValidator,
    SyncValidator,
    AsyncValidator,
    SyncValidator,
    AsyncValidator,
    SyncValidator,
    AsyncValidator,
    SyncValidator,
    AsyncValidator,
    AsyncValidator,
    unknown
  >({
    ...formOptions,
    defaultValues: formDefaultValuesRef.current,
    onSubmit: async (submission) => {
      nativeSubmissionRef.current = submission;
      await submitRef.current?.(submission.value);
    },
  });
  const state = useSelector(form.store, (current) => current);
  const cleanValuesRef = React.useRef<FormValues>(defaultValues);
  const [validationErrors, setValidationErrors] = React.useState<SchemaValidationError[]>([]);
  const [submitError, setSubmitError] = React.useState<string>();
  const fieldsRef = React.useRef(new Map<string, HTMLElement>());
  const fieldErrors = React.useMemo(() => validationErrorsByPath(validationErrors), [validationErrors]);
  const dirtyFields = dirtyFieldsFromMeta(state.fieldMeta);
  const isDirty = !formValuesEqual(state.values, cleanValuesRef.current);
  const notifyDirtyChange = useDirtyStateNotification(isDirty, onDirtyChange);
  const errors: Record<string, unknown> = {};
  for (const [path, meta] of Object.entries(state.fieldMeta)) {
    const messages = errorMessages(meta?.errors ?? []);
    if (messages.length > 0) {
      setErrorAtPath(errors, path.split('.'), messages);
    }
  }
  for (const [path, messages] of fieldErrors) {
    setErrorAtPath(errors, path.split('.'), messages);
  }
  const validationRootErrors: string[] = [];
  for (const error of validationErrors) {
    if (error.path.length === 0) {
      validationRootErrors.push(error.message);
    }
  }
  const nativeRootErrors = errorMessages(state.errors);
  const rootError =
    [...nativeRootErrors, ...validationRootErrors, ...(submitError ? [submitError] : [])].join('\n') || undefined;

  React.useEffect(() => {
    if (values) {
      formDefaultValuesRef.current = values;
      cleanValuesRef.current = values;
      form.reset(values);
      notifyDirtyChange(false);
    }
  }, [form, values, notifyDirtyChange]);

  const clearErrors = (paths?: string[]) => {
    setSubmitError(undefined);
    setValidationErrors((current) => {
      if (!paths) {
        return [];
      }
      const targets = new Set(paths);
      return current.filter((error) => !targets.has(error.path.join('.')));
    });
  };

  const clearFieldErrors = React.useCallback((name: string) => {
    setValidationErrors((current) => current.filter((error) => error.path.join('.') !== name));
  }, []);
  const registerRef = React.useCallback((name: string, element: HTMLElement | null) => {
    if (element) {
      fieldsRef.current.set(name, element);
    } else {
      fieldsRef.current.delete(name);
    }
  }, []);
  const contextValue = React.useMemo<TanStackEngineContextValue>(
    () => ({ clearFieldErrors, fieldErrors, form, registerRef }),
    [clearFieldErrors, fieldErrors, form, registerRef]
  );

  const engine: AutoFormEngine = {
    ArrayController: TanStackArrayController,
    clearErrors,
    defaultValues: cleanValuesRef.current,
    dirtyFields,
    errors,
    FieldController: TanStackFieldController,
    focus: (path) => fieldsRef.current.get(path)?.focus(),
    getFieldInvalid: (path) =>
      (state.fieldMeta[path]?.errors.length ?? 0) > 0 || (fieldErrors.get(path)?.length ?? 0) > 0,
    getValues: () => form.state.values,
    handleSubmit: (onValid) => async (event) => {
      event.preventDefault();
      submitRef.current = onValid;
      try {
        await form.handleSubmit();
      } catch (error) {
        setSubmitError(error instanceof Error ? error.message : 'Submission failed.');
      }
    },
    isDirty,
    isSubmitting: state.isSubmitting,
    markClean: () => {
      const currentValues = form.state.values;
      formDefaultValuesRef.current = currentValues;
      cleanValuesRef.current = currentValues;
      form.reset(currentValues);
      notifyDirtyChange(false);
    },
    nativeForm: form,
    reset: (nextValues, options) => {
      if (!options?.keepDefaultValues) {
        formDefaultValuesRef.current = nextValues;
        cleanValuesRef.current = nextValues;
      }
      form.reset(nextValues, options);
    },
    rootError,
    runNativeSubmit: nativeOnSubmit
      ? async () => {
          const submission = nativeSubmissionRef.current;
          if (submission) {
            await nativeOnSubmit(submission);
          }
        }
      : undefined,
    setRootError: setSubmitError,
    setValidationErrors,
    setValue: (path, value, options) => {
      setValidationErrors((current) => current.filter((error) => error.path.join('.') !== path));
      form.setFieldValue(path, value, {
        dontUpdateMeta: options?.shouldDirty === false && options.shouldTouch === false,
        dontValidate: options?.shouldValidate === false,
      });
    },
    trigger: async (paths) => {
      const results = paths
        ? await Promise.all(paths.map(async (path) => form.validateField(path, 'submit')))
        : await form.validateAllFields('submit');
      return results.flat().length === 0;
    },
    validatesSchema: false,
    values: state.values,
  };

  return (
    <TanStackEngineContext.Provider value={contextValue}>
      <AutoFormEngineProvider engine={engine}>{children(engine)}</AutoFormEngineProvider>
    </TanStackEngineContext.Provider>
  );
}

function isValueRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
