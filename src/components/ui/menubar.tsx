import { Menubar as MenubarPrimitive } from '@base-ui/react/menubar';
import type { ReactElement } from 'react';
import { MenuTrigger } from '@/components/ui/menu';
import { cn } from '@/shared/utils/cn';

/**
 * Desktop-style in-app menu bar (WebView content only — NOT the native Windows menu).
 * Compose with `Menu`/`MenuPopup`/`MenuItem` from `@/components/ui/menu`.
 */
export function Menubar({ className, ...props }: MenubarPrimitive.Props): ReactElement {
  return (
    <MenubarPrimitive
      className={cn(
        'inline-flex items-center gap-0.5 rounded-md border bg-card p-0.5 text-card-foreground',
        className,
      )}
      data-slot="menubar"
      {...props}
    />
  );
}

export function MenubarTrigger({
  className,
  ...props
}: React.ComponentProps<typeof MenuTrigger>): ReactElement {
  return (
    <MenuTrigger
      className={cn(
        'inline-flex h-(--dt-control-h-xs) cursor-default select-none items-center rounded-sm px-(--dt-control-px-sm) text-(--dt-font-size-body) font-medium outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-accent',
        className,
      )}
      {...props}
    />
  );
}
