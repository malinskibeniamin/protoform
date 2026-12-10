'use client';

import type { VariantProps } from 'class-variance-authority';
import { cva } from 'class-variance-authority';
import { Eye, EyeOff, Minus, Plus } from 'lucide-react';
import type { CSSProperties } from 'react';
import React, { createContext, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useFieldContext } from '@/components/ui/field';
import { useGroup } from '@/components/ui/group';
import type { SharedProps } from '@/registry/base-nova/protoform/lib/utils';
import { cn } from '@/registry/base-nova/protoform/lib/utils';

export const inputVariants = cva(
  'flex w-full min-w-0 border border-input! bg-transparent text-base transition-colors outline-none [-moz-appearance:textfield] selection:bg-selection selection:text-selection-foreground file:inline-flex file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground! focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
  {
    defaultVariants: {
      size: 'md',
      variant: 'standard',
    },
    variants: {
      size: {
        lg: 'h-9 px-3 py-1 file:h-7',
        md: 'h-8 px-2.5 py-1 file:h-6',
        sm: 'h-7 px-2 py-1 text-sm file:h-5',
      },
      variant: {
        group:
          'rounded-none border-0 bg-transparent shadow-none focus-visible:ring-0 aria-invalid:ring-0 dark:bg-transparent',
        password: 'pr-10',
        standard: '',
      },
    },
  }
);

const stepControlSizes = { lg: 'icon-lg', md: 'icon', sm: 'icon-sm' } as const;

const inputContainerVariants = cva('', {
  defaultVariants: {
    layout: 'standard',
  },
  variants: {
    layout: {
      number: 'flex items-center gap-2',
      password: 'relative flex w-full flex-1',
      standard: 'relative flex items-center',
    },
  },
});

export interface InputProps
  extends Omit<React.ComponentProps<'input'>, 'size'>,
    Omit<VariantProps<typeof inputVariants>, 'size'>,
    SharedProps {
  children?: React.ReactNode;
  containerClassName?: string | undefined;
  showStepControls?: boolean | undefined;
  size?: VariantProps<typeof inputVariants>['size'] | number;
  stepNumberText?: ((text: string, delta: number) => string | null) | undefined;
}

function useInputState(value: InputProps['value'], defaultValue: InputProps['defaultValue']) {
  const [internalValue, setInternalValue] = useState<string>(() => String(value ?? defaultValue ?? ''));
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (value !== undefined) {
      setInternalValue(value.toString());
    }
  }, [value]);

  return { setShowPassword, setValue: setInternalValue, showPassword, value: internalValue };
}

