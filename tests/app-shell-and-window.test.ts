import { describe, expect, it } from 'vitest';
import {
  getActiveBackgroundTasks,
  registerBackgroundTask,
  unregisterBackgroundTask,
} from '@/app/lifecycle';
import {
  buildModuleRouteUrl,
  findModuleById,
  findModuleByPath,
  getVisibleNavigationItems,
  MODULE_NAVIGATION_ITEMS,
  NAV_GROUPS,
} from '@/app/navigation';
import { validateInternalWindowRoute, WINDOW_KIND_SPECS } from '@/shared/window';
import { DEFAULT_LAYOUT_STATE, useLayoutStore, useWindowStore } from '@/stores';

describe('Navigation IA & Cross-Module Routing', () => {
  it('exposes workbench, all 7 business modules, settings, and about routes', () => {
    const businessModules = MODULE_NAVIGATION_ITEMS.filter((item) => item.isBusinessModule);
    expect(businessModules.map((item) => item.id)).toEqual([
      'process',
      'monitor',
      'frp',
      'api',
      'clipboard',
      'launcher',
      'capture',
    ]);
    expect(NAV_GROUPS.length).toBeGreaterThanOrEqual(5);
    expect(findModuleByPath('/process')?.id).toBe('process');
    expect(findModuleById('api')?.path).toBe('/api');
  });

  it('builds decoupled cross-module query URLs and gates developer routes cleanly', () => {
    expect(buildModuleRouteUrl('process', { port: 8080, protocol: 'tcp', empty: '' })).toBe(
      '/process?port=8080&protocol=tcp',
    );
    const visibleItems = getVisibleNavigationItems();
    expect(visibleItems.some((item) => item.id === 'overview')).toBe(true);
    expect(visibleItems.some((item) => item.id === 'devtools')).toBe(true);
  });
});

describe('Window Route Whitelist & Kind Policies', () => {
  it('validates internal routes and rejects external protocols or traversal', () => {
    expect(validateInternalWindowRoute('/utility-window?target=%2Fprocess')).toBe(
      '/utility-window?target=%2Fprocess',
    );
    expect(validateInternalWindowRoute('https://example.com')).toBeNull();
    expect(validateInternalWindowRoute('//evil.local/test')).toBeNull();
    expect(validateInternalWindowRoute('javascript:alert(1)')).toBeNull();
    expect(validateInternalWindowRoute('relative/path')).toBeNull();
  });

  it('defines distinct window policies for main vs utility vs transient overlays', () => {
    expect(WINDOW_KIND_SPECS.main.singleInstance).toBe(true);
    expect(WINDOW_KIND_SPECS.main.persistsBounds).toBe(true);
    expect(WINDOW_KIND_SPECS.utility.singleInstance).toBe(false);
    expect(WINDOW_KIND_SPECS['capture-overlay'].singleInstance).toBe(true);
    expect(WINDOW_KIND_SPECS['capture-overlay'].persistsBounds).toBe(false);
  });
});

describe('Layout & Window Stores + Background Task Decoupling', () => {
  it('updates, clamps, isolates module layouts, and resets layout preferences', async () => {
    const store = useLayoutStore.getState();
    await store.resetLayout();
    expect(useLayoutStore.getState().sidebarWidth).toBe(DEFAULT_LAYOUT_STATE.sidebarWidth);

    await store.updateLayout({
      sidebarExpanded: false,
      sidebarWidth: 999,
      inspectorOpen: true,
      inspectorWidth: 100,
      bottomPanelOpen: true,
      bottomPanelHeight: 800,
      bottomPanelTab: 'diagnostics',
    });

    const updated = useLayoutStore.getState();
    expect(updated.sidebarExpanded).toBe(false);
    expect(updated.sidebarWidth).toBe(420);
    expect(updated.inspectorOpen).toBe(true);
    expect(updated.inspectorWidth).toBe(240);
    expect(updated.bottomPanelOpen).toBe(true);
    expect(updated.bottomPanelHeight).toBe(480);
    expect(updated.bottomPanelTab).toBe('diagnostics');

    await store.updateModuleLayout('process', { sortColumn: 'pid' });
    expect(useLayoutStore.getState().moduleLayouts.process).toEqual({ sortColumn: 'pid' });

    await store.resetLayout();
    expect(useLayoutStore.getState().inspectorOpen).toBe(false);
  });

  it('rejects unsafe routes and updates tracked window state via remote sync without fabricating OS bounds', async () => {
    const store = useWindowStore.getState();
    await store.initializeWindowManager();
    expect(useWindowStore.getState().initialized).toBe(true);
    expect(useWindowStore.getState().monitors.length).toBeGreaterThanOrEqual(1);

    const rejected = await store.openWindow({
      kind: 'utility',
      route: 'https://external.invalid/evil',
      title: 'Rejected',
    });
    expect(rejected).toBeNull();

    store.applyRemoteWindowState({
      label: 'utility-1',
      kind: 'utility',
      title: 'Monitor Utility',
      route: '/utility-window?target=%2Fmonitor',
      visible: true,
      focused: false,
      maximized: false,
      minimized: false,
      alwaysOnTop: true,
      decorations: false,
      nativeBackdrop: 'none',
      bounds: { x: 120, y: 90, width: 920, height: 640 },
    });

    const synced = useWindowStore.getState().windows.find((win) => win.label === 'utility-1');
    expect(synced?.alwaysOnTop).toBe(true);
    expect(synced?.bounds.width).toBe(920);
  });

  it('tracks background tasks independently of UI view state', () => {
    const cleanup = registerBackgroundTask({
      id: 'frp-tunnel-1',
      moduleId: 'frp',
      label: 'frpc sample tunnel',
      startedAtMs: Date.now(),
    });
    expect(getActiveBackgroundTasks().some((task) => task.id === 'frp-tunnel-1')).toBe(true);
    cleanup();
    unregisterBackgroundTask('frp-tunnel-1');
    expect(getActiveBackgroundTasks().some((task) => task.id === 'frp-tunnel-1')).toBe(false);
  });
});
