'use client';

import {
  ScrollAreaCorner,
  ScrollArea as ScrollAreaRoot,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from '@ui-sdk/react/scroll-area';
import type React from 'react';
import { cn } from '@/registry/base-nova/protoform/lib/utils';

function ScrollArea({ className, children, ...props }: React.ComponentProps<typeof ScrollAreaRoot>) {
  return (
    <ScrollAreaRoot
      className={(state) => cn('relative', typeof className === 'function' ? className(state) : className)}
      data-slot="scroll-area"
      {...props}
    >
      {(state) => {
        const content = typeof children === 'function' ? children(state) : children;
        return (
          <>
            <ScrollAreaViewport
              className="size-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-1 motion-reduce:transition-none"
              data-slot="scroll-area-viewport"
            >
              {content}
            </ScrollAreaViewport>
            <ScrollBar />
            <ScrollAreaCorner />
          </>
        );
      }}
    </ScrollAreaRoot>
  );
}
function ScrollBar({
  className,
  orientation = 'vertical',
  ...props
}: React.ComponentProps<typeof ScrollAreaScrollbar>) {
  return (
    <ScrollAreaScrollbar
      className={(state) =>
        cn(
          'flex touch-none p-px transition-colors select-none data-[orientation=horizontal]:h-2.5 data-[orientation=horizontal]:flex-col data-[orientation=horizontal]:border-t data-[orientation=horizontal]:border-t-transparent data-[orientation=vertical]:h-full data-[orientation=vertical]:w-2.5 data-[orientation=vertical]:border-l data-[orientation=vertical]:border-l-transparent',
          typeof className === 'function' ? className(state) : className
        )
      }
      data-orientation={orientation}
      data-slot="scroll-area-scrollbar"
      orientation={orientation}
      {...props}
    >
      <ScrollAreaThumb className="relative flex-1 rounded-full bg-border" data-slot="scroll-area-thumb" />
    </ScrollAreaScrollbar>
  );
}

export { ScrollArea, ScrollBar };