function dispatchInputChange(input: HTMLInputElement | null, newValue: string): void {
  if (!input) {
    return;
  }
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  if (!descriptor?.set) {
    throw new Error('The input does not expose a native value setter.');
  }
  descriptor.set.call(input, newValue);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function useNumberInputHandlers(
  value: string,
  setValue: React.Dispatch<React.SetStateAction<string>>,
  step: number,
  inputRef: React.RefObject<HTMLInputElement | null>,
  onChange?: React.ChangeEventHandler<HTMLInputElement>,
  stepNumberText?: InputProps['stepNumberText']
) {
  const move = (delta: number) => {
    const next =
      stepNumberText === undefined
        ? ((Number.parseFloat(value) || 0) + delta).toString()
        : stepNumberText(value, delta);
    if (next !== null) {
      dispatchInputChange(inputRef.current, next);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setValue(e.target.value);
    onChange?.(e);
  };

  return { decrement: () => move(-step), handleInputChange, increment: () => move(step) };
}

function getInputGroupClasses(attached: boolean, groupPosition: ReturnType<typeof useGroup>['position']) {
  let positionClasses = 'rounded-lg';
  if (attached && groupPosition === 'first') {
    positionClasses = 'rounded-r-none rounded-l-lg border-r-0';
  } else if (attached && groupPosition === 'last') {
    positionClasses = 'rounded-r-lg rounded-l-none border-l-0';
  } else if (attached && groupPosition === 'middle') {
    positionClasses = 'rounded-none border-r-0 border-l-0';
  }
  return positionClasses;
}

function getInputMode(
  type: InputProps['type'],
  variant: InputProps['variant'],
  showPassword: boolean,
  {
    showStepControls,
    stepNumberText,
    step,
    inputMode,
  }: Pick<InputProps, 'showStepControls' | 'stepNumberText' | 'step' | 'inputMode'>
) {
  const isNumberInput = type === 'number';
  const isPasswordInput = type === 'password';
  const shouldShowControls = isNumberInput && showStepControls === true;
  const stepper = shouldShowControls ? stepNumberText : undefined;
  const localized = stepper !== undefined;
  const stepDelta = step ? Number(step) : 1;
  let inputType = localized ? 'text' : type;
  if (isPasswordInput) {
    inputType = showPassword ? 'text' : 'password';
  }

  let layout: 'number' | 'password' | 'standard' | null | undefined = variant === 'group' ? 'standard' : variant;
  if (shouldShowControls) {
    layout = 'number';
  } else if (isPasswordInput) {
    layout = 'password';
  }
  const inputVariant = isPasswordInput && variant !== 'group' ? 'password' : variant;
  return {
    inputType,
    inputVariant,
    layout,
    isNumberInput,
    isPasswordInput,
    shouldShowControls,
    stepper,
    stepDelta,
    nativeStep: isNumberInput && !localized ? stepDelta : undefined,
    inputMode: inputMode ?? (localized ? 'decimal' : undefined),
  };
}

function getInputValueProps(
  isNumberInput: boolean,
  value: string,
  controlledValue: InputProps['value'],
  defaultValue: InputProps['defaultValue']
) {
  let inputValueProps: Pick<React.InputHTMLAttributes<HTMLInputElement>, 'defaultValue' | 'value'>;
  if (isNumberInput) {
    inputValueProps = { value };
  } else if (controlledValue === undefined) {
    inputValueProps = { defaultValue };
  } else {
    inputValueProps = { value: controlledValue };
  }
  return inputValueProps;
}

function PasswordVisibilityControl({
  size,
  disabled,
  showPassword,
  onToggle,
}: {
  size: VariantProps<typeof inputVariants>['size'];
  disabled: InputProps['disabled'];
  showPassword: boolean;
  onToggle: () => void;
}) {
  const passwordToggleSize = size === 'sm' ? 'icon-xs' : 'icon-sm';
  return (
    <InputEnd className="pointer-events-auto">
      <Button
        aria-label={showPassword ? 'Hide password' : 'Show password'}
        disabled={disabled}
        onClick={onToggle}
        size={passwordToggleSize}
        type="button"
        variant="ghost"
      >
        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
      </Button>
    </InputEnd>
  );
}

function NumberInputControls({
  size,
  disabled,
  increment,
  decrement,
}: {
  size: VariantProps<typeof inputVariants>['size'];
  disabled: InputProps['disabled'];
  increment: () => void;
  decrement: () => void;
}) {
  const controlSize = stepControlSizes[size ?? 'md'];
  return (
    <div className="flex flex-row gap-1">
      <Button
        aria-label="Increase value"
        disabled={disabled}
        onClick={increment}
        size={controlSize}
        type="button"
        variant="outline"
      >
        <Plus />
      </Button>
      <Button
        aria-label="Decrease value"
        disabled={disabled}
        onClick={decrement}
        size={controlSize}
        type="button"
        variant="outline"
      >
        <Minus />
      </Button>
    </div>
  );
}

function getInputSizes(requestedSize: InputProps['size']) {
  return {
    size: typeof requestedSize === 'number' ? undefined : requestedSize,
    nativeSize: typeof requestedSize === 'number' ? requestedSize : undefined,
  };
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      type,
      showStepControls,
      stepNumberText,
      size: requestedSize,
      variant,
      testId,
      children,
      containerClassName,
      readOnly,
      defaultValue,
      ...props
    },
    ref
  ) => {
    const inputRef = React.useRef<HTMLInputElement>(null);
    React.useImperativeHandle(ref, () => {
      const input = inputRef.current;
      if (!input) {
        throw new Error('The input ref is not attached.');
      }
      return input;
    }, []);
    const { size, nativeSize } = getInputSizes(requestedSize);
    const { value, setValue, showPassword, setShowPassword } = useInputState(props.value, defaultValue);
    const fieldCtx = useFieldContext();
    const [startWidth, setStartWidth] = useState<number | undefined>();
    const [endWidth, setEndWidth] = useState<number | undefined>();
    const inputContextValue = React.useMemo(
      () => ({ endWidth, setEndWidth, setStartWidth, startWidth }),
      [endWidth, startWidth]
    );

    const mode = getInputMode(type, variant, showPassword, {
      showStepControls,
      stepNumberText,
      step: props.step,
      inputMode: props.inputMode,
    });
    const { isNumberInput, isPasswordInput, shouldShowControls } = mode;
    const { position: groupPosition, attached: groupAttached } = useGroup();
    const attached = groupAttached || isPasswordInput;

    const { increment, decrement, handleInputChange } = useNumberInputHandlers(
      value,
      setValue,
      mode.stepDelta,
      inputRef,
      props.onChange,
      mode.stepper
    );

    const controlsDisabled = props.disabled || readOnly;

    const positionClasses = getInputGroupClasses(attached, groupPosition);

    const inputValueProps = getInputValueProps(isNumberInput, value, props.value, defaultValue);

    const adornmentStyle: CSSProperties & Record<`--${string}`, string | number | undefined> = {
      '--input-start-padding': `${(startWidth ?? 0) + 16}px`,
      '--input-end-padding': `${(endWidth ?? 0) + 16}px`,
    };
    const inputElement = (
      <input
        data-slot="input"
        {...props}
        aria-describedby={props['aria-describedby'] ?? fieldCtx.errorId}
        aria-invalid={props['aria-invalid'] ?? (fieldCtx.invalid || undefined)}
        className={cn(
          positionClasses,
          inputVariants({ size, variant: mode.inputVariant }),
          isPasswordInput && 'pr-10',
          'data-[start-adornment=true]:pl-(--input-start-padding)',
          'data-[end-adornment=true]:pr-(--input-end-padding)',
          className
        )}
        data-end-adornment={Boolean(endWidth)}
        data-start-adornment={Boolean(startWidth)}
        data-testid={testId}
        inputMode={mode.inputMode}
        onChange={isNumberInput ? handleInputChange : props.onChange}
        readOnly={readOnly}
        ref={inputRef}
        size={nativeSize}
        step={mode.nativeStep}
        style={adornmentStyle}
        type={mode.inputType}
        {...inputValueProps}
      />
    );

    return (
      <InputContext.Provider value={inputContextValue}>
        <div
          className={cn(
            inputContainerVariants({
              layout: mode.layout,
            }),
            containerClassName
          )}
        >
          {inputElement}
          {children}
          {isPasswordInput ? (
            <PasswordVisibilityControl
              disabled={controlsDisabled}
              onToggle={() => setShowPassword(showPassword !== true)}
              showPassword={showPassword}
              size={size}
            />
          ) : null}
          {shouldShowControls === true ? (
            <NumberInputControls decrement={decrement} disabled={controlsDisabled} increment={increment} size={size} />
          ) : null}
        </div>
      </InputContext.Provider>
    );
  }
);

