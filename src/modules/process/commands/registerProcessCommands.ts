import type { NavigateFunction } from 'react-router';
import { commandRegistry, type CommandDescriptor } from '@/shared/commands';
import { useProcessStore } from '../stores/useProcessStore';
import type { ProcessSubView } from '../types/processTypes';

export interface ProcessCommandIntent {
  readonly kind:
    | 'focusSearch'
    | 'openSelectedDetails'
    | 'openFileLocation'
    | 'requestTerminateSelected'
    | 'requestTerminateTreeSelected'
    | 'requestReleasePortSelected';
}

type IntentListener = (intent: ProcessCommandIntent) => void;
const intentListeners = new Set<IntentListener>();

export function subscribeProcessCommandIntent(listener: IntentListener): () => void {
  intentListeners.add(listener);
  return () => {
    intentListeners.delete(listener);
  };
}

function emitProcessIntent(intent: ProcessCommandIntent): void {
  for (const listener of intentListeners) {
    listener(intent);
  }
}

export function buildProcessCommands(navigate: NavigateFunction): readonly CommandDescriptor[] {
  const goToView = (view: ProcessSubView) => {
    useProcessStore.getState().setActiveView(view);
    navigate(`/process?view=${view}`);
  };

  return [
    {
      id: 'process.open',
      titleKey: 'process:commands.open.title',
      descriptionKey: 'process:commands.open.desc',
      category: 'module',
      moduleId: 'process',
      implemented: true,
      keywords: ['process', 'port', 'task manager', 'tcpview'],
      execute: () => navigate('/process'),
    },
    {
      id: 'port.lookup',
      titleKey: 'process:commands.portLookup.title',
      descriptionKey: 'process:commands.portLookup.desc',
      category: 'module',
      moduleId: 'process',
      implemented: true,
      keywords: ['port', 'lookup', 'query', 'listen'],
      execute: () => goToView('diagnostics'),
    },
    {
      id: 'port.diagnose',
      titleKey: 'process:commands.portDiagnose.title',
      descriptionKey: 'process:commands.portDiagnose.desc',
      category: 'module',
      moduleId: 'process',
      implemented: true,
      keywords: ['port', 'eaddrinuse', 'diagnose', 'bind'],
      execute: () => goToView('diagnostics'),
    },
    {
      id: 'connection.open',
      titleKey: 'process:commands.connections.title',
      descriptionKey: 'process:commands.connections.desc',
      category: 'module',
      moduleId: 'process',
      implemented: true,
      keywords: ['tcp', 'udp', 'connection', 'endpoint'],
      execute: () => goToView('connections'),
    },
    {
      id: 'service.openDetails',
      titleKey: 'process:commands.services.title',
      descriptionKey: 'process:commands.services.desc',
      category: 'module',
      moduleId: 'process',
      implemented: true,
      keywords: ['windows service', 'scm', 'svchost'],
      execute: () => goToView('services'),
    },
    {
      id: 'process.refresh',
      titleKey: 'process:commands.refresh.title',
      descriptionKey: 'process:commands.refresh.desc',
      category: 'module',
      moduleId: 'process',
      implemented: true,
      isAvailable: (ctx) => ({
        enabled: ctx.isDesktopRuntime && ctx.route.startsWith('/process'),
      }),
      keywords: ['refresh', 'snapshot', 'process'],
      execute: async () => {
        await useProcessStore.getState().refreshSnapshot();
      },
    },
    {
      id: 'process.pauseRefresh',
      titleKey: 'process:commands.pauseRefresh.title',
      descriptionKey: 'process:commands.pauseRefresh.desc',
      category: 'module',
      moduleId: 'process',
      implemented: true,
      isAvailable: (ctx) => ({
        enabled: ctx.route.startsWith('/process'),
      }),
      keywords: ['pause', 'resume', 'auto refresh'],
      execute: () => {
        const s = useProcessStore.getState();
        s.setPaused(!s.paused);
      },
    },
    {
      id: 'process.search',
      titleKey: 'process:commands.search.title',
      descriptionKey: 'process:commands.search.desc',
      category: 'module',
      moduleId: 'process',
      implemented: true,
      isAvailable: (ctx) => ({
        enabled: ctx.route.startsWith('/process'),
      }),
      keywords: ['search', 'filter', 'process', 'pid'],
      execute: () => emitProcessIntent({ kind: 'focusSearch' }),
    },
    {
      id: 'process.openDetails',
      titleKey: 'process:commands.openDetails.title',
      descriptionKey: 'process:commands.openDetails.desc',
      category: 'module',
      moduleId: 'process',
      implemented: true,
      isAvailable: (ctx) => ({
        enabled:
          ctx.isDesktopRuntime &&
          ctx.route.startsWith('/process') &&
          useProcessStore.getState().selectedPid !== null,
      }),
      keywords: ['details', 'inspector', 'pid'],
      execute: () => emitProcessIntent({ kind: 'openSelectedDetails' }),
    },
    {
      id: 'process.openFileLocation',
      titleKey: 'process:commands.openLocation.title',
      descriptionKey: 'process:commands.openLocation.desc',
      category: 'module',
      moduleId: 'process',
      implemented: true,
      isAvailable: (ctx) => ({
        enabled:
          ctx.isDesktopRuntime &&
          ctx.route.startsWith('/process') &&
          Boolean(useProcessStore.getState().selectedDetails?.exePath),
      }),
      keywords: ['explorer', 'file', 'path'],
      execute: () => emitProcessIntent({ kind: 'openFileLocation' }),
    },
    {
      id: 'process.terminate',
      titleKey: 'process:commands.terminate.title',
      descriptionKey: 'process:commands.terminate.desc',
      category: 'module',
      moduleId: 'process',
      implemented: true,
      isAvailable: (ctx) => ({
        enabled:
          ctx.isDesktopRuntime &&
          ctx.route.startsWith('/process') &&
          useProcessStore.getState().selectedPid !== null,
      }),
      keywords: ['kill', 'terminate', 'end process'],
      execute: () => emitProcessIntent({ kind: 'requestTerminateSelected' }),
    },
    {
      id: 'process.terminateTree',
      titleKey: 'process:commands.terminateTree.title',
      descriptionKey: 'process:commands.terminateTree.desc',
      category: 'module',
      moduleId: 'process',
      implemented: true,
      isAvailable: (ctx) => ({
        enabled:
          ctx.isDesktopRuntime &&
          ctx.route.startsWith('/process') &&
          useProcessStore.getState().selectedPid !== null,
      }),
      keywords: ['kill tree', 'terminate tree', 'children'],
      execute: () => emitProcessIntent({ kind: 'requestTerminateTreeSelected' }),
    },
    {
      id: 'port.release',
      titleKey: 'process:commands.portRelease.title',
      descriptionKey: 'process:commands.portRelease.desc',
      category: 'module',
      moduleId: 'process',
      implemented: true,
      isAvailable: (ctx) => ({
        enabled: ctx.isDesktopRuntime && ctx.route.startsWith('/process'),
      }),
      keywords: ['release port', 'free port'],
      execute: () => emitProcessIntent({ kind: 'requestReleasePortSelected' }),
    },
  ];
}

export function registerProcessCommands(navigate: NavigateFunction): () => void {
  return commandRegistry.registerMany(buildProcessCommands(navigate));
}
