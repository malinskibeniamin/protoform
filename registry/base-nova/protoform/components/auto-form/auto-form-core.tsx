'use client';

import { isMessage } from '@bufbuild/protobuf';
import React from 'react';
import type { ProtoformMessageFormatter } from '@/registry/base-nova/protoform/lib/core/messages';
import { formatProtoformMessage } from '@/registry/base-nova/protoform/lib/core/messages';
import { createUpdateMask } from '@/registry/base-nova/protoform/lib/protobuf-provider/field-mask';
import {
  formValuesToProto,
  getProtoMessageUiConfig,
  isProtoMessageDescriptor,
  isProtoProvider,
  PROTO_FORM_ROOT_ERROR_KEY,
  preserveProtoMessageSource,
} from '@/registry/base-nova/protoform/lib/protobuf-provider/provider';
import type { AutoFormDiagnostic } from './configuration';
import { inspectAutoFormConfiguration } from './configuration';
import type { AutoFormEngine } from './engine';
import {
  ArrayElementWrapper,
  ArrayWrapper,
  ErrorMessage,
  FieldWrapper,
  Form,
  ObjectWrapper,
  SubmitButton,
} from './field-wrapper';
import { AutoFormFieldComponentRegistry } from './fields';
import { deriveSimpleFields } from './helpers';
import { AutoFormAppearanceProvider } from './layout-context';
import { AutoFormModeShell } from './mode-shell';
import { resolveProtoSourceMessage } from './proto/conversion';
import { AutoFormFields } from './renderers';
import { OneofWrapper } from './renderers/oneof';
import { AutoFormRuntimeProvider } from './runtime-provider';
import type { ValidatedFormValues } from './schema';
import {
  mergeFieldOverrides,
  normalizeProtoInitialValues,
  normalizeSchemaValidation,
  protoConversionOptionsFromFieldConfig,
  resolveSchema,
} from './schema';
import { AutoFormStepPanel, fieldsForStep, initialStepIndex, validateSteps } from './stepper';
import { buildAutoFormTestId, resolveAutoFormTestIdPrefix } from './test-ids';
import type {
  AutoFormMode,
  AutoFormProps,
  AutoFormStepperConfig,
  AutoFormSubmitContext,
  ResolvedSchema,
} from './types';
import type { ProtoformUIComponentMap } from './ui-component-map';
import { Alert, AlertDescription, AlertTitle, Heading, ProtoformUIProvider, Text } from './ui-components';
import { normalizeModes, resolveInitialMode } from './utils/modes';

const DEFAULT_FORM_PROPS = {};

const noopOnSubmit = async () => undefined;

const ShadcnUIComponents = {
  ArrayElementWrapper,
  ArrayWrapper,
  ErrorMessage,
  FieldWrapper,
  Form,
  ObjectWrapper,
  OneofWrapper,
  SubmitButton,
};

export const ShadcnAutoFormFieldComponents = AutoFormFieldComponentRegistry;

export type AutoFormEngineRender = (props: {
  children: (engine: AutoFormEngine) => React.ReactNode;
  defaultValues: Record<string, unknown>;
  parsedSchema: ResolvedSchema['parsedSchema'];
  validateSchema: (values: Record<string, unknown>, signal: AbortSignal) => Promise<ValidatedFormValues>;
  values?: Record<string, unknown> | undefined;
}) => React.ReactNode;

export interface AutoFormFormRenderProps {
  children: React.ReactNode;
  FormComponent: React.ComponentType<React.ComponentProps<'form'> & { testId?: string | undefined }>;
  formProps: React.ComponentProps<'form'> & { testId?: string | undefined };
  onSubmit: (values: Record<string, unknown>) => Promise<boolean>;
}

export type AutoFormCoreProps<
  T extends Record<string, unknown>,
  TNativeForm,
  TCustomFieldType extends string = never,
