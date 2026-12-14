'use client';

import {
  Activity,
  Camera,
  ClipboardList,
  FlaskConical,
  Folder,
  Home,
  Network,
  Search,
  Settings,
  Shield,
  Waypoints,
  Webhook,
  type LucideIcon,
} from 'lucide-react';
import { useId, type ReactElement } from 'react';
import { ICON_GLASS_MIN_FULL_SIZE, resolveIconSizePx } from '@/design-system/tokens';
import { cn } from '@/shared/utils/cn';
import { shouldRenderGlassLayers, useIconConfig } from '../IconConfigContext';
import { Icon } from '../static/Icon';
import type { GlassIconName, IconSizeInput } from '../types';

const GLASS_FALLBACK_ICONS: Record<GlassIconName, LucideIcon> = {
  home: Home,
  process: Network,
  monitor: Activity,
  frp: Waypoints,
  api: Webhook,
  clipboard: ClipboardList,
  launcher: Search,
  capture: Camera,
  settings: Settings,
  'component-lab': FlaskConical,
  shield: Shield,
  folder: Folder,
};

export interface GlassIconProps {
  readonly name: GlassIconName;
  readonly size?: IconSizeInput;
  /** Accessible label; omitted marks decorative svg aria-hidden="true". */
  readonly label?: string;
  /** Force simplified outline fallback regardless of size or quality setting. */
  readonly simplified?: boolean;
  readonly className?: string;
}

function renderInnerGlyph(name: GlassIconName, accentUrl: string): ReactElement {
  switch (name) {
    case 'home':
      return (
        <path
          d="M7.5 12.2 12 8.4l4.5 3.8v4.3a1 1 0 0 1-1 1h-2.2v-2.6h-2.6v2.6H8.5a1 1 0 0 1-1-1z"
          fill={accentUrl}
        />
      );
    case 'process':
      return (
        <g fill="none" stroke={accentUrl} strokeLinecap="round" strokeWidth="1.6">
          <circle cx="12" cy="8" r="1.7" />
          <circle cx="8.2" cy="15.5" r="1.5" />
          <circle cx="15.8" cy="15.5" r="1.5" />
          <path d="M11.1 9.5 9 14.1m3.9-4.6 2.1 4.6" />
        </g>
      );
    case 'monitor':
      return (
        <path
          d="M6.8 12.6h2.2l1.6-3.4 2.3 5.6 1.7-3.4h2.6"
          fill="none"
          stroke={accentUrl}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.75"
        />
      );
    case 'frp':
      return (
        <g fill="none" stroke={accentUrl} strokeLinecap="round" strokeWidth="1.6">
          <circle cx="8" cy="12" r="1.7" />
          <circle cx="16" cy="12" r="1.7" />
          <path d="M9.7 12h4.6M12 8.2v7.6" />
        </g>
      );
    case 'api':
      return (
        <path
          d="M9.5 9.2 7 12l2.5 2.8m5-5.6L17 12l-2.5 2.8m-1.6-6.2-1.8 6.8"
          fill="none"
          stroke={accentUrl}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.65"
        />
      );
    case 'clipboard':
      return (
        <g fill="none" stroke={accentUrl} strokeLinecap="round" strokeWidth="1.6">
          <rect height="9.2" rx="1.6" width="7.8" x="8.1" y="8" />
          <path d="M10.2 8V7.2a1.2 1.2 0 0 1 1.2-1.2h1.2a1.2 1.2 0 0 1 1.2 1.2V8m-3.4 3.4h3.2m-3.2 2.4h2.2" />
        </g>
      );
    case 'launcher':
      return (
        <g fill="none" stroke={accentUrl} strokeLinecap="round" strokeWidth="1.75">
          <circle cx="11.2" cy="11.2" r="3.4" />
          <path d="m13.8 13.8 2.8 2.8" />
        </g>
      );
    case 'capture':
      return (
        <g fill="none" stroke={accentUrl} strokeLinecap="round" strokeWidth="1.6">
          <path d="M7.5 9.8V8.4a1 1 0 0 1 1-1H10m4 0h1.5a1 1 0 0 1 1 1v1.4m0 4.4v1.4a1 1 0 0 1-1 1H14m-4 0H8.5a1 1 0 0 1-1-1v-1.4" />
          <circle cx="12" cy="12" r="1.9" />
        </g>
      );
    case 'settings':
      return (
        <g fill="none" stroke={accentUrl} strokeLinecap="round" strokeWidth="1.6">
          <circle cx="12" cy="12" r="2.2" />
          <path d="M12 7.2v1.3m0 7v1.3M7.2 12h1.3m7 0h1.3M8.6 8.6l.9.9m5 5 .9.9m0-6.8-.9.9m-5 5-.9.9" />
        </g>
      );
    case 'component-lab':
      return (
        <path
          d="M10.3 7.5h3.4m-2.7 0v3.1l-3 4.8a1 1 0 0 0 .85 1.53h6.3a1 1 0 0 0 .85-1.53l-3-4.8V7.5"
          fill="none"
          stroke={accentUrl}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.6"
        />
      );
    case 'shield':
      return (
        <path
          d="M12 7.2 16.5 9v3.1c0 2.7-1.9 4.7-4.5 5.6-2.6-.9-4.5-2.9-4.5-5.6V9z"
          fill={accentUrl}
          fillOpacity={0.28}
          stroke={accentUrl}
          strokeLinejoin="round"
          strokeWidth="1.5"
        />
      );
    case 'folder':
      return (
        <path
          d="M7.2 9a1.2 1.2 0 0 1 1.2-1.2h2.2l1.2 1.2h3.8a1.2 1.2 0 0 1 1.2 1.2v4.8a1.2 1.2 0 0 1-1.2 1.2H8.4a1.2 1.2 0 0 1-1.2-1.2z"
          fill={accentUrl}
          fillOpacity={0.32}
          stroke={accentUrl}
          strokeLinejoin="round"
          strokeWidth="1.5"
        />
      );
  }
}

