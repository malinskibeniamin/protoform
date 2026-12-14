'use client';

import { Button as ButtonPrimitive } from '@base-ui/react/button';
import type { VariantProps } from 'class-variance-authority';
import { cva } from 'class-variance-authority';
import { CheckIcon, CopyIcon } from 'lucide-react';
import React from 'react';

import { cn } from '@/registry/base-nova/protoform/lib/utils';

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    defaultVariants: {
      size: 'md',
      variant: 'primary',
    },
    variants: {
      size: {
        icon: 'size-9',
        lg: 'h-10 rounded-md px-6 has-[>svg]:px-4',
        md: 'h-9 px-4 py-2 has-[>svg]:px-3',
        sm: 'h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5',
      },
      variant: {
        destructive:
          'bg-destructive text-white shadow-xs hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40',
        ghost: 'hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50',
        outline:
          'border border-border bg-background text-foreground shadow-xs hover:border-ring hover:bg-primary/10 active:border-ring active:bg-primary/15 disabled:border-border disabled:text-muted-foreground',
        primary: 'bg-secondary text-primary-foreground shadow-xs hover:bg-secondary/80',
        secondary: 'bg-primary text-primary-foreground shadow-xs hover:bg-primary/90',
      },
    },
  }
);

type CopyButtonProps = Omit<React.ComponentProps<'button'>, 'onCopy' | 'children'> &
  VariantProps<typeof buttonVariants> & {
    content?: string;
    delay?: number;
    onCopy?: (content: string) => void;
    isCopied?: boolean;
    onCopyChange?: (isCopied: boolean) => void;
    testId?: string;
    children?: React.ReactNode;
  };

function CopyButton({
  content,
  className,
  size,
  variant,
  delay = 3000,
  onClick,
  onCopy,
  isCopied,
  onCopyChange,
  testId,
  children,
  ...props
}: CopyButtonProps) {
  const [localIsCopied, setLocalIsCopied] = React.useState(false);
  const [copyError, setCopyError] = React.useState<string>();
  const copied = isCopied ?? localIsCopied;
  const Icon = copied === true ? CheckIcon : CopyIcon;

  const handleIsCopied = (isCopiedState: boolean) => {
    if (isCopied === undefined) {
      setLocalIsCopied(isCopiedState);
    }
    onCopyChange?.(isCopiedState);
  };

  async function copyText(text: string) {
    setCopyError(undefined);
    try {
      await navigator.clipboard.writeText(text);
      handleIsCopied(true);
      setTimeout(() => handleIsCopied(false), delay);
      onCopy?.(text);
    } catch (error) {
      setCopyError(error instanceof Error ? error.message : 'Clipboard access failed.');
      handleIsCopied(false);
    }
  }

  const handleCopy = async (event: React.MouseEvent<HTMLButtonElement>) => {
    if (copied === true) {
      return;
    }
    const copying = content !== undefined && content !== '' ? copyText(content) : undefined;
    onClick?.(event);
    if (copying !== undefined) {
      await copying;
    }
  };

  return (
    <>
      <ButtonPrimitive
        className={cn(buttonVariants({ size, variant }), className)}
        data-slot="copy-button"
        data-testid={testId}
        onClick={handleCopy}
        type="button"
        {...props}
      >
        <span
          className="inline-flex animate-in duration-150 fade-in-0 zoom-in-95 motion-reduce:animate-none"
          data-slot="copy-button-icon"
          key={copied === true ? 'check' : 'copy'}
        >
          <Icon />
        </span>
        {children}
      </ButtonPrimitive>
      {copyError ? (
        <span aria-live="assertive" className="sr-only" role="alert">
          {copyError}
        </span>
      ) : null}
    </>
  );
}

export { buttonVariants, CopyButton, type CopyButtonProps };