> = Omit<AutoFormProps<T, TNativeForm, never, never, TCustomFieldType>, 'components' | 'formOptions' | 'resolver'> & {
  components: ProtoformUIComponentMap;
  renderEngine: AutoFormEngineRender;
  renderForm?: ((props: AutoFormFormRenderProps) => React.ReactNode) | undefined;
};

function renderModeContent({
  fields,
  testIdPrefix,
  withSubmit,
  children,
  SubmitButtonComponent,
  stepper,
  currentStepIndex,
  onStepBack,
  onStepContinue,
  isAdvancing,
  isSubmitting,
  submitLabel,
  submittingLabel,
}: {
  fields: ReturnType<typeof mergeFieldOverrides>;
  testIdPrefix: string;
  withSubmit: boolean;
  children: React.ReactNode;
  SubmitButtonComponent: React.ComponentType<{
    children: React.ReactNode;
    disabled?: boolean | undefined;
    testId?: string | undefined;
  }>;
  stepper?: AutoFormStepperConfig | undefined;
  currentStepIndex: number;
  onStepBack: () => void;
  onStepContinue: (fields: ReturnType<typeof mergeFieldOverrides>) => void | Promise<void>;
  isAdvancing: boolean;
  isSubmitting: boolean;
  submitLabel: string;
  submittingLabel: string;
}) {
  const submitContent = isSubmitting ? submittingLabel : submitLabel;
  if (stepper) {
    const step = stepper.steps[currentStepIndex];
    if (!step) {
      return null;
    }
    const stepFields = fieldsForStep(fields, stepper.steps, step.id);
    return (
      <AutoFormStepPanel
        currentIndex={currentStepIndex}
        isAdvancing={isAdvancing}
        onBack={onStepBack}
        onContinue={() => onStepContinue(stepFields)}
        orientation={stepper.orientation ?? 'horizontal'}
        step={step}
        steps={stepper.steps}
        submit={
          withSubmit ? (
            <SubmitButtonComponent disabled={isSubmitting} testId={buildAutoFormTestId(testIdPrefix, 'submit')}>
              {submitContent}
            </SubmitButtonComponent>
          ) : null
        }
      >
        <AutoFormFields fields={stepFields}>{children}</AutoFormFields>
      </AutoFormStepPanel>
    );
  }

  return (
    <>
      <AutoFormFields fields={fields}>{children}</AutoFormFields>
      {withSubmit ? (
        <div className="flex items-center justify-end border-t border-border/60 pt-5" data-slot="auto-form-actions">
          <SubmitButtonComponent disabled={isSubmitting} testId={buildAutoFormTestId(testIdPrefix, 'submit')}>
            {submitContent}
          </SubmitButtonComponent>
        </div>
      ) : null}
    </>
  );
}

type AutoFormContentProps<T extends Record<string, unknown>, TNativeForm, TCustomFieldType extends string> = Omit<
  AutoFormCoreProps<T, TNativeForm, TCustomFieldType>,
  'defaultValues' | 'renderEngine' | 'schema' | 'values'
> & {
  engine: AutoFormEngine;
  resolvedSchema: ResolvedSchema;
};

function useAutoFormMode(modes: AutoFormMode[] | undefined, defaultMode: AutoFormMode | undefined) {
  const availableModes = normalizeModes(modes);
  const preferredMode = resolveInitialMode(availableModes, defaultMode);
  const [mode, setMode] = React.useState<AutoFormMode>(preferredMode);
  const [modeSyncedFor, setModeSyncedFor] = React.useState(defaultMode);

  if (!availableModes.includes(mode)) {
    setMode(preferredMode);
    setModeSyncedFor(defaultMode);
  } else if (modeSyncedFor !== defaultMode) {
    setModeSyncedFor(defaultMode);
    if (defaultMode && availableModes.includes(defaultMode)) {
      setMode(defaultMode);
    }
  }

  return { availableModes, mode, setMode };
}

