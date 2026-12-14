'use client';

import { animate, motion, useMotionValue } from 'motion/react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { MOTION_SPRINGS, useMotionPreference } from '@/design-system/motion';
import { cn } from '@/shared/utils/cn';

export type GestureDropStatus = 'idle' | 'over-valid' | 'over-invalid' | 'dropped' | 'cancelled';

export interface GestureSurfaceProps {
  /** Element rendered inside the draggable surface. */
  readonly dragLabel: ReactNode;
  /** Accessible description for screen readers and keyboard instructions. */
  readonly ariaLabel: string;
  /** Drop target container ref used to classify valid vs invalid drop state. */
  readonly dropTargetRef: React.RefObject<HTMLElement | null>;
  /** Called whenever a drag succeeds on the target zone. */
  readonly onDropCommit?: () => void;
  /** Called whenever a drag is cancelled (via Escape or outside release). */
  readonly onStatusChange?: (status: GestureDropStatus) => void;
  readonly className?: string;
}

/**
 * Interactive pointer gesture surface with tactile lift, drop-target validation,
 * spring snap-back on cancel, and deterministic `Escape` cancellation.
 */
export function GestureSurface({
  dragLabel,
  ariaLabel,
  dropTargetRef,
  onDropCommit,
  onStatusChange,
  className,
}: GestureSurfaceProps): ReactElement {
  const { effectiveMode } = useMotionPreference();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<GestureDropStatus>('idle');
  const startPointRef = useRef<{ readonly x: number; readonly y: number } | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const surfaceRef = useRef<HTMLButtonElement | null>(null);

  const emitStatus = useCallback(
    (next: GestureDropStatus) => {
      setStatus(next);
      onStatusChange?.(next);
    },
    [onStatusChange],
  );

  const snapHome = useCallback(() => {
    if (effectiveMode === 'off') {
      x.jump(0);
      y.jump(0);
      return;
    }
    animate(x, 0, {
      type: 'spring',
      stiffness: MOTION_SPRINGS.snappy.stiffness,
      damping: MOTION_SPRINGS.snappy.damping,
      mass: MOTION_SPRINGS.snappy.mass,
    });
    animate(y, 0, {
      type: 'spring',
      stiffness: MOTION_SPRINGS.snappy.stiffness,
      damping: MOTION_SPRINGS.snappy.damping,
      mass: MOTION_SPRINGS.snappy.mass,
    });
  }, [effectiveMode, x, y]);

  const cancelDrag = useCallback(() => {
    if (!dragging) {
      return;
    }
    if (
      pointerIdRef.current !== null &&
      surfaceRef.current?.hasPointerCapture(pointerIdRef.current)
    ) {
      surfaceRef.current.releasePointerCapture(pointerIdRef.current);
    }
    pointerIdRef.current = null;
    startPointRef.current = null;
    setDragging(false);
    snapHome();
    emitStatus('cancelled');
  }, [dragging, emitStatus, snapHome]);

  useEffect(() => {
    if (!dragging) {
      return;
    }
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        cancelDrag();
      }
    };
    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, [cancelDrag, dragging]);

  const isInsideDropZone = (clientX: number, clientY: number): boolean => {
    const rect = dropTargetRef.current?.getBoundingClientRect();
    if (!rect) {
      return false;
    }
    return (
      clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
    );
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (event.button !== 0) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerIdRef.current = event.pointerId;
    startPointRef.current = { x: event.clientX, y: event.clientY };
    setDragging(true);
    emitStatus('over-invalid');
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (!dragging || !startPointRef.current) {
      return;
    }
    x.set(event.clientX - startPointRef.current.x);
    y.set(event.clientY - startPointRef.current.y);
    const over = isInsideDropZone(event.clientX, event.clientY);
    const nextStatus: GestureDropStatus = over ? 'over-valid' : 'over-invalid';
    if (nextStatus !== status) {
      emitStatus(nextStatus);
    }
  };

  const finishPointerDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    cancelled: boolean,
  ): void => {
    if (!dragging) {
      return;
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    pointerIdRef.current = null;
    startPointRef.current = null;
    setDragging(false);

    const validDrop = !cancelled && isInsideDropZone(event.clientX, event.clientY);
    snapHome();

    if (validDrop) {
      emitStatus('dropped');
      onDropCommit?.();
    } else {
      emitStatus('cancelled');
    }
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelDrag();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      emitStatus('dropped');
      onDropCommit?.();
    }
  };

  return (
    <motion.button
      aria-label={ariaLabel}
      className={cn(
        'relative inline-flex cursor-grab items-center justify-between gap-2 rounded-md border border-(--dt-border-strong) bg-card px-3 py-2 text-left text-(--dt-font-size-body) text-foreground shadow-xs select-none touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        dragging && 'z-20 cursor-grabbing border-primary shadow-lg',
        status === 'over-valid' &&
          'border-(--dt-status-success) ring-2 ring-(--dt-status-success)/35',
        className,
      )}
      data-gesture-status={status}
      onKeyDown={handleKeyDown}
      onPointerCancel={(e) => finishPointerDrag(e, true)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointerDrag(e, false)}
      ref={surfaceRef}
      style={{
        x,
        y,
        scale: dragging && effectiveMode === 'full' ? 1.03 : 1,
      }}
      type="button"
    >
      {dragLabel}
    </motion.button>
  );
}
