import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_DENSITY_MODE,
  DENSITY_MIRROR_STORAGE_KEY,
  DENSITY_MODES,
  DENSITY_SPECS,
  applyDensityToDocument,
  getRegisteredDensityAdapterIds,
  getScopedDensityAttributes,
  parseDensityMode,
  registerDensityAdapter,
  resolveReservedDensityAdapters,
  type DensitySnapshot,
} from '@/design-system/density';
import { useDensityStore } from '@/stores';

function createMockEnvironment() {
  const store = new Map<string, string>();
  const dataset: Record<string, string | undefined> = {};

  const mockWindow = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
    },
  };

  const mockDocument = {
    documentElement: {
      dataset,
    },
  };

  vi.stubGlobal('window', mockWindow);
  vi.stubGlobal('document', mockDocument);

  return { store, dataset };
}

describe('Density System tokens, persistence, adapters, and cross-window sync', () => {
  let mockEnv: ReturnType<typeof createMockEnvironment>;

  beforeEach(() => {
    mockEnv = createMockEnvironment();
    useDensityStore.setState({
      mode: DEFAULT_DENSITY_MODE,
      revision: 0,
      initialized: false,
      lastSyncSource: 'init',
      lastError: null,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('maintains ordered non-linear density specs and WCAG 2.2 AA target floor in compact mode', () => {
    expect(DENSITY_MODES).toEqual(['compact', 'standard', 'comfortable']);

    const c = DENSITY_SPECS.compact.metricsPx;
    const s = DENSITY_SPECS.standard.metricsPx;
    const f = DENSITY_SPECS.comfortable.metricsPx;

    // WCAG 2.2 AA minimum 24px target floor for interactive controls even in compact mode
    expect(c.controlHeightXs).toBeGreaterThanOrEqual(24);
    expect(c.controlHeightSm).toBeGreaterThanOrEqual(24);
    expect(c.controlHeightMd).toBeGreaterThanOrEqual(28);

    // Strictly monotonic progression across compact < standard < comfortable
    expect(c.controlHeightMd).toBeLessThan(s.controlHeightMd);
    expect(s.controlHeightMd).toBeLessThan(f.controlHeightMd);

    expect(c.tableRowHeight).toBeLessThan(s.tableRowHeight);
    expect(s.tableRowHeight).toBeLessThan(f.tableRowHeight);

    expect(c.tableHeaderHeight).toBeLessThan(s.tableHeaderHeight);
    expect(s.tableHeaderHeight).toBeLessThan(f.tableHeaderHeight);

    expect(c.navItemHeight).toBeLessThan(s.navItemHeight);
    expect(s.navItemHeight).toBeLessThan(f.navItemHeight);

    expect(c.toolbarHeight).toBeLessThan(s.toolbarHeight);
    expect(s.toolbarHeight).toBeLessThan(f.toolbarHeight);
  });

  it('falls back safely to standard when density configuration is missing or corrupted', () => {
    expect(parseDensityMode(null)).toBe('standard');
    expect(parseDensityMode(undefined)).toBe('standard');
    expect(parseDensityMode('')).toBe('standard');
    expect(parseDensityMode('ultra-compact')).toBe('standard');
    expect(parseDensityMode(42)).toBe('standard');
    expect(parseDensityMode('compact')).toBe('compact');
    expect(parseDensityMode('comfortable')).toBe('comfortable');
  });

  it('applies data-density to document root and skips transition flag under reduced motion', () => {
    applyDensityToDocument('compact', { animate: true, reducedMotion: true });
    expect(mockEnv.dataset.density).toBe('compact');
    expect(mockEnv.dataset.densityTransition).toBeUndefined();

    applyDensityToDocument('comfortable', { animate: true, reducedMotion: false });
    expect(mockEnv.dataset.density).toBe('comfortable');
    expect(mockEnv.dataset.densityTransition).toBe('active');

    expect(getScopedDensityAttributes('compact', true)).toEqual({
      'data-density': 'compact',
      'data-density-locked': 'true',
    });
  });

  it('persists density selection, restores on init, and resets cleanly to standard default', async () => {
    mockEnv.store.set(DENSITY_MIRROR_STORAGE_KEY, 'comfortable');
    await useDensityStore.getState().initializeDensity();

    expect(useDensityStore.getState().mode).toBe('comfortable');
    expect(mockEnv.dataset.density).toBe('comfortable');

    await useDensityStore.getState().setDensityMode('compact');
    expect(useDensityStore.getState().mode).toBe('compact');
    expect(useDensityStore.getState().lastSyncSource).toBe('local');
    expect(mockEnv.store.get(DENSITY_MIRROR_STORAGE_KEY)).toBe('compact');
    expect(mockEnv.dataset.density).toBe('compact');

    await useDensityStore.getState().resetDensityMode();
    expect(useDensityStore.getState().mode).toBe('standard');
    expect(useDensityStore.getState().lastSyncSource).toBe('reset');
    expect(mockEnv.store.get(DENSITY_MIRROR_STORAGE_KEY)).toBe('standard');
    expect(mockEnv.dataset.density).toBe('standard');
  });

  it('prevents stale out-of-order updates and same-window broadcast loops in cross-window sync', async () => {
    await useDensityStore.getState().initializeDensity();
    const initialRev = useDensityStore.getState().revision;

    // Newer remote update from another window applies cleanly
    useDensityStore.getState().applyRemoteDensityState(
      {
        mode: 'compact',
        revision: initialRev + 3,
        originWindow: 'theme-sync-preview',
      },
      'main',
    );
    expect(useDensityStore.getState().mode).toBe('compact');
    expect(useDensityStore.getState().revision).toBe(initialRev + 3);
    expect(useDensityStore.getState().lastSyncSource).toBe('cross-window');
    expect(mockEnv.dataset.density).toBe('compact');

    // Out-of-order older revision is rejected
    useDensityStore.getState().applyRemoteDensityState(
      {
        mode: 'comfortable',
        revision: initialRev + 2,
        originWindow: 'locale-sync-preview',
      },
      'main',
    );
    expect(useDensityStore.getState().mode).toBe('compact');
    expect(useDensityStore.getState().revision).toBe(initialRev + 3);

    // Same-window echo updates revision only without re-applying remote state
    useDensityStore.getState().applyRemoteDensityState(
      {
        mode: 'comfortable',
        revision: initialRev + 4,
        originWindow: 'main',
      },
      'main',
    );
    expect(useDensityStore.getState().mode).toBe('compact');
    expect(useDensityStore.getState().revision).toBe(initialRev + 4);
  });

  it('notifies registered specialized adapters with isolation and respects Monaco user font override', async () => {
    const received: DensitySnapshot[] = [];
    const disposeGood = registerDensityAdapter({
      id: 'test-virtual-table',
      onDensityChange: (snapshot) => received.push(snapshot),
    });
    const disposeFailing = registerDensityAdapter({
      id: 'test-faulty-adapter',
      onDensityChange: () => {
        throw new Error('simulated adapter error');
      },
    });

    expect(getRegisteredDensityAdapterIds()).toContain('test-virtual-table');

    await useDensityStore.getState().initializeDensity();
    await useDensityStore.getState().setDensityMode('compact');

    expect(received.length).toBeGreaterThanOrEqual(2);
    expect(received[received.length - 1]?.mode).toBe('compact');
    expect(received[received.length - 1]?.spec.metricsPx.virtualRowHeight).toBe(30);

    disposeGood();
    disposeFailing();
    expect(getRegisteredDensityAdapterIds()).not.toContain('test-virtual-table');

    // Verify reserved professional component contracts
    const compactDefault = resolveReservedDensityAdapters('compact');
    expect(compactDefault.dataTable.remeasureRequired).toBe(true);
    expect(compactDefault.dataTable.rowHeightPx).toBe(30);
    expect(compactDefault.echarts.preservePlotAreaReadability).toBe(true);
    expect(compactDefault.monacoEditor.fontSizePx).toBe(12);
    expect(compactDefault.monacoEditor.respectsUserFontOverride).toBe(false);

    // Explicit user font override must NOT be overwritten by global density
    const compactWithUserFont = resolveReservedDensityAdapters('compact', {
      monacoUserFontSizePx: 16,
    });
    expect(compactWithUserFont.monacoEditor.fontSizePx).toBe(16);
    expect(compactWithUserFont.monacoEditor.respectsUserFontOverride).toBe(true);
    expect(compactWithUserFont.monacoEditor.toolbarHeightPx).toBe(36);
  });
});
