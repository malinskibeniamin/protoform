import {
  ProgressIndicator as ProgressIndicatorPrimitive,
  ProgressLabel as ProgressLabelPrimitive,
  Progress as ProgressRoot,
  ProgressTrack as ProgressTrackPrimitive,
  ProgressValue as ProgressValuePrimitive,
} from '@ui-sdk/react/progress';
import type * as React from 'react';

declare function Progress({
  className,
  children,
  value,
  ...props
}: Omit<React.ComponentProps<typeof ProgressRoot>, 'children'> & {
  children?: React.ReactNode;
}): React.JSX.Element;
declare function ProgressTrack({
  className,
  ...props
}: React.ComponentProps<typeof ProgressTrackPrimitive>): React.JSX.Element;
declare function ProgressIndicator({
  className,
  ...props
}: React.ComponentProps<typeof ProgressIndicatorPrimitive>): React.JSX.Element;
declare function ProgressLabel({
  className,
  ...props
}: React.ComponentProps<typeof ProgressLabelPrimitive>): React.JSX.Element;
declare function ProgressValue({
  className,
  ...props
}: React.ComponentProps<typeof ProgressValuePrimitive>): React.JSX.Element;

export { Progress, ProgressIndicator, ProgressLabel, ProgressTrack, ProgressValue };
