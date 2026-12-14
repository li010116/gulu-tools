'use client';

import type { JiggiconAnimate, JiggiconComponent, JiggiconVariant } from 'jiggicons-react';
import BellJiggicon from 'jiggicons-react/icons/bell';
import BugJiggicon from 'jiggicons-react/icons/bug';
import CameraJiggicon from 'jiggicons-react/icons/camera';
import ClockJiggicon from 'jiggicons-react/icons/clock';
import FolderJiggicon from 'jiggicons-react/icons/folder';
import GlobeJiggicon from 'jiggicons-react/icons/globe';
import KeyJiggicon from 'jiggicons-react/icons/key';
import LockJiggicon from 'jiggicons-react/icons/lock';
import type { ReactElement } from 'react';
import { ICON_GLASS_MIN_FULL_SIZE, resolveIconSizePx } from '@/design-system/tokens';
import { cn } from '@/shared/utils/cn';
import { shouldRenderGlassLayers, useIconConfig } from '../IconConfigContext';
import type { IconSizeInput } from '../types';

export type FreeJiggiconName =
  'folder' | 'bell' | 'globe' | 'camera' | 'bug' | 'key' | 'lock' | 'clock';

const FREE_JIGGICON_COMPONENTS: Record<FreeJiggiconName, JiggiconComponent> = {
  folder: FolderJiggicon,
  bell: BellJiggicon,
  globe: GlobeJiggicon,
  camera: CameraJiggicon,
  bug: BugJiggicon,
  key: KeyJiggicon,
  lock: LockJiggicon,
  clock: ClockJiggicon,
};

export interface JiggiconAdapterProps {
  /** Icon name from the verified 80-icon commercially free tier of `jiggicons-react`. */
  readonly name: FreeJiggiconName;
  /** Preferred variant (`glass`, `duotone`, `outline`, `solid`, `tonal`). Automatically degrades in high-contrast / low-perf / small sizes. */
  readonly variant?: JiggiconVariant;
  readonly size?: IconSizeInput;
  readonly animate?: JiggiconAnimate;
  /** Accessible title (omitted marks decorative aria-hidden="true"). */
  readonly title?: string;
  readonly className?: string;
}

/**
 * Adapter integrating `jiggicons-react` (free tier) into Desktop Tools' global Theme,
 * Accessibility, Performance, and Visibility controls. Audio stays disabled (`sound={false}`).
 */
export function JiggiconAdapter({
  name,
  variant = 'glass',
  size = 'xl',
  animate = 'hover',
  title,
  className,
}: JiggiconAdapterProps): ReactElement {
  const config = useIconConfig();
  const Component = FREE_JIGGICON_COMPONENTS[name];
  const px = size === 'density' ? 20 : resolveIconSizePx(size);

  const allowGlass = shouldRenderGlassLayers(config, px, ICON_GLASS_MIN_FULL_SIZE);
  const resolvedVariant: JiggiconVariant =
    variant === 'glass' && !allowGlass
      ? config.highContrast || config.forcedColors
        ? 'outline'
        : 'duotone'
      : variant;

  const canPlayMotion =
    config.windowVisible &&
    config.animatedIcons &&
    !config.reducedMotion &&
    !(config.pauseNonEssentialAnimations && animate === 'hover');

  const resolvedAnimate: JiggiconAnimate = canPlayMotion ? animate : 'none';

  return (
    <Component
      animate={resolvedAnimate}
      className={cn('inline-block shrink-0 align-middle', className)}
      data-slot="jiggicon"
      size={px}
      sound={false}
      title={title}
      variant={resolvedVariant}
    />
  );
}
