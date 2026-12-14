import { beforeEach, describe, expect, it } from 'vitest';
import {
  MOTION_DURATION_MS,
  MOTION_EASING,
  MOTION_MODES,
  MOTION_PRESETS,
  MOTION_SPRINGS,
  MOTION_TRANSITIONS,
  getRegisteredMotionAdapterIds,
  isMotionScopeEnabled,
  notifyMotionAdapters,
  registerMotionAdapter,
  resolveEffectiveMotionMode,
  resolveMotionPreset,
  type MotionRuntimeState,
} from '@/design-system/motion';
import {
  DEFAULT_EFFECTS_PREFERENCES,
  EFFECTS_MIRROR_STORAGE_KEY,
  applyEffectsToDocument,
  useEffectsStore,
} from '@/stores';

describe('Motion Tokens & Presets (TASK-009)', () => {
  it('defines monotonic calibrated duration tokens and full semantic preset coverage', () => {
    expect(MOTION_DURATION_MS.instant).toBeLessThan(MOTION_DURATION_MS.fast);
    expect(MOTION_DURATION_MS.fast).toBeLessThan(MOTION_DURATION_MS.normal);
    expect(MOTION_DURATION_MS.normal).toBeLessThan(MOTION_DURATION_MS.medium);
    expect(MOTION_DURATION_MS.medium).toBeLessThan(MOTION_DURATION_MS.slow);

    expect(Object.keys(MOTION_EASING)).toEqual(
      expect.arrayContaining([
        'linear',
        'easeIn',
        'easeOut',
        'easeInOut',
        'standard',
        'emphasized',
        'decelerate',
        'accelerate',
      ]),
    );
    expect(Object.keys(MOTION_SPRINGS)).toEqual(
      expect.arrayContaining(['snappy', 'gentle', 'responsive', 'tactile']),
    );
    expect(Object.keys(MOTION_TRANSITIONS)).toEqual(
      expect.arrayContaining([
        'hover',
        'press',
        'focus',
        'selection',
        'enter',
        'exit',
        'expand',
        'collapse',
        'dialog',
        'popover',
        'tooltip',
        'navigation',
        'layout',
        'feedback',
        'themeTransition',
      ]),
    );
  });

  it('resolves presets cleanly across full, reduced, and off modes', () => {
    const fullPage = resolveMotionPreset('page', 'full');
    const reducedPage = resolveMotionPreset('page', 'reduced');
    const offPage = resolveMotionPreset('page', 'off');

    expect(fullPage.initial).toHaveProperty('y');
    expect(reducedPage.initial).toEqual({ opacity: 0 });
    expect(offPage.transition.duration).toBe(0);

    for (const presetName of Object.keys(MOTION_PRESETS) as Array<keyof typeof MOTION_PRESETS>) {
      const resolvedOff = resolveMotionPreset(presetName, 'off');
      expect(resolvedOff.transition.duration).toBe(0);
    }
  });
});

describe('Motion Accessibility Priority & Scope Resolution', () => {
  it('enforces OS/manual reduced-motion priority over full mode while honoring explicit off', () => {
    expect(MOTION_MODES).toEqual(['system', 'full', 'reduced', 'off']);

    expect(
      resolveEffectiveMotionMode({
        motionMode: 'full',
        systemReducedMotion: true,
        manualReducedMotion: false,
        lowPerformanceMode: false,
      }),
    ).toBe('reduced');

    expect(
      resolveEffectiveMotionMode({
        motionMode: 'full',
        systemReducedMotion: false,
        manualReducedMotion: true,
        lowPerformanceMode: false,
      }),
    ).toBe('reduced');

    expect(
      resolveEffectiveMotionMode({
        motionMode: 'system',
        systemReducedMotion: false,
        manualReducedMotion: false,
        lowPerformanceMode: true,
      }),
    ).toBe('reduced');

    expect(
      resolveEffectiveMotionMode({
        motionMode: 'off',
        systemReducedMotion: true,
        manualReducedMotion: true,
        lowPerformanceMode: false,
      }),
    ).toBe('off');

    expect(
      resolveEffectiveMotionMode({
        motionMode: 'system',
        systemReducedMotion: false,
        manualReducedMotion: false,
        lowPerformanceMode: false,
      }),
    ).toBe('full');
  });

  it('evaluates per-scope motion enablement with visibility and pause toggles', () => {
    const baseState: MotionRuntimeState = {
      motionMode: 'full',
      effectiveMode: 'full',
      reducedMotion: false,
      systemReducedMotion: false,
      manualReducedMotion: false,
      lowPerformanceMode: false,
      pageTransitions: true,
      dataAnimations: true,
      animatedIcons: true,
      pauseNonEssentialAnimations: false,
      windowVisible: true,
    };

    expect(isMotionScopeEnabled(baseState, 'page')).toBe(true);
    expect(isMotionScopeEnabled(baseState, 'data')).toBe(true);
    expect(isMotionScopeEnabled(baseState, 'decorative')).toBe(true);
    expect(isMotionScopeEnabled({ ...baseState, windowVisible: false }, 'page')).toBe(false);
    expect(isMotionScopeEnabled({ ...baseState, windowVisible: false }, 'essential')).toBe(false);
    expect(isMotionScopeEnabled({ ...baseState, pageTransitions: false }, 'page')).toBe(false);
    expect(isMotionScopeEnabled({ ...baseState, dataAnimations: false }, 'data')).toBe(false);
    expect(
      isMotionScopeEnabled({ ...baseState, pauseNonEssentialAnimations: true }, 'decorative'),
    ).toBe(false);
    expect(isMotionScopeEnabled({ ...baseState, pauseNonEssentialAnimations: true }, 'page')).toBe(
      true,
    );
    expect(isMotionScopeEnabled({ ...baseState, effectiveMode: 'off' }, 'layout')).toBe(false);
  });
});

