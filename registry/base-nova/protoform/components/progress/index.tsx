'use client';

import {
  ProgressIndicator as ProgressIndicatorPrimitive,
  ProgressLabel as ProgressLabelPrimitive,
  Progress as ProgressRoot,
  ProgressTrack as ProgressTrackPrimitive,
  ProgressValue as ProgressValuePrimitive,
} from '@ui-sdk/react/progress';
import type React from 'react';
import { cn } from '@/registry/base-nova/protoform/lib/utils';

type ProgressProps = Omit<React.ComponentProps<typeof ProgressRoot>, 'children' | 'value'> & {
  children?: React.ReactNode;
  value?: number | null | undefined;
};

function Progress({ className, children, value, ...props }: ProgressProps) {
  return (
    <ProgressRoot
      className={(state) => cn('flex flex-wrap gap-3', typeof className === 'function' ? className(state) : className)}
      data-slot="progress"
      value={value ?? null}
      {...props}
    >
      {children}
      <ProgressTrack>
        <ProgressIndicator />
      </ProgressTrack>
    </ProgressRoot>
  );
}
function ProgressTrack({ className, ...props }: React.ComponentProps<typeof ProgressTrackPrimitive>) {
  return (
    <ProgressTrackPrimitive
      className={(state) =>
        cn(
          'relative flex h-1 w-full items-center overflow-x-hidden rounded-full bg-muted',
          typeof className === 'function' ? className(state) : className
        )
      }
      data-slot="progress-track"
      {...props}
    />
  );
}
function ProgressIndicator({ className, ...props }: React.ComponentProps<typeof ProgressIndicatorPrimitive>) {
  return (
    <ProgressIndicatorPrimitive
      className={(state) =>
        cn(
          'h-full bg-primary transition-all motion-reduce:transition-none',
          typeof className === 'function' ? className(state) : className
        )
      }
      data-slot="progress-indicator"
      {...props}
    />
  );
}
function ProgressLabel({ className, ...props }: React.ComponentProps<typeof ProgressLabelPrimitive>) {
  return (
    <ProgressLabelPrimitive
      className={(state) => cn('text-sm font-medium', typeof className === 'function' ? className(state) : className)}
      data-slot="progress-label"
      {...props}
    />
  );
}
function ProgressValue({ className, ...props }: React.ComponentProps<typeof ProgressValuePrimitive>) {
  return (
    <ProgressValuePrimitive
      className={(state) =>
        cn(
          'ml-auto text-sm text-muted-foreground tabular-nums',
          typeof className === 'function' ? className(state) : className
        )
      }
      data-slot="progress-value"
      {...props}
    />
  );
}

export { Progress, ProgressIndicator, ProgressLabel, ProgressTrack, ProgressValue };
