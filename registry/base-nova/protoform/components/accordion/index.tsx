'use client';

import {
  AccordionHeader as AccordionHeaderPrimitive,
  AccordionItem as AccordionItemPrimitive,
  AccordionPanel as AccordionPanelPrimitive,
  Accordion as AccordionPrimitive,
  AccordionTrigger as AccordionTriggerPrimitive,
} from '@ui-sdk/react/accordion';
import { ChevronDownIcon, ChevronUpIcon } from 'lucide-react';
import type React from 'react';
import { cn } from '@/registry/base-nova/protoform/lib/utils';

function Accordion({ className, collapsible = true, ...props }: React.ComponentProps<typeof AccordionPrimitive>) {
  return (
    <AccordionPrimitive
      className={(state) => cn('flex w-full flex-col', typeof className === 'function' ? className(state) : className)}
      collapsible={collapsible}
      data-slot="accordion"
      {...props}
    />
  );
}
function AccordionItem({ className, ...props }: React.ComponentProps<typeof AccordionItemPrimitive>) {
  return (
    <AccordionItemPrimitive
      className={(state) => cn('not-last:border-b', typeof className === 'function' ? className(state) : className)}
      data-slot="accordion-item"
      {...props}
    />
  );
}
function AccordionTrigger({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof AccordionTriggerPrimitive>, 'children'> & { children?: React.ReactNode }) {
  return (
    <AccordionHeaderPrimitive className="flex">
      <AccordionTriggerPrimitive
        className={(state) =>
          cn(
            'group/accordion-trigger relative flex flex-1 items-start justify-between rounded-lg border border-transparent py-2.5 text-left text-sm font-medium transition-all outline-none hover:underline focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:after:border-ring aria-disabled:pointer-events-none aria-disabled:opacity-50 **:data-[slot=accordion-trigger-icon]:ml-auto **:data-[slot=accordion-trigger-icon]:size-4 **:data-[slot=accordion-trigger-icon]:text-muted-foreground',
            typeof className === 'function' ? className(state) : className
          )
        }
        data-slot="accordion-trigger"
        {...props}
      >
        {children}
        <ChevronDownIcon
          className="pointer-events-none shrink-0 group-aria-expanded/accordion-trigger:hidden"
          data-slot="accordion-trigger-icon"
        />
        <ChevronUpIcon
          className="pointer-events-none hidden shrink-0 group-aria-expanded/accordion-trigger:inline"
          data-slot="accordion-trigger-icon"
        />
      </AccordionTriggerPrimitive>
    </AccordionHeaderPrimitive>
  );
}
function AccordionContent({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof AccordionPanelPrimitive>, 'children'> & { children?: React.ReactNode }) {
  return (
    <AccordionPanelPrimitive
      className={(state) =>
        cn(
          'h-(--accordion-panel-height) overflow-hidden text-sm data-ending-style:h-0 data-starting-style:h-0 motion-safe:data-closed:animate-accordion-up motion-safe:data-open:animate-accordion-down',
          typeof className === 'function' ? className(state) : className
        )
      }
      data-slot="accordion-content"
      {...props}
    >
      <div className="pt-0 pb-2.5 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4">
        {children}
      </div>
    </AccordionPanelPrimitive>
  );
}

export { Accordion, AccordionContent, AccordionItem, AccordionTrigger };
