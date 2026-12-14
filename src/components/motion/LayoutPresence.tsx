'use client';

import { AnimatePresence, motion } from 'motion/react';
import type { ReactElement, ReactNode } from 'react';
import {
  resolveMotionPreset,
  useAnimationEnabled,
  useMotionPreference,
} from '@/design-system/motion';
import { cn } from '@/shared/utils/cn';

export interface ExpandableSectionProps {
  readonly open: boolean;
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Smooth height/opacity reveal for collapsible settings blocks or inline inspector panels.
 * Snaps immediately when motion is disabled or paused.
 */
export function ExpandableSection({
  open,
  children,
  className,
}: ExpandableSectionProps): ReactElement | null {
  const { effectiveMode } = useMotionPreference();
  const layoutEnabled = useAnimationEnabled('layout');

  if (!layoutEnabled || effectiveMode === 'off') {
    return open ? <div className={className}>{children}</div> : null;
  }

  const preset = resolveMotionPreset('panelExpand', effectiveMode);

  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          animate={preset.animate}
          className={cn('overflow-hidden', className)}
          exit={preset.exit}
          initial={preset.initial}
          transition={preset.transition}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export interface AnimatedListProps {
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Presence container for small-to-medium interactive lists (not for virtualized tables or SplitPane drags).
 */
export function AnimatedList({ children, className }: AnimatedListProps): ReactElement {
  return (
    <div className={className}>
      <AnimatePresence initial={false}>{children}</AnimatePresence>
    </div>
  );
}

export interface AnimatedListItemProps {
  readonly itemKey: string | number;
  readonly children: ReactNode;
  readonly className?: string;
}

export function AnimatedListItem({
  itemKey,
  children,
  className,
}: AnimatedListItemProps): ReactElement {
  const { effectiveMode } = useMotionPreference();
  const layoutEnabled = useAnimationEnabled('layout');

  if (!layoutEnabled || effectiveMode === 'off') {
    return (
      <div className={className} data-item-key={itemKey}>
        {children}
      </div>
    );
  }

  const preset = resolveMotionPreset('listItem', effectiveMode);

  return (
    <motion.div
      animate={preset.animate}
      className={className}
      data-item-key={itemKey}
      exit={preset.exit}
      initial={preset.initial}
      layout={effectiveMode === 'full' ? 'position' : false}
      transition={preset.transition}
    >
      {children}
    </motion.div>
  );
}
