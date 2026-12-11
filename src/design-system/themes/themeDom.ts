import {
  parseThemeMode,
  type ContrastMode,
  type ResolvedTheme,
  type ThemeMode,
} from './themeContract';

/**
 * Read-only mirror key used by `index.html` pre-paint script to eliminate FOUC before Tauri IPC resolves.
 * Rust `storage/settings` remains the single authoritative persistence store on desktop.
 */
export const THEME_MIRROR_STORAGE_KEY = 'desktop-tools.theme.mode';

export interface ThemeDomState {
  readonly resolvedTheme: ResolvedTheme;
  readonly contrast: ContrastMode;
  readonly forcedColors: boolean;
  readonly reducedMotion: boolean;
}

export function readMirroredThemeMode(): ThemeMode {
  if (typeof window === 'undefined') {
    return 'system';
  }
  try {
    return parseThemeMode(window.localStorage.getItem(THEME_MIRROR_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export function writeMirroredThemeMode(mode: ThemeMode): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(THEME_MIRROR_STORAGE_KEY, mode);
  } catch {
    // Ignore storage failures in restricted webview contexts.
  }
}

export function applyThemeToDocument(state: ThemeDomState): void {
  if (typeof document === 'undefined') {
    return;
  }

  const root = document.documentElement;
  root.dataset.theme = state.resolvedTheme;
  root.classList.toggle('dark', state.resolvedTheme === 'dark');
  root.style.colorScheme = state.resolvedTheme;
  root.dataset.contrast = state.contrast;
  root.dataset.forcedColors = state.forcedColors ? 'true' : 'false';
  root.dataset.reducedMotion = state.reducedMotion ? 'true' : 'false';
}
