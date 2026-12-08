import {
  AvatarFallback as AvatarFallbackPrimitive,
  AvatarImage as AvatarImagePrimitive,
  Avatar as AvatarRoot,
} from '@ui-sdk/react/avatar';
import type * as React from 'react';

declare function Avatar({
  className,
  size,
  ...props
}: React.ComponentProps<typeof AvatarRoot> & {
  size?: 'default' | 'sm' | 'lg';
}): React.JSX.Element;
declare function AvatarImage({
  className,
  ...props
}: React.ComponentProps<typeof AvatarImagePrimitive>): React.JSX.Element;
declare function AvatarFallback({
  className,
  ...props
}: React.ComponentProps<typeof AvatarFallbackPrimitive>): React.JSX.Element;
declare function AvatarBadge({ className, ...props }: React.ComponentProps<'span'>): React.JSX.Element;
declare function AvatarGroup({ className, ...props }: React.ComponentProps<'div'>): React.JSX.Element;
declare function AvatarGroupCount({ className, ...props }: React.ComponentProps<'div'>): React.JSX.Element;

export { Avatar, AvatarBadge, AvatarFallback, AvatarGroup, AvatarGroupCount, AvatarImage };
