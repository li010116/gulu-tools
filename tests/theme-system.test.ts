import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeRadialClipKeyframes,
  getNextThemeMode,
  parseThemeMode,
  registerThemeAdapter,
  resolveContrastMode,
  resolveEffectiveTheme,
  resolveReducedMotion,
  resolveReservedAdapterThemes,
  runThemeTransition,
} from '@/design-system/themes';
import { useThemeStore } from '@/stores';

describe('Theme contract pure utilities', () => {
  it('falls back to system for missing or corrupted theme mode values', () => {
    expect(parseThemeMode('light')).toBe('light');
    expect(parseThemeMode('dark')).toBe('dark');
    expect(parseThemeMode('system')).toBe('system');
    expect(parseThemeMode('invalid-theme')).toBe('system');
    expect(parseThemeMode(null)).toBe('system');
    expect(parseThemeMode(undefined)).toBe('system');
  });

  it('separates ThemeMode, SystemTheme, and ResolvedTheme cleanly', () => {
    expect(resolveEffectiveTheme('light', 'dark')).toBe('light');
    expect(resolveEffectiveTheme('dark', 'light')).toBe('dark');
    expect(resolveEffectiveTheme('system', 'dark')).toBe('dark');
    expect(resolveEffectiveTheme('system', 'light')).toBe('light');
    expect(getNextThemeMode('light')).toBe('dark');
    expect(getNextThemeMode('dark')).toBe('system');
    expect(getNextThemeMode('system')).toBe('light');
  });

  it('enforces accessibility priority: forced-colors > manual preference > OS prefers-contrast', () => {
    expect(resolveContrastMode('normal', { forcedColors: true, systemHighContrast: false })).toBe(
      'high',
    );
    expect(resolveContrastMode('high', { forcedColors: false, systemHighContrast: false })).toBe(
      'high',
    );
    expect(resolveContrastMode('normal', { forcedColors: false, systemHighContrast: true })).toBe(
      'normal',
    );
    expect(resolveContrastMode('system', { forcedColors: false, systemHighContrast: true })).toBe(
      'high',
    );
    expect(resolveReducedMotion('reduce', false)).toBe(true);
    expect(resolveReducedMotion('no-preference', true)).toBe(false);
    expect(resolveReducedMotion('system', true)).toBe(true);
  });

  it('uses percentage clip-path coordinates for Windows high-DPI compatibility', () => {
    const [from, to] = computeRadialClipKeyframes(1280, 800, { x: 640, y: 400 });
    expect(from).toBe('circle(0% at 50.00% 50.00%)');
    expect(to).toContain('% at 50.00% 50.00%)');
    expect(from).not.toContain('px');
    expect(to).not.toContain('px');
  });

  it('gracefully applies theme immediately when View Transitions API is unavailable', async () => {
    const apply = vi.fn();
    await runThemeTransition(apply, { skipAnimation: false });
    expect(apply).toHaveBeenCalledTimes(1);
  });
});

describe('Third-party theme adapters', () => {
  it('resolves high-contrast Monaco themes and notifies registered adapters with cleanup', async () => {
    expect(resolveReservedAdapterThemes('dark', 'normal').monacoTheme).toBe('desktop-tools-dark');
    expect(resolveReservedAdapterThemes('dark', 'high').monacoTheme).toBe('hc-black');
    expect(resolveReservedAdapterThemes('light', 'high').monacoTheme).toBe('hc-light');

    const listener = vi.fn();
    const unregister = registerThemeAdapter({
      id: 'test-adapter',
      onThemeChange: listener,
    });

    await useThemeStore.getState().setThemeMode('dark', { skipAnimation: true });
    expect(listener).toHaveBeenCalled();

    listener.mockClear();
    unregister();
    await useThemeStore.getState().setThemeMode('light', { skipAnimation: true });
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('Global ThemeStore synchronization invariants', () => {
  beforeEach(() => {
    useThemeStore.setState({
      mode: 'system',
      systemTheme: 'light',
      resolvedTheme: 'light',
      contrastPreference: 'system',
      systemHighContrast: false,
      forcedColors: false,
      resolvedContrast: 'normal',
      reducedMotionPreference: 'system',
      systemReducedMotion: false,
      resolvedReducedMotion: false,
      revision: 1,
      initialized: true,
      lastSyncSource: 'init',
      lastError: null,
    });
  });

  it('updates resolvedTheme on OS change in system mode without overwriting persisted mode', async () => {
    await useThemeStore.getState().handleSystemThemeChange('dark');
    const state = useThemeStore.getState();
    expect(state.mode).toBe('system');
    expect(state.systemTheme).toBe('dark');
    expect(state.resolvedTheme).toBe('dark');
  });

  it('does not overwrite manual theme mode when OS theme changes', async () => {
    await useThemeStore.getState().setThemeMode('light', { skipAnimation: true });
    await useThemeStore.getState().handleSystemThemeChange('dark');

    const state = useThemeStore.getState();
    expect(state.mode).toBe('light');
    expect(state.systemTheme).toBe('dark');
    expect(state.resolvedTheme).toBe('light');

    // Switching back to system must immediately resolve to the tracked OS systemTheme
    await useThemeStore.getState().setThemeMode('system', { skipAnimation: true });
    expect(useThemeStore.getState().mode).toBe('system');
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
  });

  it('drops out-of-order stale cross-window events and accepts newer revisions', () => {
    useThemeStore.setState({ revision: 5, mode: 'dark', resolvedTheme: 'dark' });

    // Stale event (revision 3 <= 5) must be ignored
    useThemeStore.getState().applyRemoteThemeState(
      {
        mode: 'light',
        systemTheme: 'light',
        resolvedTheme: 'light',
        revision: 3,
        originWindow: 'theme-sync-preview',
      },
      'main',
    );
    expect(useThemeStore.getState().mode).toBe('dark');
    expect(useThemeStore.getState().revision).toBe(5);

    // Newer event (revision 6 > 5) must be applied
    useThemeStore.getState().applyRemoteThemeState(
      {
        mode: 'light',
        systemTheme: 'light',
        resolvedTheme: 'light',
        revision: 6,
        originWindow: 'theme-sync-preview',
      },
      'main',
    );
    expect(useThemeStore.getState().mode).toBe('light');
    expect(useThemeStore.getState().resolvedTheme).toBe('light');
    expect(useThemeStore.getState().revision).toBe(6);
    expect(useThemeStore.getState().lastSyncSource).toBe('cross-window');
  });
});
