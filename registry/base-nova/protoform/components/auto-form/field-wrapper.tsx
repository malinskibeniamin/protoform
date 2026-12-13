'use client';

import { AlertCircle, ChevronDown, CircleHelp, ExternalLink, PlusIcon, TrashIcon } from 'lucide-react';
import React from 'react';
import { cn } from '@/registry/base-nova/protoform/lib/utils';
import { useAutoFormRuntimeContext } from './context';
import type { ArrayElementWrapperProps, ArrayWrapperProps, FieldWrapperProps, ObjectWrapperProps } from './core-types';
import { formSpacing } from './form-spacing';
import { getFieldDescriptionText, getFieldDocsUrl, getFieldHelpText, getFieldUiConfig } from './helpers';
import type { ResolvedAutoFormAppearance } from './layout-context';
import { FormDepthProvider, headingLevelForDepth, useAutoFormAppearance, useFormDepth } from './layout-context';
import { getAutoFormFieldTestId } from './test-ids';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  AutoFormErrorDescriptionContext,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  Heading,
  Text,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from './ui-components';

const REGEX_ERROR_PATTERN = /regex pattern\s*`[^`]+`/u;

export const Form = React.forwardRef<HTMLFormElement, React.ComponentProps<'form'> & { testId?: string | undefined }>(
  ({ children, testId, className, ...props }, ref) => (
    <form className={cn('@container/autoform', formSpacing.form, className)} data-testid={testId} ref={ref} {...props}>
      <FormDepthProvider depth={0}>{children}</FormDepthProvider>
    </form>
  )
);
Form.displayName = 'Form';

export const ArrayElementWrapper: React.FC<
  ArrayElementWrapperProps & {
    removeButtonAriaLabel?: string;
    testId?: string;
    removeButtonTestId?: string;
  }
> = ({ children, index, onRemove, removeButtonAriaLabel = 'Remove item', removeButtonTestId, testId }) => {
  const isSeparated = useAutoFormAppearance().arrayItems === 'separated';
  return (
    <div
      className={
        isSeparated
          ? cn('relative', index > 0 && formSpacing.arrayItemSeparator)
          : 'relative rounded-xl border border-border/70 bg-card p-2 text-card-foreground shadow-xs @min-[40rem]/collection:p-5'
      }
      data-slot="array-item"
      data-testid={testId}
    >
      <Button
        aria-label={removeButtonAriaLabel}
        className={cn(
          'mb-2 ml-auto flex @min-[40rem]/collection:absolute @min-[40rem]/collection:mb-0',
          isSeparated ? cn('right-0', index > 0 ? 'top-4' : 'top-0') : 'top-3 right-3'
        )}
        onClick={onRemove}
        size="icon-sm"
        testId={removeButtonTestId}
        type="button"
        variant="ghost"
      >
        <TrashIcon className="size-4" />
      </Button>
      <div className={cn('min-w-0', isSeparated ? '@min-[40rem]/collection:pr-10' : '@min-[40rem]/collection:pr-8')}>
        {children}
      </div>
    </div>
  );
};

export const ArrayWrapper: React.FC<
  ArrayWrapperProps & {
    addButtonLabel?: string;
    addButtonTestId?: string;
    testId?: string;
  }
> = ({ label, children, onAddItem, addButtonLabel, addButtonTestId, testId }) => (
  <div className={cn('@container/collection', formSpacing.field)} data-testid={testId}>
    {children}
    <Button onClick={onAddItem} size="sm" testId={addButtonTestId} type="button" variant="outline">
      <PlusIcon className="size-4" />
      {addButtonLabel ?? (label ? `Add ${String(label)}` : 'Add item')}
    </Button>
  </div>
);

export const ErrorMessage: React.FC<{ error: string }> = ({ error }) => (
  <Alert variant="destructive">
    <AlertCircle className="size-4" />
    <AlertTitle>AutoForm error</AlertTitle>
    <AlertDescription>{error}</AlertDescription>
  </Alert>
);

function augmentError(error: FieldWrapperProps['error'], field: FieldWrapperProps['field']) {
  if (!(typeof error === 'string' && REGEX_ERROR_PATTERN.test(error))) {
    return error;
  }
  const uiConfig = getFieldUiConfig(field);
  if (uiConfig.example !== undefined && uiConfig.example !== '') {
    return `${error}\nExample: ${uiConfig.example}`;
  }
  return error;
}

function FieldErrorContent({ error }: { error: FieldWrapperProps['error'] }) {
  const messages = typeof error === 'string' ? [...new Set(error.split('\n'))] : [];
  if (messages.length <= 1) {
    return error;
  }
  return (
    <ul className="ml-4 list-disc">
      {messages.map((message) => (
        <li key={message}>{message}</li>
      ))}
    </ul>
  );
}

function FieldFeedback({
  field,
  error,
  errorId,
  id,
  helpLabel,
  isCompact,
  testIdPrefix,
}: {
  field: FieldWrapperProps['field'];
  error: FieldWrapperProps['error'];
  errorId: string;
  id: string;
  helpLabel: string;
  isCompact: boolean;
  testIdPrefix: ReturnType<typeof useAutoFormRuntimeContext>['testIdPrefix'];
}) {
  const helpText = isCompact ? undefined : getFieldDescriptionText(field);
  const docsUrl = isCompact ? undefined : getFieldDocsUrl(field);
  const hasHelpText = Boolean(helpText);
  const hasDocsUrl = Boolean(docsUrl);
  if (error) {
    return (
      <div id={errorId}>
        <FieldError testId={getAutoFormFieldTestId(testIdPrefix, id, 'error')}>
          <FieldErrorContent error={error} />
        </FieldError>
      </div>
    );
  }
  if ((hasHelpText || hasDocsUrl) && !isCompact) {
    return (
      <FieldDescription testId={getAutoFormFieldTestId(testIdPrefix, id, 'description')}>
        {hasHelpText ? <span>{helpText}</span> : null}
        {hasDocsUrl ? (
          <>
            {hasHelpText ? ' ' : null}
            <a
              className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
              data-testid={getAutoFormFieldTestId(testIdPrefix, id, 'docs-link')}
              href={docsUrl}
              rel="noreferrer"
              target="_blank"
            >
              View {helpLabel} documentation
              <ExternalLink aria-hidden className="size-3" />
            </a>
          </>
        ) : null}
      </FieldDescription>
    );
  }

  return null;
}

function getWrapperLabels(field: FieldWrapperProps['field'], label: FieldWrapperProps['label']) {
  const hasVisibleLabel = !(typeof label === 'string' && label.trim().length === 0);
  const fallbackLabel =
    typeof field.fieldConfig?.label === 'string' && field.fieldConfig.label.trim().length > 0
      ? field.fieldConfig.label
      : field.key;
  const helpLabel = typeof label === 'string' && label.trim().length > 0 ? label : fallbackLabel;
  const displayedLabel: React.ReactNode = hasVisibleLabel ? label : fallbackLabel;
  return { hasVisibleLabel, helpLabel, displayedLabel };
}

function getCollectionAccessibility({
  field,
  isCompact,
  error,
  errorId,
  labelId,
}: {
  field: FieldWrapperProps['field'];
  isCompact: boolean;
  error: FieldWrapperProps['error'];
  errorId: string;
  labelId: string;
}) {
  if (field.type !== 'array' && field.type !== 'map') {
    const result: React.AriaAttributes & { role?: 'group' | undefined } = {};
    return result;
  }
  const hasError = Boolean(error);
  const result: React.AriaAttributes & { role?: 'group' | undefined } = {
    'aria-describedby': hasError ? errorId : undefined,
    'aria-invalid': hasError ? true : undefined,
    'aria-labelledby': isCompact ? undefined : labelId,
    role: isCompact ? undefined : 'group',
  };
  return result;
}

export const FieldWrapper: React.FC<FieldWrapperProps> = ({ label, children, id, field, error: rawError }) => {
  const depth = useFormDepth();
  const { testIdPrefix } = useAutoFormRuntimeContext();
  const isCompact = Boolean(field.fieldConfig?.customData?.['compactRow']);
  const tooltipText = isCompact ? '' : getFieldHelpText(field);
  const error = augmentError(rawError, field);
  const errorId = React.useId();
  const labelId = React.useId();
  const collectionAccessibility = getCollectionAccessibility({ field, isCompact, error, errorId, labelId });
  const isDisabled = Boolean(field.fieldConfig?.inputProps?.['disabled']);
  const { hasVisibleLabel, helpLabel, displayedLabel } = getWrapperLabels(field, label);
  const fieldTestId = getAutoFormFieldTestId(testIdPrefix, id);
  const { layout } = useAutoFormAppearance();
  const isSplit = layout === 'split' && depth === 0 && !isCompact;

  const feedback = (
    <AutoFormErrorDescriptionContext.Provider value={error ? errorId : undefined}>
      {children}
      <FieldFeedback
        error={error}
        errorId={errorId}
        field={field}
        helpLabel={helpLabel}
        id={id}
        isCompact={isCompact}
        testIdPrefix={testIdPrefix}
      />
    </AutoFormErrorDescriptionContext.Provider>
  );

  return (
    <Field
      {...collectionAccessibility}
      className={
        isSplit
          ? 'grid items-start gap-x-8 gap-y-2 @min-[32rem]/autoform:grid-cols-[minmax(10rem,0.34fr)_minmax(0,1fr)]'
          : undefined
      }
      data-disabled={isDisabled}
      data-invalid={Boolean(error)}
      data-layout={isSplit ? 'split' : 'stacked'}
      testId={fieldTestId}
    >
      {isCompact ? null : (
        <div className={cn('flex min-w-0 items-center gap-2', isSplit && '@min-[32rem]/autoform:pt-2')}>
          <FieldLabel className={hasVisibleLabel ? 'items-center gap-2' : 'sr-only'} htmlFor={id} id={labelId}>
            <Text as="span" variant="labelStrongSmall">
              {displayedLabel}
            </Text>
            {field.required ? (
              <Text as="span" className="text-destructive" variant="small">
                *
              </Text>
            ) : null}
          </FieldLabel>
          {tooltipText ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  aria-label={`Help for ${helpLabel}`}
                  data-slot="help-trigger"
                  data-testid={getAutoFormFieldTestId(testIdPrefix, id, 'help')}
                  size="icon-xs"
                  type="button"
                  variant="ghost"
                >
                  <CircleHelp className="size-4 text-muted-foreground group-hover/button:text-foreground" />
                </Button>
              </TooltipTrigger>
              <TooltipContent
                className="max-w-sm text-xs text-pretty"
                role="tooltip"
                testId={getAutoFormFieldTestId(testIdPrefix, id, 'help-content')}
              >
                {tooltipText}
              </TooltipContent>
            </Tooltip>
          ) : null}
        </div>
      )}
      {layout === 'stacked' ? feedback : <FieldContent className="min-w-0 gap-2">{feedback}</FieldContent>}
    </Field>
  );
};

function ObjectSectionHeading({
  field,
  label,
  headingLevel,
}: {
  field: ObjectWrapperProps['field'];
  label: ObjectWrapperProps['label'];
  headingLevel: ReturnType<typeof headingLevelForDepth>;
}) {
  const helpText = getFieldDescriptionText(field);
  return (
    <>
      <div className="flex items-center gap-2">
        <Heading className="font-medium" data-slot="section-heading" level={headingLevel}>
          {label}
        </Heading>
        {field.required ? (
          <Text as="span" className="text-destructive" variant="small">
            *
          </Text>
        ) : null}
      </div>
      {helpText !== undefined && helpText !== '' ? (
        <Text className="text-muted-foreground" variant="small">
          {helpText}
        </Text>
      ) : null}
    </>
  );
}

function CollapsibleObjectSection({
  children,
  depth,
  field,
  hasError,
  headingLevel,
  isIndented,
  label,
  showDivider,
  testId,
}: {
  children: React.ReactNode;
  depth: number;
  field: ObjectWrapperProps['field'];
  hasError: boolean | undefined;
  headingLevel: ReturnType<typeof headingLevelForDepth>;
  isIndented: boolean;
  label: ObjectWrapperProps['label'];
  showDivider: boolean;
  testId: string | undefined;
}) {
  const [isOpen, setIsOpen] = React.useState(false);

  if (hasError === true && isOpen !== true) {
    setIsOpen(true);
  }

  return (
    <Collapsible onOpenChange={setIsOpen} open={isOpen}>
      <section
        className={cn('@container/section', formSpacing.field, showDivider && formSpacing.sectionDivider)}
        data-testid={testId}
      >
        <CollapsibleTrigger asChild>
          <Button className="h-auto w-full justify-between text-left" type="button" variant="ghost">
            <div className={formSpacing.sectionHeader}>
              <ObjectSectionHeading field={field} headingLevel={headingLevel} label={label} />
            </div>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 [&:is([data-state=open]_*)]:rotate-180" />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <FormDepthProvider depth={depth + 1}>
            <div className={cn(formSpacing.field, isIndented && formSpacing.sectionIndent)} data-slot="section-body">
              {children}
            </div>
          </FormDepthProvider>
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}

function resolveSectionPresentation(
  field: ObjectWrapperProps['field'],
  depth: number,
  hasVisibleLabel: boolean,
  appearance: ResolvedAutoFormAppearance
) {
  const customData = (field.fieldConfig?.customData ?? {}) as Record<string, unknown>;
  const isIndented = appearance.sections === 'indented';
  const isCollapsible = Boolean(customData['collapsible']);
  const showDivider = !isIndented && customData['showDivider'] !== false && hasVisibleLabel;
  const isSplit = appearance.layout === 'split' && depth === 0 && hasVisibleLabel && !isCollapsible;
  const headerClassName = showDivider
    ? `${formSpacing.sectionHeader} ${formSpacing.sectionDivider} ${isSplit ? '@min-[32rem]/autoform:border-b-0 @min-[32rem]/autoform:pb-0' : ''}`
    : formSpacing.sectionHeader;
  return { headerClassName, isCollapsible, isIndented, isSplit, showDivider };
}

export const ObjectWrapper: React.FC<
  ObjectWrapperProps & {
    testId?: string | undefined;
    hasError?: boolean | undefined;
  }
> = ({ label, children, field, testId, hasError }) => {
  const depth = useFormDepth();
  const headingLevel = headingLevelForDepth(depth);
  const hasVisibleLabel = !(typeof label === 'string' && label.trim().length === 0);
  const { headerClassName, isCollapsible, isIndented, isSplit, showDivider } = resolveSectionPresentation(
    field,
    depth,
    hasVisibleLabel,
    useAutoFormAppearance()
  );
  if (isCollapsible && hasVisibleLabel) {
    return (
      <CollapsibleObjectSection
        depth={depth}
        field={field}
        hasError={hasError}
        headingLevel={headingLevel}
        isIndented={isIndented}
        label={label}
        showDivider={showDivider}
        testId={testId}
      >
        {children}
      </CollapsibleObjectSection>
    );
  }

  return (
    <section
      className={
        isSplit
          ? '@container/section grid items-start gap-6 @min-[32rem]/autoform:grid-cols-[minmax(10rem,0.34fr)_minmax(0,1fr)] @min-[32rem]/autoform:gap-x-8'
          : cn('@container/section', formSpacing.field)
      }
      data-layout={isSplit ? 'split' : 'stacked'}
      data-testid={testId}
    >
      {hasVisibleLabel ? (
        <div className={headerClassName}>
          <ObjectSectionHeading field={field} headingLevel={headingLevel} label={label} />
        </div>
      ) : null}
      <FormDepthProvider depth={depth + 1}>
        <div
          className={cn('min-w-0', formSpacing.field, isIndented && hasVisibleLabel && formSpacing.sectionIndent)}
          data-slot="section-body"
        >
          {children}
        </div>
      </FormDepthProvider>
    </section>
  );
};

export const SubmitButton: React.FC<{
  children: React.ReactNode;
  disabled?: boolean | undefined;
  testId?: string | undefined;
}> = ({ children, disabled, testId }) => (
  <Button disabled={disabled} testId={testId} type="submit">
    {children}
  </Button>
);
