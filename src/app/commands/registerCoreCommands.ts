import { useNavigate } from 'react-router';
import { commandRegistry, type CommandDescriptor } from '@/shared/commands';
import { invokeWindowFocus, isTauriRuntime } from '@/shared/ipc';
import {
  useLayoutStore,
  useLifecycleStore,
  useNotificationStore,
  useSettingsStore,
  useThemeStore,
  useWindowStore,
} from '@/stores';

export function buildCoreCommands(
  navigate: ReturnType<typeof useNavigate>,
): readonly CommandDescriptor[] {
  return [
    {
      id: 'app.showMainWindow',
      titleKey: 'desktopIntegration:commands.items.showMainWindow.title',
      descriptionKey: 'desktopIntegration:commands.items.showMainWindow.description',
      category: 'app',
      implemented: true,
      keywords: ['window', 'focus', 'wake', 'show', 'main'],
      isAvailable: (ctx) => ({
        enabled: ctx.isDesktopRuntime,
        reasonKey: ctx.isDesktopRuntime ? undefined : 'desktopIntegration:commands.desktopOnly',
      }),
      execute: async () => {
        if (isTauriRuntime()) {
          await invokeWindowFocus('main');
          useLifecycleStore.getState().setHiddenToTray(false);
        }
      },
    },
    {
      id: 'app.openCommandPalette',
      titleKey: 'desktopIntegration:commands.items.openCommandPalette.title',
      descriptionKey: 'desktopIntegration:commands.items.openCommandPalette.description',
      category: 'app',
      implemented: true,
      keywords: ['command', 'palette', 'search', 'action'],
      execute: () => {
        useLifecycleStore.getState().setCommandPaletteOpen(true);
      },
    },
    {
      id: 'app.openSettings',
      titleKey: 'desktopIntegration:commands.items.openSettings.title',
      descriptionKey: 'desktopIntegration:commands.items.openSettings.description',
      category: 'navigation',
      implemented: true,
      keywords: ['settings', 'preferences', 'config'],
      execute: () => {
        navigate('/settings');
      },
    },
    {
      id: 'app.toggleAlwaysOnTop',
      titleKey: 'desktopIntegration:commands.items.toggleAlwaysOnTop.title',
      descriptionKey: 'desktopIntegration:commands.items.toggleAlwaysOnTop.description',
      category: 'app',
      implemented: true,
      keywords: ['pin', 'top', 'always on top', 'window'],
      isAvailable: (ctx) => ({
        enabled: ctx.isDesktopRuntime,
        reasonKey: ctx.isDesktopRuntime ? undefined : 'desktopIntegration:commands.desktopOnly',
      }),
      execute: async () => {
        const win = useWindowStore.getState();
        await win.setAlwaysOnTop(!win.currentWindow.alwaysOnTop);
      },
    },
    {
      id: 'app.hideToTray',
      titleKey: 'desktopIntegration:commands.items.hideToTray.title',
      descriptionKey: 'desktopIntegration:commands.items.hideToTray.description',
      category: 'app',
      implemented: true,
      keywords: ['tray', 'minimize', 'hide', 'background'],
      isAvailable: (ctx) => {
        const trayActive = useLifecycleStore.getState().trayStatus.active;
        if (!ctx.isDesktopRuntime) {
          return { enabled: false, reasonKey: 'desktopIntegration:commands.desktopOnly' };
        }
        if (!trayActive) {
          return { enabled: false, reasonKey: 'desktopIntegration:tray.unavailable' };
        }
        return { enabled: true };
      },
      execute: async () => {
        await useLifecycleStore.getState().hideMainWindowToTray();
      },
    },
    {
      id: 'app.requestExit',
      titleKey: 'desktopIntegration:commands.items.requestExit.title',
      descriptionKey: 'desktopIntegration:commands.items.requestExit.description',
      category: 'app',
      implemented: true,
      requiresConfirmation: true,
      confirmTitleKey: 'desktopIntegration:lifecycle.exitCommandConfirmTitle',
      confirmDescriptionKey: 'desktopIntegration:lifecycle.exitCommandConfirmDescription',
      keywords: ['exit', 'quit', 'close'],
      isAvailable: (ctx) => ({
        enabled: ctx.isDesktopRuntime,
        reasonKey: ctx.isDesktopRuntime ? undefined : 'desktopIntegration:commands.desktopOnly',
      }),
      execute: async () => {
        await useLifecycleStore.getState().requestExit(true);
      },
    },
    {
      id: 'appearance.toggleTheme',
      titleKey: 'desktopIntegration:commands.items.toggleTheme.title',
      descriptionKey: 'desktopIntegration:commands.items.toggleTheme.description',
      category: 'appearance',
      implemented: true,
      keywords: ['theme', 'dark', 'light', 'appearance'],
      execute: async () => {
        const theme = useThemeStore.getState();
        const nextMode = theme.resolvedTheme === 'dark' ? 'light' : 'dark';
        await theme.setThemeMode(nextMode);
      },
    },
    {
      id: 'workspace.toggleSidebar',
      titleKey: 'desktopIntegration:commands.items.toggleSidebar.title',
      descriptionKey: 'desktopIntegration:commands.items.toggleSidebar.description',
      category: 'workspace',
      implemented: true,
      keywords: ['sidebar', 'navigation', 'panel'],
      execute: async () => {
        const layout = useLayoutStore.getState();
        await layout.updateLayout({ sidebarExpanded: !layout.sidebarExpanded });
      },
    },
    {
      id: 'workspace.toggleInspector',
      titleKey: 'desktopIntegration:commands.items.toggleInspector.title',
      descriptionKey: 'desktopIntegration:commands.items.toggleInspector.description',
      category: 'workspace',
      implemented: true,
      keywords: ['inspector', 'panel', 'right'],
      execute: async () => {
        const layout = useLayoutStore.getState();
        await layout.updateLayout({ inspectorOpen: !layout.inspectorOpen });
      },
    },
    {
      id: 'workspace.toggleBottomPanel',
      titleKey: 'desktopIntegration:commands.items.toggleBottomPanel.title',
      descriptionKey: 'desktopIntegration:commands.items.toggleBottomPanel.description',
      category: 'workspace',
      implemented: true,
      keywords: ['bottom', 'panel', 'diagnostics', 'output'],
      execute: async () => {
        const layout = useLayoutStore.getState();
        await layout.updateLayout({ bottomPanelOpen: !layout.bottomPanelOpen });
      },
    },
    {
      id: 'workspace.resetLayout',
      titleKey: 'desktopIntegration:commands.items.resetLayout.title',
      descriptionKey: 'desktopIntegration:commands.items.resetLayout.description',
      category: 'workspace',
      implemented: true,
      requiresConfirmation: true,
      confirmTitleKey: 'desktopIntegration:commands.items.resetLayout.confirmTitle',
      confirmDescriptionKey: 'desktopIntegration:commands.items.resetLayout.confirmDescription',
      keywords: ['reset', 'layout', 'workspace'],
      execute: async () => {
        await useLayoutStore.getState().resetLayout();
      },
    },
    {
      id: 'nav.overview',
      titleKey: 'desktopIntegration:commands.items.navOverview.title',
      descriptionKey: 'desktopIntegration:commands.items.navOverview.description',
      category: 'navigation',
      implemented: true,
      keywords: ['overview', 'home', 'dashboard'],
      execute: () => {
        navigate('/overview');
      },
    },
    {
      id: 'nav.about',
      titleKey: 'desktopIntegration:commands.items.navAbout.title',
      descriptionKey: 'desktopIntegration:commands.items.navAbout.description',
      category: 'navigation',
      implemented: true,
      keywords: ['about', 'version'],
      execute: () => {
        navigate('/about');
      },
    },
    {
      id: 'nav.devtools',
      titleKey: 'desktopIntegration:commands.items.navDevtools.title',
      descriptionKey: 'desktopIntegration:commands.items.navDevtools.description',
      category: 'developer',
      implemented: true,
      keywords: ['devtools', 'debug', 'lab', 'verification'],
      execute: () => {
        navigate('/devtools');
      },
    },
    {
      id: 'notifications.openCenter',
      titleKey: 'desktopIntegration:commands.items.openNotifications.title',
      descriptionKey: 'desktopIntegration:commands.items.openNotifications.description',
      category: 'notifications',
      implemented: true,
      keywords: ['notifications', 'alerts', 'inbox', 'center'],
      execute: () => {
        useLifecycleStore.getState().setNotificationCenterOpen(true);
      },
    },
    {
      id: 'notifications.toggleDnd',
      titleKey: 'desktopIntegration:commands.items.toggleDnd.title',
      descriptionKey: 'desktopIntegration:commands.items.toggleDnd.description',
      category: 'notifications',
      implemented: true,
      keywords: ['dnd', 'do not disturb', 'mute', 'notifications'],
      execute: async () => {
        const cur = useSettingsStore.getState().notifications.dndMode;
        await useSettingsStore.getState().updateNotifications({
          dndMode: cur === 'on' ? 'off' : 'on',
        });
      },
    },
    {
      id: 'tasks.openCenter',
      titleKey: 'desktopIntegration:commands.items.openTasks.title',
      descriptionKey: 'desktopIntegration:commands.items.openTasks.description',
      category: 'tasks',
      implemented: true,
      keywords: ['tasks', 'jobs', 'background', 'progress'],
      execute: () => {
        useLifecycleStore.getState().setTaskCenterOpen(true);
      },
    },
    {
      id: 'launcher.openOverlay',
      titleKey: 'desktopIntegration:commands.items.launcherOverlay.title',
      descriptionKey: 'desktopIntegration:commands.items.launcherOverlay.description',
      category: 'module',
      moduleId: 'launcher',
      implemented: false,
      reservedForTask: 'TASK-020',
      keywords: ['launcher', 'global search'],
      execute: () => {},
    },
    {
      id: 'clipboard.openOverlay',
      titleKey: 'desktopIntegration:commands.items.clipboardOverlay.title',
      descriptionKey: 'desktopIntegration:commands.items.clipboardOverlay.description',
      category: 'module',
      moduleId: 'clipboard',
      implemented: false,
      reservedForTask: 'TASK-019',
      keywords: ['clipboard', 'history'],
      execute: () => {},
    },
    {
      id: 'capture.region',
      titleKey: 'desktopIntegration:commands.items.captureRegion.title',
      descriptionKey: 'desktopIntegration:commands.items.captureRegion.description',
      category: 'module',
      moduleId: 'capture',
      implemented: false,
      reservedForTask: 'TASK-021',
      keywords: ['screenshot', 'capture'],
      execute: () => {},
    },
    {
      id: 'notifications.markAllRead',
      titleKey: 'desktopIntegration:commands.items.markAllRead.title',
      descriptionKey: 'desktopIntegration:commands.items.markAllRead.description',
      category: 'notifications',
      implemented: true,
      keywords: ['notifications', 'read', 'clear'],
      execute: () => {
        useNotificationStore.getState().markAllRead();
      },
    },
  ];
}

export function registerCoreCommands(navigate: ReturnType<typeof useNavigate>): () => void {
  return commandRegistry.registerMany(buildCoreCommands(navigate));
}
