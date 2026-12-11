import { flushSync } from 'react-dom';
import type { ThemeTransitionOrigin } from './themeContract';

export interface ThemeTransitionOptions {
  readonly skipAnimation: boolean;
  readonly origin?: ThemeTransitionOrigin;
  readonly durationMs?: number;
}

const DEFAULT_THEME_TRANSITION_DURATION_MS = 260;

let activeTransition: ViewTransition | null = null;

/**
 * Computes percentage-based `circle()` clip-path keyframes to avoid Chromium / WebView2
 * fractional DPI scaling offset bugs (e.g. Windows 125% / 150% display scale).
 */
export function computeRadialClipKeyframes(
  viewportWidth: number,
  viewportHeight: number,
  origin?: ThemeTransitionOrigin,
): readonly [string, string] {
  const safeWidth = Math.max(viewportWidth, 1);
  const safeHeight = Math.max(viewportHeight, 1);

  const cx = origin ? Math.min(Math.max(origin.x, 0), safeWidth) : safeWidth / 2;
  const cy = origin ? Math.min(Math.max(origin.y, 0), safeHeight) : safeHeight / 2;

  const maxRadius = Math.hypot(Math.max(cx, safeWidth - cx), Math.max(cy, safeHeight - cy));

  const xPercent = ((cx / safeWidth) * 100).toFixed(2);
  const yPercent = ((cy / safeHeight) * 100).toFixed(2);
  const referenceDiagonal = Math.hypot(safeWidth, safeHeight) / Math.SQRT2;
  const radiusPercent = ((maxRadius / Math.max(referenceDiagonal, 1)) * 100).toFixed(2);

  return [
    `circle(0% at ${xPercent}% ${yPercent}%)`,
    `circle(${radiusPercent}% at ${xPercent}% ${yPercent}%)`,
  ];
}

export function supportsViewTransitions(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  return typeof document.startViewTransition === 'function';
}

export function getElementCenterOrigin(
  element: HTMLElement | null,
): ThemeTransitionOrigin | undefined {
  if (!element) {
    return undefined;
  }
  const rect = element.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}

/**
 * Executes a restrained View Transitions API radial theme transition with:
 * - Automatic immediate fallback when unsupported, reduced-motion, or unchanged polarity
 * - Safe interruption (`skipTransition`) for rapid consecutive clicks
 * - Guaranteed DOM update even if animation fails
 */
export async function runThemeTransition(
  applyDomUpdate: () => void,
  options: ThemeTransitionOptions,
): Promise<void> {
  if (typeof document === 'undefined' || options.skipAnimation || !supportsViewTransitions()) {
    applyDomUpdate();
    return;
  }

  const root = document.documentElement;

  if (activeTransition) {
    try {
      activeTransition.skipTransition();
    } catch {
      // Ignore already finished transition errors.
    }
    activeTransition = null;
  }

  let applied = false;
  const commit = () => {
    if (!applied) {
      applied = true;
      applyDomUpdate();
    }
  };

  root.dataset.themeTransition = 'active';

  try {
    const transition = document.startViewTransition(() => {
      flushSync(commit);
    });

    activeTransition = transition;
    await transition.ready;

    const [fromClip, toClip] = computeRadialClipKeyframes(
      window.innerWidth,
      window.innerHeight,
      options.origin,
    );

    const duration = options.durationMs ?? DEFAULT_THEME_TRANSITION_DURATION_MS;
    const animation = root.animate(
      { clipPath: [fromClip, toClip] },
      {
        duration,
        easing: 'cubic-bezier(0.2, 0, 0, 1)',
        pseudoElement: '::view-transition-new(root)',
      },
    );

    await Promise.allSettled([animation.finished, transition.finished]);
  } catch {
    // Guarantee theme state is applied even if View Transition fails or is aborted.
    commit();
  } finally {
    if (root.dataset.themeTransition === 'active') {
      delete root.dataset.themeTransition;
    }
    activeTransition = null;
  }
}
