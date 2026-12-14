'use client';

import { AnimatePresence, motion } from 'motion/react';
import type { ReactElement, ReactNode } from 'react';
import {
  resolveMotionPreset,
  useAnimationEnabled,
  useMotionPreference,
} from '@/design-system/motion';
import { cn } from '@/shared/utils/cn';

export interface PageTransitionProps {
  /** Stable identifier representing the active route, tab, or workspace view. */
  readonly routeKey: string | number;
  /** Optional navigation direction hint for subtle horizontal continuity. */
  readonly direction?: 'forward' | 'backward' | 'none';
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Restrained desktop view/route transition wrapper.
 * Does not unmount global providers or pause background operations, and stays interruptible on rapid switching.
 */
export function PageTransition({
  routeKey,
  direction = 'none',
  children,
  className,
}: PageTransitionProps): ReactElement {
  const { effectiveMode } = useMotionPreference();
  const pageEnabled = useAnimationEnabled('page');

  if (!pageEnabled || effectiveMode === 'off') {
    return (
      <div
        className={cn('min-w-0', className)}
        data-motion-transition="instant"
        data-route-key={routeKey}
      >
        {children}
      </div>
    );
  }

  const preset = resolveMotionPreset('page', effectiveMode);
  const directionalShift =
    effectiveMode === 'full'
      ? direction === 'forward'
        ? 10
        : direction === 'backward'
          ? -10
          : 0
      : 0;

  const initial = directionalShift !== 0 ? { opacity: 0, x: directionalShift } : preset.initial;
  const animate = directionalShift !== 0 ? { opacity: 1, x: 0 } : preset.animate;
  const exit = directionalShift !== 0 ? { opacity: 0, x: -directionalShift / 2 } : preset.exit;

  return (
    <AnimatePresence initial={false} mode="wait">
      <motion.div
        animate={animate}
        className={cn('min-w-0', className)}
        data-motion-transition={effectiveMode}
        data-route-key={routeKey}
        exit={exit}
        initial={initial}
        key={routeKey}
        transition={preset.transition}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
