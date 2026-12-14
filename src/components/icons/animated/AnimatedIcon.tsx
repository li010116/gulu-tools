'use client';

import type { LucideIcon } from 'lucide-react';
import { motion, useAnimationControls } from 'motion/react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { ICON_STROKE, resolveIconSizePx } from '@/design-system/tokens';
import { cn } from '@/shared/utils/cn';
import { shouldPlayIconAnimation, useIconConfig } from '../IconConfigContext';
import { ICON_TONE_CLASSES } from '../static/tones';
import type { AnimatedIconPresetName, IconTrigger, StaticIconBaseProps } from '../types';
import { ANIMATED_ICON_PRESETS } from './presets';

export interface AnimatedIconHandle {
  play: () => void;
  stop: () => void;
}

export interface AnimatedIconProps extends StaticIconBaseProps {
  /** Predefined animated icon preset or custom Lucide icon paired with a preset motion. */
  readonly preset?: AnimatedIconPresetName;
  readonly icon?: LucideIcon;
  /** Animation trigger mode: hover, press, active, state-change, loop, or manual. */
  readonly trigger?: IconTrigger;
  /** Active state for `trigger="active"`. */
  readonly active?: boolean;
  /** Changing value for `trigger="state-change"` or manual re-triggering. */
  readonly triggerKey?: string | number | boolean;
  /** Marks operational feedback animations that stay active unless reducedMotion or animatedIcons=false. */
  readonly essential?: boolean;
  readonly onAnimationPlay?: () => void;
}

/**
 * Motion-driven animated icon supporting Hover, Press, Active, State Change, Loop, and Manual triggers.
 * Automatically pauses loops when hidden, off-screen, reduced-motion, or in low-performance mode.
 */
export const AnimatedIcon = forwardRef<AnimatedIconHandle, AnimatedIconProps>(function AnimatedIcon(
  {
    preset = 'refresh',
    icon,
    trigger = 'hover',
    active = false,
    triggerKey,
    essential = false,
    size = 'md',
    stroke = 'default',
    tone = 'default',
    disabled = false,
    label,
    className,
    onAnimationPlay,
  },
  ref,
): ReactElement {
  const config = useIconConfig();
  const controls = useAnimationControls();
  const rootRef = useRef<HTMLSpanElement>(null);
  const prevTriggerKey = useRef(triggerKey);
  const prevActive = useRef(active);
  const [inView, setInView] = useState(true);

  const spec = ANIMATED_ICON_PRESETS[preset];
  const IconComponent = icon ?? spec.icon;
  const isDensityBound = size === 'density';
  const px = isDensityBound ? 16 : resolveIconSizePx(size);
  const strokeWidth = typeof stroke === 'number' ? stroke : ICON_STROKE[stroke];

  const canAnimate = shouldPlayIconAnimation(config, {
    trigger,
    essential,
    disabled,
    inView,
  });

  const playOnce = useCallback(() => {
    if (!canAnimate) {
      return;
    }
    onAnimationPlay?.();
    void controls.start({
      ...spec.animate,
      transition: spec.transition,
    });
  }, [canAnimate, controls, onAnimationPlay, spec.animate, spec.transition]);

  const stop = useCallback(() => {
    controls.stop();
    controls.set({ scale: 1, rotate: 0, x: 0, y: 0, opacity: 1 });
  }, [controls]);

  useImperativeHandle(
    ref,
    () => ({
      play: playOnce,
      stop,
    }),
    [playOnce, stop],
  );

  // Pause continuous loop animations automatically when scrolled off-screen.
  useEffect(() => {
    if (trigger !== 'loop' || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const el = rootRef.current;
    if (!el) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInView(entry.isIntersecting);
        }
      },
      { threshold: 0.05 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [trigger]);

  // Manage Loop animation lifecycle safely without rAF polling.
  useEffect(() => {
    if (trigger !== 'loop') {
      return;
    }
    if (!canAnimate) {
      stop();
      return;
    }
    const target = spec.loopAnimate ?? spec.animate;
    const transition = spec.loopTransition ?? {
      ...spec.transition,
      repeat: Infinity,
    };
    void controls.start({ ...target, transition });
    return () => {
      controls.stop();
    };
  }, [trigger, canAnimate, controls, spec, stop]);

  // Trigger on Active state activation.
  useEffect(() => {
    if (trigger === 'active' && active && !prevActive.current) {
      playOnce();
    }
    prevActive.current = active;
  }, [trigger, active, playOnce]);

  // Trigger on State Change (`triggerKey`).
  useEffect(() => {
    if (trigger === 'state-change' && triggerKey !== prevTriggerKey.current) {
      playOnce();
    }
    prevTriggerKey.current = triggerKey;
  }, [trigger, triggerKey, playOnce]);

  // Halt immediately if settings turn off motion or window hides.
  useEffect(() => {
    if (!canAnimate) {
      stop();
    }
  }, [canAnimate, stop]);

  return (
    <motion.span
      animate={controls}
      className={cn(
        'inline-flex shrink-0 items-center justify-center align-middle',
        ICON_TONE_CLASSES[tone],
        disabled && 'opacity-45',
        className,
      )}
      data-animated-trigger={trigger}
      data-slot="animated-icon"
      initial={false}
      onMouseEnter={trigger === 'hover' ? playOnce : undefined}
      onPointerDown={trigger === 'press' ? playOnce : undefined}
      ref={rootRef}
      style={
        isDensityBound
          ? {
              width: 'var(--dt-nav-icon-size)',
              height: 'var(--dt-nav-icon-size)',
            }
          : { width: px, height: px }
      }
    >
      <IconComponent
        aria-hidden={label ? undefined : true}
        aria-label={label || undefined}
        className={isDensityBound ? 'size-(--dt-nav-icon-size)' : undefined}
        role={label ? 'img' : undefined}
        size={px}
        strokeWidth={strokeWidth}
      />
    </motion.span>
  );
});
