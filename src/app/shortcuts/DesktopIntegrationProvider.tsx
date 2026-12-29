import { registerModuleSettings } from '@/modules/settings';
import { emit, listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  LAUNCHER_LOCAL_ROUTE_EVENT,
  LAUNCHER_MAIN_PING_EVENT,
  LAUNCHER_MAIN_READY_EVENT,
  LAUNCHER_ROUTE_EVENT,
  emitLauncherRouteAck,
  type LauncherRouteRequest,
} from '@/shared/ipc/launcher';
import {
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type PropsWithChildren,
  type ReactElement,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { registerCoreCommands } from '@/app/commands/registerCoreCommands';
import { registerApiCommands, registerApiSettings } from '@/modules/api-debugger/integration';
import { ensureFrpModuleSettingsRegistered, registerFrpCommands } from '@/modules/frp';
import {
  ensureClipboardModuleSettingsRegistered,
  registerClipboardCommands,
} from '@/modules/clipboard';
import { ensureMonitorModuleSettingsRegistered, registerMonitorCommands } from '@/modules/monitor';
import { ensureProcessModuleSettingsRegistered, registerProcessCommands } from '@/modules/process';
import { CommandPalette, type CommandPaletteEntry } from '@/components/commands';
import { ExitConfirmationDialog } from '@/components/desktop';
import { NotificationCenterDrawer } from '@/components/notifications';
import { TaskCenterDrawer } from '@/components/tasks';
import { toastManager } from '@/components/ui/toast';
import { commandRegistry, type CommandContextSnapshot } from '@/shared/commands';
import {
  isTauriRuntime,
  type ExitConfirmationPayloadDto,
  type GlobalShortcutStatusDto,
  type ServiceStatusSnapshotDto,
  type ShortcutTriggeredPayload,
  type SingleInstancePayloadDto,
  type TaskItemSnapshotDto,
  type TrayStatusDto,
} from '@/shared/ipc';
import { isDndActive } from '@/shared/notifications';
import { isEditableTarget, matchesKeyboardEvent } from '@/shared/shortcuts';
import {
  registerNotificationToastBridge,
  useLifecycleStore,
  useNotificationStore,
  useSettingsStore,
  useShortcutStore,
  useTaskStore,
} from '@/stores';

function subscribeCommandRegistry(listener: () => void): () => void {
  return commandRegistry.subscribe(listener);
}

let cachedPaletteVersion = 0;
function getCommandVersionSnapshot(): number {
  return cachedPaletteVersion;
}

export function DesktopIntegrationProvider({ children }: PropsWithChildren): ReactElement {
  const { t } = useTranslation('desktopIntegration');
  const navigate = useNavigate();
  const location = useLocation();
  const navigateRef = useRef(navigate);

  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  const developerModeEnabled = useSettingsStore((s) => s.developer.developerModeEnabled);
  const shortcutBindingsPref = useSettingsStore((s) => s.shortcuts.bindings);
  const notificationPrefs = useSettingsStore((s) => s.notifications);

  const commandPaletteOpen = useLifecycleStore((s) => s.commandPaletteOpen);
  const notificationCenterOpen = useLifecycleStore((s) => s.notificationCenterOpen);
  const taskCenterOpen = useLifecycleStore((s) => s.taskCenterOpen);
  const exitPrompt = useLifecycleStore((s) => s.exitPrompt);
  const lifecycleBusy = useLifecycleStore((s) => s.busy);

  const notificationItems = useNotificationStore((s) => s.items);
  const tasks = useTaskStore((s) => s.tasks);
  const services = useTaskStore((s) => s.services);

  useSyncExternalStore(
    (onStoreChange) =>
      subscribeCommandRegistry(() => {
        cachedPaletteVersion += 1;
        onStoreChange();
      }),
    getCommandVersionSnapshot,
  );

  // Register core commands, module settings/commands & Toast bridge cleanly.
  useEffect(() => {
    ensureProcessModuleSettingsRegistered();
    ensureMonitorModuleSettingsRegistered();
    ensureFrpModuleSettingsRegistered();
    ensureClipboardModuleSettingsRegistered();
    registerApiSettings();
    registerModuleSettings({
      moduleId: 'launcher',
      titleKey: 'navigation:routes.launcher',
      descriptionKey: 'navigation:descriptions.launcher',
      implemented: true,
      targetTask: 'TASK-020',
      settings: ['pinyin', 'fuzzy', 'preview', 'recent', 'favorites', 'incognito', 'clipboard'].map(
        (field) => ({
          key: 'launcher.' + field,
          category: 'launcher',
          moduleId: 'launcher',
          titleKey: 'launcher:' + field,
          descriptionKey: 'navigation:descriptions.launcher',
          valueType: 'boolean',
          defaultValue: !['incognito', 'clipboard'].includes(field),
          applyMode: 'instant',
          exportable: field !== 'clipboard',
          resettable: true,
          keywords: ['launcher', field],
        }),
      ),
    });
    const unregisterApi = registerApiCommands((path) => navigateRef.current(path));
    const unregisterCore = registerCoreCommands((...args) =>
      navigateRef.current(...(args as Parameters<typeof navigate>)),
    );
    const unregisterProcess = registerProcessCommands((...args) =>
      navigateRef.current(...(args as Parameters<typeof navigate>)),
    );
    const unregisterMonitor = registerMonitorCommands((...args) =>
      navigateRef.current(...(args as Parameters<typeof navigate>)),
    );
    const unregisterFrp = registerFrpCommands((...args) =>
      navigateRef.current(...(args as Parameters<typeof navigate>)),
    );
    const unregisterClipboard = registerClipboardCommands((...args) =>
      navigateRef.current(...(args as Parameters<typeof navigate>)),
    );

    registerNotificationToastBridge((record) => {
      const typeMap = {
        info: 'info',
        success: 'success',
        warning: 'warning',
        error: 'error',
      } as const;
      toastManager.add({
        title: record.title,
        description: record.message,
        type: typeMap[record.level],
      });
    });

    return () => {
      unregisterApi();
      unregisterClipboard();
      unregisterFrp();
      unregisterMonitor();
      unregisterProcess();
      unregisterCore();
      registerNotificationToastBridge(null);
    };
  }, []);

  // Initialize desktop integration stores + Tauri event subscriptions on mount.
  useEffect(() => {
    void useShortcutStore.getState().initializeShortcuts();
    void useTaskStore.getState().initializeTasks();
    void useLifecycleStore.getState().refreshDesktopIntegration();
    void useNotificationStore.getState().refreshCapabilities();
    useNotificationStore.getState().pruneExpired();

    const ALLOWED_LAUNCHER_ROUTE =
      /^\/(?:settings|monitor|process|frp|api|clipboard|launcher)(?:\?[a-zA-Z0-9_=&.%:+-]+)?$/;

    const dispatchIncomingRoute = (payload: string | LauncherRouteRequest) => {
      const target = typeof payload === 'string' ? payload : payload?.target;
      const requestId = typeof payload === 'string' ? undefined : payload?.requestId;
      if (
        typeof target !== 'string' ||
        !ALLOWED_LAUNCHER_ROUTE.test(target) ||
        target.includes('..')
      ) {
        if (requestId) {
          emitLauncherRouteAck({ requestId, ok: false, reason: 'invalid' });
        }
        return;
      }
      const nextUrl = requestId
        ? `${target}${target.includes('?') ? '&' : '?'}_lr=${encodeURIComponent(requestId)}`
        : target;
      void navigateRef.current(nextUrl);
      if (requestId && target.startsWith('/launcher')) {
        emitLauncherRouteAck({ requestId, ok: true });
      }
    };

    const onLocalRoute = (event: Event) => {
      const detail = (event as CustomEvent<LauncherRouteRequest>).detail;
      if (detail) dispatchIncomingRoute(detail);
    };
    window.addEventListener(LAUNCHER_LOCAL_ROUTE_EVENT, onLocalRoute);

    if (!isTauriRuntime()) {
      return () => {
        window.removeEventListener(LAUNCHER_LOCAL_ROUTE_EVENT, onLocalRoute);
      };
    }

    let disposed = false;
    const unlisteners: UnlistenFn[] = [];
    const currentLabel = getCurrentWindow().label;

    const getCtx = (): CommandContextSnapshot => ({
      route: window.location.hash.replace(/^#/, '') || '/',
      isDesktopRuntime: true,
      developerModeEnabled: useSettingsStore.getState().developer.developerModeEnabled,
    });

    const attach = async () => {
      const fns = await Promise.all([
        listen<ShortcutTriggeredPayload>('app:shortcut-triggered', (event) => {
          if (!disposed && currentLabel === 'main') {
            void commandRegistry.execute(event.payload.commandId, getCtx());
          }
        }),
        listen(LAUNCHER_MAIN_PING_EVENT, () => {
          if (!disposed && currentLabel === 'main') {
            void emit(LAUNCHER_MAIN_READY_EVENT, null).catch(() => {});
          }
        }),
        listen<string | LauncherRouteRequest>(LAUNCHER_ROUTE_EVENT, (event) => {
          if (!disposed && currentLabel === 'main') {
            dispatchIncomingRoute(event.payload);
          }
        }),
        listen<string>('app:command-triggered', (event) => {
          if (!disposed && currentLabel === 'main') {
            void commandRegistry.execute(event.payload, getCtx());
          }
        }),
        listen<GlobalShortcutStatusDto[]>('app:shortcuts-changed', (event) => {
          if (!disposed) {
            useShortcutStore.getState().applyGlobalStatuses(event.payload);
          }
        }),
        listen<TrayStatusDto>('app:tray-changed', (event) => {
          if (!disposed) {
            useLifecycleStore.getState().applyTrayStatus(event.payload);
          }
        }),
        listen<boolean>('app:window-hidden-to-tray', (event) => {
          if (!disposed) {
            useLifecycleStore.getState().setHiddenToTray(event.payload);
          }
        }),
        listen<SingleInstancePayloadDto>('app:single-instance-activated', (event) => {
          if (!disposed && currentLabel === 'main') {
            useLifecycleStore.getState().recordSingleInstanceEvent(event.payload);
            void useNotificationStore.getState().notify({
              title: t('lifecycle.singleInstanceTitle'),
              message: t('lifecycle.singleInstanceBody'),
              level: 'info',
              moduleId: 'app',
              groupKey: 'single-instance-wake',
              toastOnly: true,
            });
          }
        }),
        listen<ExitConfirmationPayloadDto>('app:exit-confirmation-requested', (event) => {
          if (!disposed && currentLabel === 'main') {
            useLifecycleStore.getState().setExitPrompt(event.payload);
          }
        }),
        listen<TaskItemSnapshotDto>('app:task-updated', (event) => {
          if (!disposed) {
            useTaskStore.getState().upsertTaskSnapshot(event.payload);
          }
        }),
        listen<ServiceStatusSnapshotDto>('app:service-updated', (event) => {
          if (!disposed) {
            useTaskStore.getState().upsertServiceSnapshot(event.payload);
          }
        }),
      ]);

      if (disposed) {
        for (const unlisten of fns) unlisten();
      } else {
        unlisteners.push(...fns);
        if (currentLabel === 'main') {
          void emit(LAUNCHER_MAIN_READY_EVENT, null).catch(() => {});
        }
      }
    };

    void attach().catch(() => {
      // Ignore listener teardown races.
    });

    return () => {
      disposed = true;
      window.removeEventListener(LAUNCHER_LOCAL_ROUTE_EVENT, onLocalRoute);
      for (const unlisten of unlisteners) {
        unlisten();
      }
    };
  }, [t]);

  // Unified Application & Context shortcut dispatcher.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent, captureResponseFind = false): void => {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      const shortcutState = useShortcutStore.getState();
      if (shortcutState.isRecording) return;

      const editable = isEditableTarget(event.target);
      const effectiveBindings = shortcutState.getAllEffectiveBindings();
      const ctx: CommandContextSnapshot = {
        route: location.pathname,
        isDesktopRuntime: isTauriRuntime(),
        developerModeEnabled: useSettingsStore.getState().developer.developerModeEnabled,
      };

      for (const binding of effectiveBindings) {
        if (captureResponseFind && binding.descriptor.commandId !== 'api.searchResponse') continue;
        if (binding.descriptor.scope === 'global') continue;
        if (!binding.descriptor.implemented || !binding.enabled || !binding.accelerator) continue;
        const apiShortcut = binding.descriptor.moduleId === 'api';
        if (
          apiShortcut &&
          (location.pathname !== '/api' ||
            document.querySelector('[role="dialog"][aria-modal="true"]'))
        )
          continue;

        if (binding.descriptor.scope === 'context' && binding.descriptor.contextScope) {
          if (!shortcutState.activeContextScopes.includes(binding.descriptor.contextScope)) {
            continue;
          }
        }

        if (editable && !captureResponseFind) {
          const allowInEditable =
            binding.descriptor.id === 'app.openCommandPalette' ||
            binding.descriptor.id === 'app.openSettings' ||
            (apiShortcut &&
              ['api.send', 'api.save', 'api.focusUrl'].includes(binding.descriptor.commandId));
          if (!allowInEditable) continue;
        }

        if (matchesKeyboardEvent(event, binding.accelerator)) {
          event.preventDefault();
          if (captureResponseFind) event.stopPropagation();
          void commandRegistry.execute(binding.descriptor.commandId, ctx);
          return;
        }
      }
    };

    // The read-only Monaco editor would otherwise consume Find for just the visible page.
    const captureFind = (event: KeyboardEvent) => {
      if (
        location.pathname === '/api' &&
        event.target instanceof Element &&
        event.target.closest('[data-api-paged-response]')
      )
        onKeyDown(event, true);
    };
    window.addEventListener('keydown', captureFind, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', captureFind, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [location.pathname, shortcutBindingsPref]);

  const commandCtx: CommandContextSnapshot = useMemo(
    () => ({
      route: location.pathname,
      isDesktopRuntime: isTauriRuntime(),
      developerModeEnabled,
    }),
    [developerModeEnabled, location.pathname],
  );

  const paletteEntries: readonly CommandPaletteEntry[] = useMemo(() => {
    const allBindings = useShortcutStore.getState().getAllEffectiveBindings();
    const commandShortcutMap = new Map<string, string>();
    for (const binding of allBindings) {
      if (binding.enabled && binding.accelerator && binding.descriptor.implemented) {
        if (!commandShortcutMap.has(binding.descriptor.commandId)) {
          commandShortcutMap.set(binding.descriptor.commandId, binding.accelerator);
        }
      }
    }
    return commandRegistry.listForPalette(commandCtx).map((entry) => ({
      ...entry,
      accelerator: commandShortcutMap.get(entry.command.id),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commandCtx, shortcutBindingsPref, commandPaletteOpen]);

  const dndActive = isDndActive(notificationPrefs);

  return (
    <>
      {children}

      <CommandPalette
        items={paletteEntries}
        open={commandPaletteOpen}
        recentIds={commandRegistry.getRecentIds()}
        onExecute={async (cmd, targetId) => {
          await commandRegistry.execute(cmd.id, commandCtx, targetId);
        }}
        onOpenChange={(open) => useLifecycleStore.getState().setCommandPaletteOpen(open)}
      />

      <NotificationCenterDrawer
        dndActive={dndActive}
        items={notificationItems}
        open={notificationCenterOpen}
        onClearAll={() => useNotificationStore.getState().clearAll()}
        onExecuteAction={async (item) => {
          useNotificationStore.getState().markRead(item.id);
          useLifecycleStore.getState().setNotificationCenterOpen(false);
          if (item.actionCommandId) {
            await commandRegistry.execute(item.actionCommandId, commandCtx);
          } else if (item.actionRoute) {
            navigate(item.actionRoute);
          }
        }}
        onMarkAllRead={() => useNotificationStore.getState().markAllRead()}
        onMarkRead={(id) => useNotificationStore.getState().markRead(id)}
        onMarkUnread={(id) => useNotificationStore.getState().markUnread(id)}
        onOpenChange={(open) => useLifecycleStore.getState().setNotificationCenterOpen(open)}
        onRemove={(id) => useNotificationStore.getState().removeNotification(id)}
        onToggleDnd={async () => {
          await useSettingsStore.getState().updateNotifications({
            dndMode: dndActive ? 'off' : 'on',
          });
        }}
      />

      <TaskCenterDrawer
        open={taskCenterOpen}
        services={services}
        tasks={tasks}
        onCancelTask={(id) => useTaskStore.getState().cancelTask(id)}
        onClearCompleted={() => useTaskStore.getState().clearCompleted()}
        onOpenChange={(open) => useLifecycleStore.getState().setTaskCenterOpen(open)}
        onPauseTask={(id) => useTaskStore.getState().pauseTask(id)}
        onResumeTask={(id) => useTaskStore.getState().resumeTask(id)}
        onRetryTask={(id) => useTaskStore.getState().retryTask(id)}
      />

      <ExitConfirmationDialog
        busy={lifecycleBusy}
        prompt={exitPrompt}
        onCancel={() => useLifecycleStore.getState().setExitPrompt(null)}
        onConfirmExit={async (rememberChoice, nextBehavior) => {
          if (rememberChoice && nextBehavior) {
            await useSettingsStore.getState().updateGeneral({
              closeBehavior: nextBehavior,
              backgroundPromptShown: true,
            });
          }
          await useLifecycleStore.getState().requestExit(true);
        }}
        onMinimizeToTray={async (rememberChoice) => {
          if (rememberChoice) {
            await useSettingsStore.getState().updateGeneral({
              closeBehavior: 'minimize-to-tray',
              backgroundPromptShown: true,
            });
          }
          await useLifecycleStore.getState().hideMainWindowToTray();
        }}
      />
    </>
  );
}
