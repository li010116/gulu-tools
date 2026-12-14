import type { LucideIcon } from 'lucide-react';
import type { IconSizeToken, IconStrokeToken } from '@/design-system/tokens';

export type IconTone =
  'default' | 'muted' | 'primary' | 'accent' | 'success' | 'warning' | 'error' | 'info';

export type IconSizeInput = IconSizeToken | 'density' | number;

export type IconTrigger = 'hover' | 'press' | 'active' | 'state-change' | 'loop' | 'manual';

export type IconStatus =
  | 'idle'
  | 'loading'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'running'
  | 'stopped'
  | 'paused'
  | 'recording'
  | 'success'
  | 'warning'
  | 'error'
  | 'timeout'
  | 'disabled'
  | 'permission-denied'
  | 'unavailable';

export type IconCategory =
  'navigation' | 'actions' | 'desktop' | 'system-network' | 'devtools' | 'capture';

export type IconSourceKind =
  'lucide' | 'animate-ui-pattern' | 'jiggicons-free' | 'simple-icons' | 'custom-svg';

export interface IconCatalogEntry {
  readonly id: string;
  readonly name: string;
  readonly category: IconCategory;
  readonly component: LucideIcon;
  readonly lucideName: string;
  readonly labelKey: string;
  readonly source: IconSourceKind;
  readonly keywords: readonly string[];
}

export type AnimatedIconPresetName =
  | 'refresh'
  | 'sync'
  | 'activity'
  | 'bell'
  | 'copy'
  | 'check'
  | 'trash'
  | 'search'
  | 'lock'
  | 'settings'
  | 'terminal'
  | 'download'
  | 'upload'
  | 'record'
  | 'sparkles'
  | 'radar';

export type GlassIconName =
  | 'home'
  | 'process'
  | 'monitor'
  | 'frp'
  | 'api'
  | 'clipboard'
  | 'launcher'
  | 'capture'
  | 'settings'
  | 'component-lab'
  | 'shield'
  | 'folder';

export type BrandIconName =
  | 'windows'
  | 'github'
  | 'gitlab'
  | 'gitee'
  | 'mysql'
  | 'redis'
  | 'docker'
  | 'frp'
  | 'nginx'
  | 'nodejs'
  | 'java'
  | 'python'
  | 'rust';

export type NativeIconKind =
  'exe' | 'file' | 'folder' | 'shortcut' | 'system-app' | 'installed-app';

export interface NativeIconDescriptor {
  readonly kind: NativeIconKind;
  /** Optional Windows path or extension used by future native extractor / current fallback matcher. */
  readonly extension?: string;
  readonly targetPath?: string;
  readonly cacheKey?: string;
  readonly dpiScale?: number;
}

export interface IconRuntimeConfig {
  readonly animatedIcons: boolean;
  readonly pauseNonEssentialAnimations: boolean;
  readonly glassIcons: boolean;
  readonly lowPerformanceMode: boolean;
  readonly reducedMotion: boolean;
  readonly highContrast: boolean;
  readonly forcedColors: boolean;
  readonly windowVisible: boolean;
  readonly resolvedTheme: 'light' | 'dark';
}

export interface StaticIconBaseProps {
  readonly size?: IconSizeInput;
  readonly stroke?: IconStrokeToken | number;
  readonly tone?: IconTone;
  readonly disabled?: boolean;
  /** Optional accessible name; when omitted icon is marked aria-hidden="true". */
  readonly label?: string;
  readonly className?: string;
}