const inputEndClassNames = 'absolute inset-y-0 right-2 z-10 flex items-center pointer-events-none';

const InputContext = createContext<{
  setStartWidth: (width: number) => void;
  setEndWidth: (width: number) => void;
  startWidth: number | undefined;
  endWidth: number | undefined;
}>({
  endWidth: undefined,
  setEndWidth: () => undefined,
  setStartWidth: () => undefined,
  startWidth: undefined,
});

const useInputContext = () => {
  const context = React.useContext(InputContext);
  if (context === null) {
    throw new Error('useInputContext must be used within an InputContextProvider');
  }
  return context;
};

const InputStart = ({ children, className, ...props }: { children: React.ReactNode; className?: string }) => {
  const { setStartWidth } = useInputContext();
  const startRef = React.useRef<HTMLSpanElement>(null);

  useEffect(() => {
    setStartWidth(startRef.current?.offsetWidth ?? 0);
  }, [setStartWidth]);

  return (
    <span
      className={cn('pointer-events-none absolute inset-y-0 left-2 z-10 flex items-center', className)}
      ref={startRef}
      {...props}
    >
      {children}
    </span>
  );
};

const InputEnd = ({ children, className, ...props }: { children: React.ReactNode; className?: string }) => {
  const { setEndWidth } = useInputContext();
  const endRef = React.useRef<HTMLSpanElement>(null);

  useEffect(() => {
    setEndWidth(endRef.current?.offsetWidth ?? 0);
  }, [setEndWidth]);

  return (
    <span className={cn(inputEndClassNames, className)} ref={endRef} {...props}>
      {children}
    </span>
  );
};

Input.displayName = 'Input';

export { Input, InputEnd, InputStart };
