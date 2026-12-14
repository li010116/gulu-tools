'use client';

import { animate, useMotionValue } from 'motion/react';
import { useEffect, useRef, type ReactElement } from 'react';
import {
  MOTION_DURATION_MS,
  MOTION_EASING,
  useAnimationEnabled,
  useMotionPreference,
} from '@/design-system/motion';
import { cn } from '@/shared/utils/cn';

export interface AnimatedNumberProps {
  /** Authoritative target numeric value (interpolation never mutates raw precision). */
  readonly value: number;
  /** Locale-aware formatter (e.g. `formatCpuUsage`, `formatNetworkRate`, `formatNumber`). */
  readonly formatValue?: (value: number) => string;
  /**
   * Mark discrete identifiers (PID, port, IP octet, HTTP status) as non-interpolatable.
   * Discrete values always update instantaneously.
   */
  readonly discrete?: boolean;
  /** Urgent alerts or timeout states must display immediately without motion delay. */
  readonly alert?: boolean;
  /** Interpolation duration override in milliseconds. */
  readonly durationMs?: number;
  readonly className?: string;
}

function defaultFormatNumber(value: number): string {
  return String(Math.round(value));
}

/**
 * Interruptible numeric transition component integrated with LocaleFormatter and Motion settings.
 * Rapid updates retarget smoothly from the current in-flight visual value with zero animation queuing.
 */
export function AnimatedNumber({
  value,
  formatValue = defaultFormatNumber,
  discrete = false,
  alert = false,
  durationMs = MOTION_DURATION_MS.medium,
  className,
}: AnimatedNumberProps): ReactElement {
  const { effectiveMode } = useMotionPreference();
  const dataEnabled = useAnimationEnabled('data');
  const motionValue = useMotionValue(value);
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const formatRef = useRef(formatValue);

  useEffect(() => {
    formatRef.current = formatValue;
  }, [formatValue]);

  const shouldInterpolate =
    !discrete && !alert && dataEnabled && effectiveMode === 'full' && Number.isFinite(value);

  useEffect(() => {
    if (!shouldInterpolate) {
      motionValue.jump(value);
      if (spanRef.current) {
        spanRef.current.textContent = formatRef.current(value);
      }
      return;
    }

    const controls = animate(motionValue, value, {
      duration: Math.max(0.08, durationMs / 1000),
      ease: MOTION_EASING.decelerate,
      onUpdate: (latest) => {
        if (spanRef.current) {
          spanRef.current.textContent = formatRef.current(latest);
        }
      },
      onComplete: () => {
        if (spanRef.current) {
          spanRef.current.textContent = formatRef.current(value);
        }
      },
    });

    return () => {
      controls.stop();
    };
  }, [durationMs, motionValue, shouldInterpolate, value]);

  return (
    <span
      className={cn('dt-tabular inline-block', className)}
      data-animated-number={shouldInterpolate ? 'interpolated' : 'instant'}
      ref={spanRef}
    >
      {formatValue(value)}
    </span>
  );
}

export { AnimatedNumber as MetricTransition };