describe('Motion Adapter Registry & Persisted Store Sync', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(EFFECTS_MIRROR_STORAGE_KEY);
    }
    if (typeof document !== 'undefined') {
      delete document.documentElement.dataset.motionMode;
      delete document.documentElement.dataset.motionPreference;
      delete document.documentElement.dataset.reducedMotion;
    }
    useEffectsStore.setState({
      ...DEFAULT_EFFECTS_PREFERENCES,
      windowVisible: true,
      revision: 0,
      initialized: false,
      lastError: null,
    });
  });

  it('isolates failing motion adapters and cleanly unsubscribes', () => {
    const snapshots: boolean[] = [];
    const unsubGood = registerMotionAdapter({
      id: 'test-shader-good',
      onMotionChange: (snap) => snapshots.push(snap.shaderAnimationsEnabled),
    });
    const unsubBad = registerMotionAdapter({
      id: 'test-shader-bad',
      onMotionChange: () => {
        throw new Error('simulated adapter error');
      },
    });

    expect(getRegisteredMotionAdapterIds()).toContain('test-shader-good');

    notifyMotionAdapters({
      effectiveMode: 'full',
      reducedMotion: false,
      windowVisible: true,
      lowPerformanceMode: false,
      pauseNonEssentialAnimations: false,
      shaderAnimationsEnabled: true,
      revision: 2,
    });
    expect(snapshots).toEqual([true]);

    unsubGood();
    unsubBad();
    expect(getRegisteredMotionAdapterIds()).not.toContain('test-shader-good');
  });

  it('updates, applies DOM attributes, guards stale revisions, and resets motion preferences', async () => {
    await useEffectsStore.getState().updateEffects({
      motionMode: 'off',
      pageTransitions: false,
      dataAnimations: false,
    });

    const updated = useEffectsStore.getState();
    expect(updated.motionMode).toBe('off');
    expect(updated.pageTransitions).toBe(false);
    expect(updated.dataAnimations).toBe(false);
    expect(updated.revision).toBe(1);

    if (typeof document !== 'undefined') {
      expect(document.documentElement.dataset.motionPreference).toBe('off');
      expect(document.documentElement.dataset.motionMode).toBe('off');
    }

    // Stale remote revision must be ignored
    useEffectsStore.getState().applyRemoteEffectsState({
      ...DEFAULT_EFFECTS_PREFERENCES,
      motionMode: 'full',
      revision: 1,
    });
    expect(useEffectsStore.getState().motionMode).toBe('off');

    // Newer remote revision applies cleanly
    useEffectsStore.getState().applyRemoteEffectsState({
      ...DEFAULT_EFFECTS_PREFERENCES,
      motionMode: 'reduced',
      pageTransitions: true,
      dataAnimations: true,
      revision: 3,
    });
    expect(useEffectsStore.getState().motionMode).toBe('reduced');
    expect(useEffectsStore.getState().revision).toBe(3);

    // DOM reducedMotion caps full mode down to reduced
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.reducedMotion = 'true';
      applyEffectsToDocument({ ...DEFAULT_EFFECTS_PREFERENCES, motionMode: 'full' }, true);
      expect(document.documentElement.dataset.motionMode).toBe('reduced');
    }

    await useEffectsStore.getState().resetEffects();
    expect(useEffectsStore.getState().motionMode).toBe('system');
    expect(useEffectsStore.getState().pageTransitions).toBe(true);
    expect(useEffectsStore.getState().dataAnimations).toBe(true);
  });
});
