'use client';

import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/utils/cn';
import { shouldPlayIconAnimation, useIconConfig } from '../IconConfigContext';
import { Icon } from '../static/Icon';
import type { IconSizeInput, IconStatus } from '../types';
import { ICON_STATUS_SPECS } from './statusMap';

export interface StatusIconProps {
  readonly status: IconStatus;
  readonly size?: IconSizeInput;
  /** Show localized semantic status text next to icon (recommended for accessibility). */
  readonly showLabel?: boolean;
  /** Custom accessible/visible label overriding default i18n status label. */
  readonly label?: string;
  /** Disable motion explicitly (e.g. inside dense tables with hundreds of rows). */
  readonly animate?: boolean;
  readonly className?: string;
}

/**
 * Semantic status icon mapping all 17 system/network/task states consistently.
 * Automatically disables animation when off-screen, hidden, reduced-motion, or low-performance.
 */
export function StatusIcon({
  status,
  size = 'md',
  showLabel = false,
  label,
  animate = true,
  className,
}: StatusIconProps): ReactElement {
  const { t } = useTranslation('common');
  const config = useIconConfig();
  const ref = useRef<HTMLSpanElement>(null);
  const [inView, setInView] = useState(true);

  const spec = ICON_STATUS_SPECS[status];
  const resolvedLabel = label ?? t(spec.labelKey as never);
  const hasMotion = animate && spec.motionKind !== 'none';

  useEffect(() => {
    if (!hasMotion || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const el = ref.current;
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
  }, [hasMotion]);

  const isEssentialLoop =
    status === 'loading' ||
    status === 'connecting' ||
    status === 'reconnecting' ||
    status === 'recording';

  const shouldSpinOrPulse =
    hasMotion &&
    shouldPlayIconAnimation(config, {
      trigger: 'loop',
      essential: isEssentialLoop,
      disabled: status === 'disabled',
      inView,
    });

  const motionClass = shouldSpinOrPulse
    ? spec.motionKind === 'spin'
      ? 'animate-spin motion-reduce:animate-none'
      : 'animate-pulse motion-reduce:animate-none'
    : undefined;

  return (
    <span
      className={cn('inline-flex shrink-0 items-center gap-1.5 align-middle', className)}
      data-slot="status-icon"
      data-status={status}
      ref={ref}
      role={showLabel ? 'status' : undefined}
    >
      <Icon
        className={motionClass}
        disabled={status === 'disabled'}
        icon={spec.icon}
        label={showLabel ? undefined : resolvedLabel}
        size={size}
        tone={spec.tone}
      />
      {showLabel && (
        <span className="text-(--dt-font-size-secondary) font-medium text-foreground">
          {resolvedLabel}
        </span>
      )}
    </span>
  );
}