/**
 * Multi-layer SVG Glass Icon (CSS/SVG visual depth only — distinct from TASK-010 real-time GLSL refraction).
 * Uses React `useId()` to isolate `<defs>` IDs, simplifies under 20px, and degrades to crisp outline in high-contrast / low-perf modes.
 */
export function GlassIcon({
  name,
  size = 'xl',
  label,
  simplified = false,
  className,
}: GlassIconProps): ReactElement {
  const config = useIconConfig();
  const rawUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const px = size === 'density' ? 24 : resolveIconSizePx(size);

  const canRenderGlass =
    !simplified && shouldRenderGlassLayers(config, px, ICON_GLASS_MIN_FULL_SIZE);

  if (!canRenderGlass) {
    const Fallback = GLASS_FALLBACK_ICONS[name];
    return <Icon className={className} icon={Fallback} label={label} size={px} tone="primary" />;
  }

  const plateGradId = `dt-glass-plate-${rawUid}`;
  const specularGradId = `dt-glass-spec-${rawUid}`;
  const accentGradId = `dt-glass-accent-${rawUid}`;
  const glowFilterId = `dt-glass-glow-${rawUid}`;

  return (
    <svg
      aria-hidden={label ? undefined : true}
      aria-label={label || undefined}
      className={cn('inline-block shrink-0 align-middle select-none', className)}
      data-glass-icon={name}
      data-slot="glass-icon"
      height={px}
      role={label ? 'img' : undefined}
      viewBox="0 0 24 24"
      width={px}
    >
      <defs>
        <linearGradient id={plateGradId} x1="0%" x2="100%" y1="0%" y2="100%">
          <stop offset="0%" style={{ stopColor: 'var(--dt-icon-glass-plate-start)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--dt-icon-glass-plate-end)' }} />
        </linearGradient>
        <linearGradient id={specularGradId} x1="0%" x2="0%" y1="0%" y2="100%">
          <stop offset="0%" style={{ stopColor: 'var(--dt-icon-glass-specular)' }} />
          <stop offset="100%" stopColor="transparent" />
        </linearGradient>
        <linearGradient id={accentGradId} x1="0%" x2="100%" y1="0%" y2="100%">
          <stop offset="0%" style={{ stopColor: 'var(--dt-icon-glass-core)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--dt-icon-glass-accent)' }} />
        </linearGradient>
        <filter height="140%" id={glowFilterId} width="140%" x="-20%" y="-20%">
          <feGaussianBlur in="SourceAlpha" result="blur" stdDeviation="0.9" />
          <feOffset dx="0" dy="0.8" in="blur" result="offsetBlur" />
          <feComponentTransfer>
            <feFuncA slope="0.2" type="linear" />
          </feComponentTransfer>
          <feMerge>
            <feMergeNode />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Back tilted accent shard for optical depth */}
      <rect
        fill={`url(#${accentGradId})`}
        fillOpacity={0.22}
        height="16"
        rx="5"
        transform="rotate(-7 12 12)"
        width="16"
        x="4.5"
        y="4.2"
      />

      {/* Frosted glass front plate */}
      <rect
        fill={`url(#${plateGradId})`}
        filter={`url(#${glowFilterId})`}
        height="18"
        rx="5.5"
        stroke="var(--dt-icon-glass-edge)"
        strokeWidth="1"
        width="18"
        x="3"
        y="3"
      />

      {/* Top edge specular reflection */}
      <path
        d="M5.5 4.2h13"
        fill="none"
        stroke={`url(#${specularGradId})`}
        strokeLinecap="round"
        strokeWidth="1"
      />

      {/* Inner sharp foreground glyph */}
      {renderInnerGlyph(name, `url(#${accentGradId})`)}
    </svg>
  );
}
