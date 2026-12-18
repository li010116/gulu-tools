import type { NavigateFunction } from 'react-router';
import { commandRegistry, type CommandDescriptor } from '@/shared/commands';
import { invokeWindowList, invokeWindowSetIgnoreCursorEvents, isTauriRuntime } from '@/shared/ipc';
import { WINDOW_KIND_SPECS } from '@/shared/window';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useWindowStore } from '@/stores/useWindowStore';
import { readMonitorModuleSettings } from '../settings/registerMonitorSettings';
import { useMonitorStore } from '../stores/useMonitorStore';

export async function toggleFloatingMonitorWindow(): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }
  const windows = await invokeWindowList();
  const existing = windows.find((w) => w.label === 'floating-monitor');
  if (existing && existing.visible) {
    await useWindowStore.getState().closeWindow('floating-monitor');
    return false;
  }
  const spec = WINDOW_KIND_SPECS['floating-monitor'];
  const floatingPrefs = readMonitorModuleSettings(
    useSettingsStore.getState().moduleSettings,
  ).floatingPrefs;
  const opened = await useWindowStore.getState().openWindow({
    kind: 'floating-monitor',
    label: 'floating-monitor',
    route: '/floating-monitor',
    title: 'Desktop Tools Monitor',
    width: spec.defaultWidth,
    height: spec.defaultHeight,
    alwaysOnTop: floatingPrefs.alwaysOnTop,
    decorations: false,
  });
  return opened !== null;
}

export function buildMonitorCommands(navigate: NavigateFunction): readonly CommandDescriptor[] {
  return [
    {
      id: 'module.openMonitor',
      titleKey: 'monitor:commands.open.title',
      descriptionKey: 'monitor:commands.open.desc',
      category: 'module',
      moduleId: 'monitor',
      implemented: true,
      keywords: ['monitor', 'cpu', 'gpu', 'memory', 'network', 'metrics'],
      execute: () => navigate('/monitor'),
    },
    {
      id: 'monitor.toggleFloating',
      titleKey: 'monitor:commands.floating.title',
      descriptionKey: 'monitor:commands.floating.desc',
      category: 'workspace',
      moduleId: 'monitor',
      implemented: true,
      keywords: ['floating', 'monitor', 'overlay', 'widget'],
      execute: async () => {
        await toggleFloatingMonitorWindow();
      },
    },
    {
      id: 'monitor.restoreFloatingInput',
      titleKey: 'monitor:commands.restoreInput.title',
      descriptionKey: 'monitor:commands.restoreInput.desc',
      category: 'workspace',
      moduleId: 'monitor',
      implemented: true,
      keywords: ['floating', 'clickthrough', 'restore', 'input'],
      execute: async () => {
        if (!isTauriRuntime()) {
          return;
        }
        await invokeWindowSetIgnoreCursorEvents(false, 'floating-monitor').catch(() => {});
      },
    },
    {
      id: 'monitor.diagnosticsPing',
      titleKey: 'monitor:commands.diagnostics.title',
      descriptionKey: 'monitor:commands.diagnostics.desc',
      category: 'module',
      moduleId: 'monitor',
      implemented: true,
      keywords: ['ping', 'dns', 'traceroute', 'tcp', 'network'],
      execute: () => {
        useMonitorStore.getState().setActiveTab('diagnostics');
        navigate('/monitor?focus=diagnostics');
      },
    },
    {
      id: 'monitor.historyAlerts',
      titleKey: 'monitor:commands.historyAlerts.title',
      descriptionKey: 'monitor:commands.historyAlerts.desc',
      category: 'module',
      moduleId: 'monitor',
      implemented: true,
      keywords: ['history', 'alerts', 'export', 'sqlite'],
      execute: () => {
        useMonitorStore.getState().setActiveTab('history-alerts');
        navigate('/monitor?focus=history-alerts');
      },
    },
  ];
}

export function registerMonitorCommands(navigate: NavigateFunction): () => void {
  const cmds = buildMonitorCommands(navigate);
  return commandRegistry.registerMany(cmds);
}
