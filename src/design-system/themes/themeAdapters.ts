import { GLASS_SHADER_PRESETS, type GlassShaderUniforms } from '@/design-system/materials';
import type { ContrastMode, ResolvedTheme, ThemeSnapshot } from './themeContract';

export const RESERVED_ADAPTER_TARGETS = [
  'monaco-editor',
  'echarts',
  'jiggicons',
  'tanstack-table',
  'glsl-shader',
  'konva',
  'xterm',
] as const;

export type ReservedAdapterTarget = (typeof RESERVED_ADAPTER_TARGETS)[number];

export interface ThirdPartyThemeAdapter {
  readonly id: string;
  readonly onThemeChange: (snapshot: ThemeSnapshot) => void;
}

export interface ReservedAdapterThemeMap {
  readonly monacoTheme: 'desktop-tools-light' | 'desktop-tools-dark' | 'hc-light' | 'hc-black';
  readonly echartsTheme: 'desktop-tools-light' | 'desktop-tools-dark';
  readonly jiggiconsTone: 'light' | 'dark';
  readonly tanstackTableTheme: 'light' | 'dark';
  readonly glslGlassUniforms: GlassShaderUniforms;
  readonly konvaSurfaceScheme: 'light' | 'dark';
  readonly xtermColorScheme: 'desktop-tools-light' | 'desktop-tools-dark';
}

const registeredAdapters = new Map<string, ThirdPartyThemeAdapter>();

/**
 * Registers a third-party UI/canvas/editor adapter to receive unified global theme updates.
 * Returns a cleanup disposer so components unregister cleanly on unmount.
 */
export function registerThemeAdapter(adapter: ThirdPartyThemeAdapter): () => void {
  registeredAdapters.set(adapter.id, adapter);
  return () => {
    const existing = registeredAdapters.get(adapter.id);
    if (existing === adapter) {
      registeredAdapters.delete(adapter.id);
    }
  };
}

export function notifyThemeAdapters(snapshot: ThemeSnapshot): void {
  for (const adapter of registeredAdapters.values()) {
    try {
      adapter.onThemeChange(snapshot);
    } catch {
      // Isolate third-party adapter failures so theme switching never breaks.
    }
  }
}

export function getRegisteredAdapterIds(): readonly string[] {
  return Array.from(registeredAdapters.keys());
}

/**
 * Resolves unified theme mappings for future specialized libraries without
 * prematurely installing their dependencies in TASK-004.
 */
export function resolveReservedAdapterThemes(
  resolvedTheme: ResolvedTheme,
  contrast: ContrastMode,
): ReservedAdapterThemeMap {
  const isDark = resolvedTheme === 'dark';

  return {
    monacoTheme:
      contrast === 'high'
        ? isDark
          ? 'hc-black'
          : 'hc-light'
        : isDark
          ? 'desktop-tools-dark'
          : 'desktop-tools-light',
    echartsTheme: isDark ? 'desktop-tools-dark' : 'desktop-tools-light',
    jiggiconsTone: resolvedTheme,
    tanstackTableTheme: resolvedTheme,
    glslGlassUniforms: GLASS_SHADER_PRESETS[resolvedTheme],
    konvaSurfaceScheme: resolvedTheme,
    xtermColorScheme: isDark ? 'desktop-tools-dark' : 'desktop-tools-light',
  };
}
