import { DEFAULT_DENSITY_MODE, DENSITY_MODES, type DensityMode } from './densityTokens';

/**
 * LocalStorage mirror key used purely for synchronous pre-paint initialization
 * to eliminate layout jumps before Rust authoritative settings hydrate.
 */
export const DENSITY_MIRROR_STORAGE_KEY = 'desktop-tools.density.mode';

const DENSITY_TRANSITION_DURATION_MS = 160;
let transitionCleanupTimer: ReturnType<typeof setTimeout> | null = null;

export function isDensityMode(value: unknown): value is DensityMode {
  return typeof value === 'string' && (DENSITY_MODES as readonly string[]).includes(value);
}

export function parseDensityMode(value: unknown): DensityMode {
  return isDensityMode(value) ? value : DEFAULT_DENSITY_MODE;
}

export function readMirroredDensityMode(): DensityMode {
  if (typeof window === 'undefined') {
    return DEFAULT_DENSITY_MODE;
  }
  try {
    return parseDensityMode(window.localStorage.getItem(DENSITY_MIRROR_STORAGE_KEY));
  } catch {
    return DEFAULT_DENSITY_MODE;
  }
}

export function writeMirroredDensityMode(mode: DensityMode): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(DENSITY_MIRROR_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write errors in restricted webviews.
  }
}

export interface ApplyDensityDomOptions {
  readonly animate?: boolean;
  readonly reducedMotion?: boolean;
}

/**
 * Applies the active global density to `<html data-density="...">` so all CSS variables
 * and document-body Portals (Dialog, Tooltip, Select, Menu) inherit density without remounting.
 */
export function applyDensityToDocument(
  mode: DensityMode,
  options: ApplyDensityDomOptions = {},
): void {
  if (typeof document === 'undefined') {
    return;
  }

  const root = document.documentElement;
  const previous = root.dataset.density;
  const shouldAnimate = Boolean(options.animate) && !options.reducedMotion && previous !== mode;

  if (transitionCleanupTimer !== null) {
    clearTimeout(transitionCleanupTimer);
    transitionCleanupTimer = null;
  }

  if (shouldAnimate) {
    root.dataset.densityTransition = 'active';
    transitionCleanupTimer = setTimeout(() => {
      delete root.dataset.densityTransition;
      transitionCleanupTimer = null;
    }, DENSITY_TRANSITION_DURATION_MS);
  } else {
    delete root.dataset.densityTransition;
  }

  root.dataset.density = mode;
}

export interface ScopedDensityAttributes {
  readonly 'data-density': DensityMode;
  readonly 'data-density-locked'?: 'true';
}

/**
 * Helper attributes for containers that explicitly isolate density from the global root
 * (e.g., side-by-side comparison panes or fixed-geometry capture overlays).
 */
export function getScopedDensityAttributes(
  mode: DensityMode,
  locked = false,
): ScopedDensityAttributes {
  return locked
    ? { 'data-density': mode, 'data-density-locked': 'true' }
    : { 'data-density': mode };
}