function AutoFormContent<T extends Record<string, unknown>, TNativeForm, TCustomFieldType extends string>({
  engine,
  resolvedSchema,
  testId,
  onSubmit = noopOnSubmit,
  children,
  uiComponents,
  formComponents,
  withSubmit = false,
  onFormInit,
  formProps = DEFAULT_FORM_PROPS,
  fieldConfig: fieldConfigOverrides,
  modes,
  defaultMode,
  showSummary = false,
  renderSummary,
  fieldRegistry,
  formatMessage,
  dataProviders,
  deprecatedFields = 'show',
  classifyField,
  payloadSchema,
  payloadBuilder,
  payloadParser,
  onFieldChange,
  renderRootHeader,
  rootHeader = 'auto',
  stepper,
  validationMode = 'submit',
  revalidationMode = 'change',
  appearance,
  renderForm,
}: AutoFormContentProps<T, TNativeForm, TCustomFieldType>) {
  const testIdPrefix = resolveAutoFormTestIdPrefix(testId);
  const submitControllerRef = React.useRef<AbortController | undefined>(undefined);
  const submissionInFlightRef = React.useRef(false);
  const validationControllerRef = React.useRef<AbortController | undefined>(undefined);
  const initializedFormRef = React.useRef<unknown>(undefined);
  const advancedFields = mergeFieldOverrides(resolvedSchema.parsedSchema.fields, fieldConfigOverrides);
  const simpleFields = deriveSimpleFields(advancedFields, classifyField);
  const protoMessageUi = resolvedSchema.protoDesc ? getProtoMessageUiConfig(resolvedSchema.protoDesc) : undefined;
  const rootHeaderMetadata = {
    description: protoMessageUi?.description,
    title: protoMessageUi?.title,
  };
  const mergedUiComponents = { ...ShadcnUIComponents, ...uiComponents };
  const mergedFormComponents = { ...ShadcnAutoFormFieldComponents, ...formComponents };
  const conversionOptions = protoConversionOptionsFromFieldConfig(fieldConfigOverrides);
  const { availableModes, mode, setMode } = useAutoFormMode(modes, defaultMode);
  const [currentStepIndex, setCurrentStepIndex] = React.useState(() =>
    stepper ? initialStepIndex(stepper.steps, stepper.defaultStep) : 0
  );
  const previousStepIndexRef = React.useRef(currentStepIndex);
  const [isAdvancing, setIsAdvancing] = React.useState(false);
  const previousLifecycleValuesRef = React.useRef(engine.values);
  const hasSubmittedRef = React.useRef(false);
  const submitLabel = formatProtoformMessage(formatMessage, 'auto_form.submit', {}, 'Submit');
  const submittingLabel = formatProtoformMessage(formatMessage, 'auto_form.submitting', {}, 'Submitting…');

  if (stepper) {
    validateSteps(stepper.steps, stepper.defaultStep);
  }

  React.useEffect(() => {
    if (initializedFormRef.current !== engine.nativeForm) {
      initializedFormRef.current = engine.nativeForm;
      onFormInit?.(engine.nativeForm as TNativeForm);
    }
  }, [engine.nativeForm, onFormInit]);

  React.useEffect(function abortAsyncWorkOnUnmount() {
    return () => {
      submitControllerRef.current?.abort();
      validationControllerRef.current?.abort();
    };
  }, []);

  async function validateWithProvider(submittedValues: Record<string, unknown>, signal: AbortSignal) {
    try {
      return normalizeSchemaValidation(await resolvedSchema.provider.validateSchema(submittedValues, { signal }));
    } catch (error) {
      const result: ValidatedFormValues = {
        errors: [
          {
            message: error instanceof Error ? error.message : 'Failed to validate form values.',
            path: [],
          },
        ],
        success: false,
      };
      return result;
    }
  }

  function activeValidationMode() {
    return hasSubmittedRef.current ? revalidationMode : validationMode;
  }

  function beginSubmit() {
    submitControllerRef.current?.abort();
    validationControllerRef.current?.abort();
    const controller = new AbortController();
    submitControllerRef.current = controller;
    return controller;
  }

  function beginValidation() {
    validationControllerRef.current?.abort();
    const controller = new AbortController();
    validationControllerRef.current = controller;
    return controller;
  }

  async function runLifecycleValidation(valuesToValidate: Record<string, unknown>) {
    if (engine.validatesSchema) {
      return;
    }
    const controller = beginValidation();
    const result = await validateWithProvider(valuesToValidate, controller.signal);
    if (controller.signal.aborted) {
      return;
    }
    engine.setValidationErrors(result.success ? [] : result.errors);
  }

  const runLifecycleValidationEffect = React.useEffectEvent(runLifecycleValidation);

  React.useEffect(() => {
    if (previousLifecycleValuesRef.current === engine.values) {
      return;
    }
    previousLifecycleValuesRef.current = engine.values;
    const lifecycleMode = hasSubmittedRef.current ? revalidationMode : validationMode;
    if (lifecycleMode === 'change') {
      runLifecycleValidationEffect(engine.values).catch((error: unknown) => {
        engine.setRootError(error instanceof Error ? error.message : 'Validation failed.');
      });
    }
  }, [engine.setRootError, engine.values, revalidationMode, validationMode]);

  function routeToFirstStepError() {
    if (!stepper) {
      return;
    }
    const targetStepIndex = stepper.steps.findIndex((step) =>
      fieldsForStep(advancedFields, stepper.steps, step.id).some((field) => engine.getFieldInvalid(field.key))
    );
    if (targetStepIndex === -1) {
      return;
    }
    if (targetStepIndex !== currentStepIndex) {
      setCurrentStepIndex(targetStepIndex);
      return;
    }
    const [targetStep] = stepper.steps.slice(targetStepIndex, targetStepIndex + 1);
    const firstErrorField = fieldsForStep(advancedFields, stepper.steps, targetStep?.id ?? '').find((field) =>
      engine.getFieldInvalid(field.key)
    );
    if (firstErrorField !== undefined) {
      engine.focus(firstErrorField.key);
    }
  }

  function getSubmitContext(signal: AbortSignal) {
    const context: AutoFormSubmitContext = {
      form: engine,
      signal,
      updateMask: resolvedSchema.protoDesc
        ? createUpdateMask(resolvedSchema.protoDesc, engine.dirtyFields, engine.getValues(), engine.defaultValues)
        : undefined,
    };
    return context;
  }

  async function submitValidatedValues(values: T, controller: AbortController) {
    try {
      const context = getSubmitContext(controller.signal);
      await engine.runNativeSubmit?.();
      if (controller.signal.aborted) {
        return false;
      }
      const validatedProtoMessage = resolvedSchema.protoDesc
        ? resolveProtoSourceMessage(resolvedSchema.protoDesc, values)
        : undefined;
      let submittedValues: unknown = values;
      if (resolvedSchema.protoDesc) {
        const sourceMessage = isMessage(resolvedSchema.protoSource, resolvedSchema.protoDesc)
          ? resolvedSchema.protoSource
          : undefined;
        submittedValues =
          validatedProtoMessage === undefined
            ? formValuesToProto(resolvedSchema.protoDesc, values, sourceMessage, conversionOptions)
            : preserveProtoMessageSource(resolvedSchema.protoDesc, validatedProtoMessage, sourceMessage);
      }
      await onSubmit(submittedValues as T, engine.nativeForm as TNativeForm, context);
      if (!controller.signal.aborted) {
        routeToFirstStepError();
      }
      return !controller.signal.aborted;
    } catch (error) {
      if (!controller.signal.aborted) {
        engine.setRootError(error instanceof Error ? error.message : 'Submission failed.');
      }
      return false;
    }
  }

  async function handleSubmit(submittedValues: Record<string, unknown>) {
    if (submissionInFlightRef.current) {
      return false;
    }
    submissionInFlightRef.current = true;
    return await runSubmission(submittedValues).finally(() => {
      submissionInFlightRef.current = false;
    });
  }

  async function runSubmission(submittedValues: Record<string, unknown>) {
    hasSubmittedRef.current = true;
    const controller = beginSubmit();
    engine.clearErrors(['root', PROTO_FORM_ROOT_ERROR_KEY]);

    if (engine.validatesSchema) {
      return await submitValidatedValues(submittedValues as T, controller);
    }

    const validationResult = await validateWithProvider(submittedValues, controller.signal);
    if (controller.signal.aborted) {
      return false;
    }
    if (!validationResult.success) {
      engine.setValidationErrors(validationResult.errors);
      routeToFirstStepError();
      return false;
    }
    return await submitValidatedValues(validationResult.data as T, controller);
  }

  function handleStepBack() {
    validationControllerRef.current?.abort();
    setIsAdvancing(false);
    setCurrentStepIndex((index) => Math.max(0, index - 1));
  }

  async function validateStepAndAdvance(fieldNames: string[], controller: AbortController) {
    if (!stepper) {
      return;
    }
    const nativeValid = await engine.trigger(engine.validatesSchema ? undefined : fieldNames);
    if (controller.signal.aborted) {
      return;
    }

    if (engine.validatesSchema) {
      if (nativeValid) {
        setCurrentStepIndex((index) => Math.min(stepper.steps.length - 1, index + 1));
      } else {
        const firstInvalid = fieldNames.find(engine.getFieldInvalid);
        if (firstInvalid !== undefined && firstInvalid !== '') {
          engine.focus(firstInvalid);
        }
      }
      return;
    }

    const validationResult = await validateWithProvider(engine.getValues(), controller.signal);
    if (controller.signal.aborted) {
      return;
    }
    const currentFields = new Set(fieldNames);
    const currentErrors = validationResult.success
      ? []
      : validationResult.errors.filter((error) => {
          const [root] = error.path;
          return error.path.length === 0 || (typeof root === 'string' && currentFields.has(root));
        });
    if (currentErrors.length > 0) {
      engine.setValidationErrors(currentErrors);
      const firstFieldError = currentErrors.find((error) => error.path.length > 0);
      if (firstFieldError !== undefined) {
        engine.focus(firstFieldError.path.join('.'));
      }
      return;
    }
    if (nativeValid) {
      setCurrentStepIndex((index) => Math.min(stepper.steps.length - 1, index + 1));
    }
  }

  function finishStepAdvance(controller: AbortController) {
    if (validationControllerRef.current === controller && !controller.signal.aborted) {
      setIsAdvancing(false);
    }
  }

  async function handleStepContinue(stepFields: ReturnType<typeof mergeFieldOverrides>) {
    if (!stepper || isAdvancing === true) {
      return;
    }
    setIsAdvancing(true);
    const controller = beginValidation();
    const fieldNames = stepFields.map((field) => field.key);
    engine.clearErrors([...fieldNames, 'root', PROTO_FORM_ROOT_ERROR_KEY]);

    try {
      await validateStepAndAdvance(fieldNames, controller);
    } catch (error) {
      finishStepAdvance(controller);
      throw error;
    }
    finishStepAdvance(controller);
  }

  React.useEffect(() => {
    if (!stepper) {
      return;
    }
    const fieldErrorKeys = Object.keys(engine.errors);
    if (fieldErrorKeys.length === 0) {
      return;
    }
    const targetStepIndex = stepper.steps.findIndex((step) => {
      const stepFieldKeys = new Set(fieldsForStep(advancedFields, stepper.steps, step.id).map((field) => field.key));
      return fieldErrorKeys.some((key) => stepFieldKeys.has(key));
    });
    if (targetStepIndex !== -1 && targetStepIndex !== currentStepIndex) {
      setCurrentStepIndex(targetStepIndex);
    }
  }, [advancedFields, currentStepIndex, engine.errors, stepper]);

  React.useEffect(() => {
    if (!stepper || previousStepIndexRef.current === currentStepIndex) {
      return;
    }
    previousStepIndexRef.current = currentStepIndex;
    const step = stepper.steps[currentStepIndex];
    const firstField = step ? fieldsForStep(advancedFields, stepper.steps, step.id)[0] : undefined;
    if (firstField) {
      engine.focus(firstField.key);
    }
  }, [advancedFields, currentStepIndex, engine, stepper]);

  function renderFormForMode(targetMode: Exclude<AutoFormMode, 'json'>) {
    return renderModeContent({
      children,
      currentStepIndex,
      fields: targetMode === 'simple' ? simpleFields : advancedFields,
      isAdvancing,
      isSubmitting: engine.isSubmitting,
      onStepBack: handleStepBack,
      onStepContinue: handleStepContinue,
      SubmitButtonComponent: mergedUiComponents.SubmitButton as React.ComponentType<{
        children: React.ReactNode;
        disabled?: boolean | undefined;
        testId?: string | undefined;
      }>,
      stepper,
      submitLabel,
      submittingLabel,
      testIdPrefix,
      withSubmit,
    });
  }

  const formOnBlurCapture =
    typeof Reflect.get(formProps, 'onBlurCapture') === 'function'
      ? (Reflect.get(formProps, 'onBlurCapture') as React.FocusEventHandler<HTMLFormElement>)
      : undefined;

  function renderFormContent(content: React.ReactNode) {
    const elementProps = {
      ...formProps,
      onBlurCapture: (event: React.FocusEvent<HTMLFormElement>) => {
        formOnBlurCapture?.(event);
        if (activeValidationMode() === 'blur') {
          runLifecycleValidation(engine.getValues()).catch((error: unknown) => {
            engine.setRootError(error instanceof Error ? error.message : 'Validation failed.');
          });
        }
      },
      testId: testIdPrefix,
    };
    if (renderForm) {
      return renderForm({
        children: content,
        FormComponent: mergedUiComponents.Form,
        formProps: elementProps,
        onSubmit: handleSubmit,
      });
    }
    return (
      <mergedUiComponents.Form
        {...elementProps}
        onSubmit={engine.handleSubmit(async (submittedValues) => {
          await handleSubmit(submittedValues);
        })}
      >
        {content}
      </mergedUiComponents.Form>
    );
  }

  const hasRootTitle = Boolean(rootHeaderMetadata.title);
  const hasRootDescription = Boolean(rootHeaderMetadata.description);
  const hasRootError = Boolean(engine.rootError);

  let rootHeaderContent: React.ReactNode = null;
  if (rootHeader !== 'hidden') {
    if (renderRootHeader) {
      rootHeaderContent = renderRootHeader(rootHeaderMetadata);
    } else if (hasRootTitle || hasRootDescription) {
      rootHeaderContent = (
        <header className="space-y-1 border-b border-border/60 pb-4" data-testid={`${testIdPrefix}-root-header`}>
          {hasRootTitle ? <Heading level={2}>{rootHeaderMetadata.title}</Heading> : null}
          {hasRootDescription ? (
            <Text className="text-muted-foreground" variant="small">
              {rootHeaderMetadata.description}
            </Text>
          ) : null}
        </header>
      );
    }
  }

  return (
    <AutoFormAppearanceProvider appearance={appearance}>
      <AutoFormRuntimeProvider<TNativeForm>
        advancedFields={advancedFields}
        conversionOptions={conversionOptions}
        dataProviders={dataProviders}
        deprecatedFields={deprecatedFields}
        fieldRegistry={fieldRegistry}
        formatMessage={formatMessage}
        formComponents={mergedFormComponents}
        mode={mode}
        onFieldChange={onFieldChange}
        payloadBuilder={payloadBuilder}
        payloadParser={payloadParser}
        payloadSchema={payloadSchema}
        renderContent={(bag) =>
          renderFormContent(
            <>
              {hasRootError ? (
                <Alert variant="destructive">
                  <AlertTitle>
                    {formatProtoformMessage(formatMessage, 'auto_form.validation_failed', {}, 'Form validation failed')}
                  </AlertTitle>
                  <AlertDescription className="whitespace-pre-wrap">{engine.rootError}</AlertDescription>
                </Alert>
              ) : null}

              {rootHeaderContent}

              <AutoFormModeShell
                bestEffort={bag.payloadState.bestEffort}
                jsonEditorError={bag.jsonEditorError}
                jsonText={bag.jsonEditorText}
                mode={mode}
                modes={availableModes}
                onFormatJson={bag.handleFormatJson}
                onJsonTextChange={bag.handleJsonTextChange}
                onModeChange={setMode}
                onResetJson={bag.handleResetJson}
                payload={bag.payloadState.payload}
                renderFormMode={renderFormForMode}
                renderSummary={renderSummary}
                showSummary={showSummary && (!stepper || currentStepIndex === stepper.steps.length - 1)}
                summaryContext={bag.summaryContext}
                testIdPrefix={testIdPrefix}
              />
            </>
          )
        }
        resolvedSchema={resolvedSchema}
        simpleFields={simpleFields}
        testIdPrefix={testIdPrefix}
        uiComponents={mergedUiComponents}
      >
        {null}
      </AutoFormRuntimeProvider>
    </AutoFormAppearanceProvider>
  );
}

