import {
  AccordionItem as AccordionItemPrimitive,
  AccordionPanel as AccordionPanelPrimitive,
  Accordion as AccordionPrimitive,
  AccordionTrigger as AccordionTriggerPrimitive,
} from '@ui-sdk/react/accordion';
import type * as React from 'react';

declare function Accordion({
  className,
  collapsible,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive>): React.JSX.Element;
declare function AccordionItem({
  className,
  ...props
}: React.ComponentProps<typeof AccordionItemPrimitive>): React.JSX.Element;
declare function AccordionTrigger({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof AccordionTriggerPrimitive>, 'children'> & {
  children?: React.ReactNode;
}): React.JSX.Element;
declare function AccordionContent({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof AccordionPanelPrimitive>, 'children'> & {
  children?: React.ReactNode;
}): React.JSX.Element;

export { Accordion, AccordionContent, AccordionItem, AccordionTrigger };
