import { ScrollArea as ScrollAreaRoot, ScrollAreaScrollbar } from '@ui-sdk/react/scroll-area';
import type * as React from 'react';

declare function ScrollArea({
  className,
  children,
  ...props
}: React.ComponentProps<typeof ScrollAreaRoot>): React.JSX.Element;
declare function ScrollBar({
  className,
  orientation,
  ...props
}: React.ComponentProps<typeof ScrollAreaScrollbar>): React.JSX.Element;

export { ScrollArea, ScrollBar };