function AutoFormCoreInner<T extends Record<string, unknown>, TNativeForm, TCustomFieldType extends string>({
  schema,
  defaultValues,
  values,
  renderEngine,
  ...props
}: AutoFormCoreProps<T, TNativeForm, TCustomFieldType>) {
  const conversionOptions = protoConversionOptionsFromFieldConfig(props.fieldConfig);
  let protoDescriptor = isProtoMessageDescriptor(schema) ? schema : undefined;
  if (!protoDescriptor && isProtoProvider(schema)) {
    protoDescriptor = schema.getMessageDescriptor();
  }
  const protoSource = protoDescriptor ? resolveProtoSourceMessage(protoDescriptor, values, defaultValues) : undefined;
  const resolvedSchema = resolveSchema(schema, conversionOptions, protoSource);
  const providerDefaults = resolvedSchema.provider.getDefaultValues();
  const initialDefaultValues =
    resolvedSchema.isProto && resolvedSchema.protoDesc
      ? {
          ...providerDefaults,
          ...normalizeProtoInitialValues(resolvedSchema.protoDesc, defaultValues),
        }
      : { ...providerDefaults, ...defaultValues };
  let controlledValues = values;
  if (values && resolvedSchema.isProto && resolvedSchema.protoDesc) {
    controlledValues = normalizeProtoInitialValues(resolvedSchema.protoDesc, values);
  }

  return renderEngine({
    children: (engine) => (
      <AutoFormContent<T, TNativeForm, TCustomFieldType> {...props} engine={engine} resolvedSchema={resolvedSchema} />
    ),
    defaultValues: initialDefaultValues,
    parsedSchema: resolvedSchema.parsedSchema,
    validateSchema: async (submittedValues, signal) => {
      try {
        return normalizeSchemaValidation(await resolvedSchema.provider.validateSchema(submittedValues, { signal }));
      } catch (error) {
        return {
          errors: [
            {
              message: error instanceof Error ? error.message : 'Failed to validate form values.',
              path: [],
            },
          ],
          success: false,
        };
      }
    },
    values: controlledValues,
  });
}

