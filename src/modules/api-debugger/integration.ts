import { commandRegistry, type CommandDescriptor } from '@/shared/commands';
import { registerModuleSettings } from '@/modules/settings';
import { defaultPreferences, protocolOf } from './requestModel';
import { useApiWorkspace } from './useApiWorkspace';
import { apiDebugger } from '@/shared/ipc/apiDebugger';
import { apiSearchTargets } from './requestModel';

export function registerApiSettings(): void {
  registerModuleSettings({
    moduleId: 'api',
    titleKey: 'navigation:routes.api',
    descriptionKey: 'navigation:descriptions.api',
    targetTask: 'TASK-018',
    implemented: true,
    settings: (Object.keys(defaultPreferences) as (keyof typeof defaultPreferences)[]).map(
      (key) => ({
        key: `api.${key}`,
        moduleId: 'api',
        category: 'modules',
        titleKey: `api:settings.${key}`,
        descriptionKey:
          key === 'privateHistory'
            ? 'api:settings.privateHistoryHint'
            : key === 'historyBody'
              ? 'api:settings.historyBodyHint'
              : 'api:settings.historyHint',
        valueType: typeof defaultPreferences[key] === 'boolean' ? 'boolean' : 'number',
        defaultValue: defaultPreferences[key],
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['api', 'http', 'history'],
      }),
    ),
  });
}

export function registerApiCommands(navigate: (path: string) => void): () => void {
  const commands: CommandDescriptor[] = [
    {
      id: 'api.open',
      category: 'module',
      moduleId: 'api',
      implemented: true,
      titleKey: 'navigation:routes.api',
      descriptionKey: 'navigation:descriptions.api',
      keywords: ['http', 'api', 'graphql', 'curl'],
      loadTargets: async () =>
        apiSearchTargets(useApiWorkspace.getState().data ?? (await apiDebugger.workspace())),
      execute: (id) => {
        const target =
          typeof id === 'string' && /^(collection|request):[a-zA-Z0-9_-]{1,96}$/.test(id)
            ? id.split(':')
            : null;
        navigate(target ? '/api?' + target[0] + '=' + target[1] : '/api');
      },
    },
  ];
  const actions: Record<string, () => void | Promise<void>> = {
    send: () => {
      const store = useApiWorkspace.getState();
      const id = store.data?.activeId;
      const request = store.data?.tabs.find((tab) => tab.id === id)?.request;
      if (id && request?.url.trim()) {
        if (protocolOf(request) === 'WebSocket') document.getElementById('api-ws-toggle')?.click();
        else return store.send(id);
      }
    },
    save: () => useApiWorkspace.getState().save(),
    newRequest: () => useApiWorkspace.getState().add(),
    closeTab: () => {
      const store = useApiWorkspace.getState();
      if (store.data?.activeId) store.close(store.data.activeId);
    },
    restoreTab: () => useApiWorkspace.getState().restore(),
    focusUrl: () => document.getElementById('api-debugger-url')?.focus(),
    searchResponse: () => {
      const search = document.getElementById('api-response-search');
      if (search) search.focus();
      else document.querySelector<HTMLElement>('[data-api-response-find]')?.click();
    },
    switchTab: () => {
      const store = useApiWorkspace.getState();
      const data = store.data;
      if (!data?.tabs.length) return;
      const current = data.tabs.findIndex((tab) => tab.id === data.activeId);
      const next = data.tabs[(current + 1) % data.tabs.length]!;
      store.change((old) => ({ ...old, activeId: next.id }));
    },
    cancel: () => {
      const store = useApiWorkspace.getState();
      if (store.data?.activeId) return store.cancel(store.data.activeId);
    },
  };
  for (const [id, execute] of Object.entries(actions)) {
    commands.push({
      id: `api.${id}`,
      titleKey: `api:${id}`,
      category: 'workspace',
      moduleId: 'api',
      implemented: true,
      showInPalette: false,
      isAvailable: (context) => ({ enabled: context.route === '/api' }),
      execute,
    });
  }
  return commandRegistry.registerMany(commands);
}
