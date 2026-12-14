import { NavigationMenu as NavPrimitive } from '@base-ui/react/navigation-menu';
import { ChevronDown } from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from '@/shared/utils/cn';

/** Base UI NavigationMenu wrapped with Design Tokens (flyout navigation with keyboard support). */
export function NavigationMenu({
  className,
  children,
  ...props
}: NavPrimitive.Root.Props): ReactElement {
  return (
    <NavPrimitive.Root className={cn('relative', className)} data-slot="navigation-menu" {...props}>
      {children}
      <NavPrimitive.Portal>
        <NavPrimitive.Positioner
          className="z-(--dt-z-popover) h-(--positioner-height) w-(--positioner-width) transition-[top,left,right,bottom] duration-(--dt-duration-normal) motion-reduce:transition-none"
          sideOffset={6}
        >
          <NavPrimitive.Popup className="dt-material-acrylic relative h-(--popup-height) w-(--popup-width) origin-(--transform-origin) rounded-lg text-popover-foreground outline-none transition-[opacity,scale,width,height] duration-(--dt-duration-normal) data-ending-style:scale-98 data-starting-style:scale-98 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-opacity">
            <NavPrimitive.Viewport className="relative size-full overflow-hidden" />
          </NavPrimitive.Popup>
        </NavPrimitive.Positioner>
      </NavPrimitive.Portal>
    </NavPrimitive.Root>
  );
}

export function NavigationMenuList({
  className,
  ...props
}: NavPrimitive.List.Props): ReactElement {
  return <NavPrimitive.List className={cn('flex items-center gap-1', className)} {...props} />;
}

export const NavigationMenuItem: typeof NavPrimitive.Item = NavPrimitive.Item;

const triggerClass =
  'inline-flex h-(--dt-control-h-sm) cursor-pointer select-none items-center gap-1 rounded-md px-(--dt-control-px-md) text-(--dt-font-size-body) font-medium text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-accent';

export function NavigationMenuTrigger({
  className,
  children,
  ...props
}: NavPrimitive.Trigger.Props): ReactElement {
  return (
    <NavPrimitive.Trigger className={cn(triggerClass, className)} {...props}>
      {children}
      <NavPrimitive.Icon>
        <ChevronDown aria-hidden="true" className="size-3.5 opacity-70" />
      </NavPrimitive.Icon>
    </NavPrimitive.Trigger>
  );
}

export function NavigationMenuContent({
  className,
  ...props
}: NavPrimitive.Content.Props): ReactElement {
  return (
    <NavPrimitive.Content
      className={cn(
        'w-max min-w-52 p-(--dt-popover-padding) transition-opacity duration-(--dt-duration-fast) data-ending-style:opacity-0 data-starting-style:opacity-0',
        className,
      )}
      {...props}
    />
  );
}

export function NavigationMenuLink({
  className,
  ...props
}: NavPrimitive.Link.Props): ReactElement {
  return (
    <NavPrimitive.Link
      className={cn(
        'flex min-h-(--dt-menu-item-h) items-center gap-2 rounded-sm px-2 text-(--dt-font-size-body) text-foreground outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-active:bg-(--dt-surface-selected)',
        className,
      )}
      {...props}
    />
  );
}