interface AutoFormErrorBoundaryState {
  components: ProtoformUIComponentMap;
  error: Error | null;
  resetKey: unknown;
}

interface AutoFormErrorBoundaryProps {
  children: React.ReactNode;
  components: ProtoformUIComponentMap;
  configurationDiagnostics: readonly AutoFormDiagnostic[];
  formatMessage?: ProtoformMessageFormatter | undefined;
  onDiagnostic?: ((diagnostic: AutoFormDiagnostic) => void) | undefined;
  resetKey: unknown;
}

class AutoFormErrorBoundary extends React.Component<AutoFormErrorBoundaryProps, AutoFormErrorBoundaryState> {
  private emittedDiagnosticKeys = new Set<string>();

  constructor(props: AutoFormErrorBoundaryProps) {
    super(props);
    this.state = { components: props.components, error: null, resetKey: props.resetKey };
  }

  static getDerivedStateFromError(error: Error) {
    const state: Partial<AutoFormErrorBoundaryState> = { error };
    return state;
  }

  override componentDidMount() {
    this.reportConfigurationDiagnostics();
  }

  override componentDidCatch(error: Error) {
    this.props.onDiagnostic?.({
      cause: error,
      code: 'render-error',
      fieldPath: '$',
      message: error.message,
      severity: 'error',
    });
  }

