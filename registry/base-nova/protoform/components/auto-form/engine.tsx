'use client';

import React from 'react';

import type { SchemaValidationError } from './core-types';

function acquireSubmission(inFlightRef: React.RefObject<boolean>) {
  if (inFlightRef.current) {
    return;
  }
  inFlightRef.current = true;
  return function release() {
    inFlightRef.current = false;
  };
}

export async function submitOnce<T>(inFlightRef: React.RefObject<boolean>, submit: () => Promise<T>) {
  const release = acquireSubmission(inFlightRef);
  if (!release) {
    return false;
  }
  try {
    return await submit();
  } finally {
    release();
  }
}

export interface AutoFormFieldController {
  errors: string[];
  name: string;
  onBlur: () => void;
  onChange: (
    value: unknown,
    options?: { shouldDirty?: boolean; shouldTouch?: boolean; shouldValidate?: boolean }
  ) => void;
  ref: (element: HTMLElement | null) => void;
  value: unknown;
}

export interface AutoFormArrayController {
  append: (value: unknown) => void;
  items: Array<{ key: string; value: unknown }>;
  remove: (index: number) => void;
}

export interface AutoFormEngineHandle {
  clearErrors: (paths?: string[]) => void;
  focus: (path: string) => void;
  getValues: () => Record<string, unknown>;
  markClean: () => void;
  reset: (values: Record<string, unknown>, options?: { keepDefaultValues?: boolean }) => void;
  setValue: (
    path: string,
    value: unknown,
    options?: { shouldDirty?: boolean; shouldTouch?: boolean; shouldValidate?: boolean }
  ) => void;
}

export type AutoFormEngine = AutoFormEngineHandle & {
  ArrayController: React.ComponentType<{
    children: (controller: AutoFormArrayController) => React.ReactNode;
    name: string;
  }>;
  FieldController: React.ComponentType<{
    children: (controller: AutoFormFieldController) => React.ReactNode;
    name: string;
  }>;
  defaultValues: Record<string, unknown> | undefined;
  dirtyFields: Record<string, unknown>;
  errors: Record<string, unknown>;
  getFieldInvalid: (path: string) => boolean;
  handleSubmit: (
    onValid: (values: Record<string, unknown>) => void | Promise<void>
  ) => React.SubmitEventHandler<HTMLFormElement>;
  isSubmitting: boolean;
  isDirty: boolean;
  nativeForm: unknown;
  rootError: string | undefined;
  runNativeSubmit?: (() => void | Promise<void>) | undefined;
  setRootError: (message: string) => void;
  setValidationErrors: (errors: SchemaValidationError[]) => void;
  trigger: (paths?: string[]) => Promise<boolean>;
  validatesSchema: boolean;
  values: Record<string, unknown>;
};

const AutoFormEngineContext = React.createContext<AutoFormEngine | null>(null);

export function AutoFormEngineProvider({ children, engine }: { children: React.ReactNode; engine: AutoFormEngine }) {
  return <AutoFormEngineContext.Provider value={engine}>{children}</AutoFormEngineContext.Provider>;
}

export function useAutoFormEngine() {
  const engine = React.useContext(AutoFormEngineContext);
  if (!(engine !== null && Boolean(engine))) {
    throw new Error('AutoForm engine controls must be used inside an AutoForm engine provider.');
  }
  return engine;
}

export function errorMessage(value: unknown) {
  if (typeof value === 'string') {
    return value;
  }
  if (value instanceof Error) {
    return value.message;
  }
  const message: unknown = value !== null && typeof value === 'object' ? Reflect.get(value, 'message') : undefined;
  return typeof message === 'string' ? message : undefined;
}

export function errorMessages(values: unknown[]) {
  return values.flatMap((value) => {
    const message = errorMessage(value);
    return message !== undefined && message !== '' ? [message] : [];
  });
}

export function useDirtyStateNotification(isDirty: boolean, onDirtyChange: ((isDirty: boolean) => void) | undefined) {
  const callbackRef = React.useRef(onDirtyChange);
  const lastNotificationRef = React.useRef<boolean | undefined>(undefined);

  React.useEffect(() => {
    callbackRef.current = onDirtyChange;
  }, [onDirtyChange]);

  const notifyDirtyChange = React.useCallback((nextIsDirty: boolean) => {
    if (lastNotificationRef.current === nextIsDirty) {
      return;
    }
    lastNotificationRef.current = nextIsDirty;
    callbackRef.current?.(nextIsDirty);
  }, []);

  React.useEffect(() => {
    if (lastNotificationRef.current !== isDirty) {
      lastNotificationRef.current = isDirty;
      callbackRef.current?.(isDirty);
    }
  }, [isDirty]);

  return notifyDirtyChange;
}
