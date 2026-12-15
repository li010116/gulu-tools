import type { ReactElement } from 'react';

export type LabSectionGroup =
  'overview' | 'foundations' | 'components' | 'motion-materials' | 'quality' | 'runtime';

export type LabSectionId =
  | 'overview'
  | 'tokens'
  | 'themes'
  | 'density'
  | 'ui-gallery'
  | 'devl-gallery'
  | 'icons'
  | 'motion'
  | 'materials'
  | 'shaders'
  | 'localization'
  | 'accessibility'
  | 'layout'
  | 'windows'
  | 'desktop'
  | 'performance';

export type LabControlType =
  | 'boolean'
  | 'string'
  | 'number'
  | 'enum'
  | 'select'
  | 'color'
  | 'slider'
  | 'size'
  | 'icon'
  | 'object'
  | 'array';

export interface LabControlOption {
  readonly label: string;
  readonly value: string;
}

export interface LabPropControl {
  readonly name: string;
  readonly label: string;
  readonly type: LabControlType;
  readonly description?: string;
  readonly options?: readonly LabControlOption[];
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly defaultValue: unknown;
}

export type ComponentCategory =
  | 'actions'
  | 'inputs'
  | 'selection'
  | 'navigation'
  | 'overlays'
  | 'layout'
  | 'data-display'
  | 'feedback'
  | 'devl'
  | 'desktop'
  | 'effects-icons';

export interface ComponentStory {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly codeSnippet: string;
}

export interface ComponentStatePreset {
  readonly state: string;
  readonly label: string;
  readonly propsPatch: Readonly<Record<string, unknown>>;
  readonly simulatedVisual?: boolean;
  readonly note?: string;
}

export interface ComponentDocSpec {
  readonly useCases: readonly string[];
  readonly limitations: readonly string[];
  readonly importPath: string;
  readonly sourcePath: string;
  readonly dependencies: readonly string[];
  readonly license: string;
  readonly themeAware: boolean;
  readonly densityAware: boolean;
  readonly i18nAware: boolean;
  readonly accessibilityNotes: string;
  readonly developmentStatus: 'stable' | 'adapter' | 'beta';
}

export interface ComponentRenderContext {
  readonly portalContainer: HTMLElement | null;
  readonly simulatedState?: string;
}

export interface ComponentRegistryEntry {
  readonly id: string;
  readonly name: string;
  readonly category: ComponentCategory;
  readonly description: string;
  readonly source: 'coss-ui' | 'devl' | 'base-ui' | 'desktop-tools' | 'motion' | 'lucide';
  readonly originUrl?: string;
  readonly keywords: readonly string[];
  readonly defaultProps: Readonly<Record<string, unknown>>;
  readonly controls: readonly LabPropControl[];
  readonly stories: readonly ComponentStory[];
  readonly stateMatrix: readonly ComponentStatePreset[];
  readonly docs: ComponentDocSpec;
  readonly render: (
    props: Readonly<Record<string, unknown>>,
    ctx: ComponentRenderContext,
  ) => ReactElement;
}

export interface PlannedComponentNote {
  readonly name: string;
  readonly category: string;
  readonly targetTask: string;
  readonly reason: string;
}

export interface DevlGalleryItem {
  readonly id: string;
  readonly name: string;
  readonly officialUrl: string;
  readonly sourcePath: string;
  readonly installCmd: string;
  readonly purpose: string;
  readonly adaptersDone: string;
  readonly dependencies: readonly string[];
  readonly limitations: string;
  readonly usedInModules: readonly string[];
  readonly installed: boolean;
  readonly license: string;
  readonly labComponentId?: string;
}

export type SandboxThemeMode = 'inherit' | 'light' | 'dark' | 'high-contrast';
export type SandboxDensityMode = 'inherit' | 'compact' | 'standard' | 'comfortable';
export type SandboxLocaleMode = 'inherit' | 'zh-CN' | 'zh-TW' | 'en-US' | 'pseudo';
export type SandboxMotionMode = 'inherit' | 'full' | 'reduced' | 'off';
export type SandboxMaterialMode = 'inherit' | 'solid' | 'css-glass' | 'glsl-glass';

export type ViewportPreset =
  'auto' | '800x600' | '1024x768' | '1280x800' | '1440x900' | '1920x1080' | 'custom';

export type LabBackgroundKind =
  'app-canvas' | 'solid' | 'grid' | 'checkerboard' | 'gradient' | 'local-image';

export type LabBottomTab = 'props' | 'code' | 'docs' | 'diagnostics';