  override componentDidUpdate() {
    this.reportConfigurationDiagnostics();
  }

  static getDerivedStateFromProps(
    props: { components: ProtoformUIComponentMap; resetKey: unknown },
    state: AutoFormErrorBoundaryState
  ) {
    const nextState: AutoFormErrorBoundaryState | null =
      props.resetKey === state.resetKey && props.components === state.components
        ? null
        : { components: props.components, error: null, resetKey: props.resetKey };
    return nextState;
  }

  private reportConfigurationDiagnostics() {
    if (!this.props.onDiagnostic) {
      this.emittedDiagnosticKeys.clear();
      return;
    }

    const activeKeys = new Set<string>();
    for (const diagnostic of this.props.configurationDiagnostics) {
      const key = `${diagnostic.code}:${diagnostic.fieldPath}:${diagnostic.message}`;
      activeKeys.add(key);
      if (!this.emittedDiagnosticKeys.has(key)) {
        this.props.onDiagnostic(diagnostic);
      }
    }
    this.emittedDiagnosticKeys = activeKeys;
  }

  override render() {
    if (this.state.error) {
      const title = formatProtoformMessage(
        this.props.formatMessage,
        'auto_form.render_failed',
        {},
        'AutoForm failed to render'
      );
      if (
        !(this.props.components.Alert && this.props.components.AlertTitle && this.props.components.AlertDescription)
      ) {
        return (
          <div role="alert">
            <p>{title}</p>
            <p>{this.state.error.message}</p>
          </div>
        );
      }
      return (
        <Alert variant="destructive">
          <AlertTitle>{title}</AlertTitle>
          <AlertDescription className="whitespace-pre-wrap">{this.state.error.message}</AlertDescription>
        </Alert>
      );
    }
    return this.props.children;
  }
}

export function AutoFormCore<T extends Record<string, unknown>, TNativeForm, TCustomFieldType extends string = never>(
  props: AutoFormCoreProps<T, TNativeForm, TCustomFieldType>
) {
  const configurationDiagnostics = props.onDiagnostic
    ? inspectAutoFormConfiguration<T, TCustomFieldType>({
        ...(props.dataProviders ? { dataProviders: props.dataProviders } : {}),
        ...(props.fieldConfig ? { fieldConfig: props.fieldConfig } : {}),
        ...(props.fieldRegistry ? { fieldRegistry: props.fieldRegistry } : {}),
        schema: props.schema,
        ...(props.stepper ? { stepper: props.stepper } : {}),
      }).map(({ path, ...diagnostic }) => ({ ...diagnostic, fieldPath: path }))
    : [];

  return (
    <ProtoformUIProvider components={props.components}>
      <AutoFormErrorBoundary
        components={props.components}
        configurationDiagnostics={configurationDiagnostics}
        formatMessage={props.formatMessage}
        onDiagnostic={props.onDiagnostic}
        resetKey={props.schema}
      >
        <AutoFormCoreInner {...props} />
      </AutoFormErrorBoundary>
    </ProtoformUIProvider>
  );
}
