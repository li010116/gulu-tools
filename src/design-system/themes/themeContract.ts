export const THEME_MODES = ['light', 'dark', 'system'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
export type ResolvedTheme = 'light' | 'dark';

export const CONTRAST_MODES = ['normal', 'high'] as const;
export type ContrastMode = (typeof CONTRAST_MODES)[number];
export type ContrastPreference = 'system' | ContrastMode;

export type ReducedMotionPreference = 'system' | 'reduce' | 'no-preference';

export type ThemeSyncSource = 'init' | 'local' | 'system' | 'cross-window';

export interface ThemeTransitionOrigin {
  readonly x: number;
  readonly y: number;
}

export interface SystemAccessibilityState {
  readonly systemHighContrast: boolean;
  readonly forcedColors: boolean;
  readonly systemReducedMotion: boolean;
}

export interface ThemeSnapshot {
  readonly mode: ThemeMode;
  readonly systemTheme: ResolvedTheme;
  readonly resolvedTheme: ResolvedTheme;
  readonly contrast: ContrastMode;
  readonly forcedColors: boolean;
  readonly reducedMotion: boolean;
  readonly revision: number;
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function parseThemeMode(value: unknown): ThemeMode {
  return isThemeMode(value) ? value : 'system';
}

export function resolveEffectiveTheme(mode: ThemeMode, systemTheme: ResolvedTheme): ResolvedTheme {
  return mode === 'system' ? systemTheme : mode;
}

export function resolveSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function resolveThemeMode(mode: ThemeMode): ResolvedTheme {
  return resolveEffectiveTheme(mode, resolveSystemTheme());
}

export function detectSystemAccessibility(): SystemAccessibilityState {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return {
      systemHighContrast: false,
      forcedColors: false,
      systemReducedMotion: false,
    };
  }

  return {
    systemHighContrast: window.matchMedia('(prefers-contrast: more)').matches,
    forcedColors: window.matchMedia('(forced-colors: active)').matches,
    systemReducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
}

/**
 * Accessibility priority order:
 * 1. OS `forced-colors` (always enforces high contrast to respect Windows High Contrast)
 * 2. Explicit user manual contrast override (`normal` / `high`)
 * 3. OS `prefers-contrast: more`
 */
export function resolveContrastMode(
  preference: ContrastPreference,
  accessibility: Pick<SystemAccessibilityState, 'forcedColors' | 'systemHighContrast'>,
): ContrastMode {
  if (accessibility.forcedColors) {
    return 'high';
  }
  if (preference !== 'system') {
    return preference;
  }
  return accessibility.systemHighContrast ? 'high' : 'normal';
}

export function resolveReducedMotion(
  preference: ReducedMotionPreference,
  systemReducedMotion: boolean,
): boolean {
  if (preference === 'reduce') {
    return true;
  }
  if (preference === 'no-preference') {
    return false;
  }
  return systemReducedMotion;
}

export function getNextThemeMode(current: ThemeMode): ThemeMode {
  const index = THEME_MODES.indexOf(current);
  const nextIndex = index === -1 ? 0 : (index + 1) % THEME_MODES.length;
  return THEME_MODES[nextIndex] ?? 'system';
}
