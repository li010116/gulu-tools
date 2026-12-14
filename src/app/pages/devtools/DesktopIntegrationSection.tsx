import {
  Activity,
  Bell,
  Command,
  Keyboard,
  Minimize2,
  Power,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { HotkeyRecorder } from '@/components/shortcuts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { Switch } from '@/components/ui/switch';
import { isTauriRuntime } from '@/shared/ipc';
import { isDndActive } from '@/shared/notifications';
import { getTaskProgressPercent } from '@/shared/tasks';
import {
  useLifecycleStore,
  useNotificationStore,
  useSettingsStore,
  useShortcutStore,
  useTaskStore,
} from '@/stores';

export function DesktopIntegrationSection(): ReactElement {
  const { t } = useTranslation(['desktopIntegration', 'common']);
  const trayStatus = useLifecycleStore((s) => s.trayStatus);
  const autostartStatus = useLifecycleStore((s) => s.autostartStatus);
  const lifecycleStatus = useLifecycleStore((s) => s.lifecycleStatus);
  const lastSingleInstance = useLifecycleStore((s) => s.lastSingleInstanceEvent);
  const busy = useLifecycleStore((s) => s.busy);

  const globalStatuses = useShortcutStore((s) => s.globalStatuses);
  const notificationPrefs = useSettingsStore((s) => s.notifications);
  const notifications = useNotificationStore((s) => s.items);
  const capabilities = useNotificationStore((s) => s.capabilities);
  const tasks = useTaskStore((s) => s.tasks);

  const [sandboxShortcut, setSandboxShortcut] = useState<string>('Ctrl+Shift+Y');

  useEffect(() => {
    void useLifecycleStore.getState().refreshDesktopIntegration();
    void useShortcutStore.getState().initializeShortcuts();
    void useTaskStore.getState().initializeTasks();
    void useNotificationStore.getState().refreshCapabilities();
  }, []);

  const dndActive = isDndActive(notificationPrefs);

  return (
    <div className="space-y-(--dt-space-section)">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-(--dt-font-size-section) text-foreground">
            {t('desktopIntegration:devtools.title')}
          </h2>
          <p className="text-(--dt-font-size-secondary) text-muted-foreground">
            {t('desktopIntegration:devtools.description')}
          </p>
        </div>

        <Button
          disabled={busy}
          size="sm"
          variant="outline"
          onClick={() => {
            void useLifecycleStore.getState().refreshDesktopIntegration();
            void useShortcutStore.getState().initializeShortcuts();
            void useTaskStore.getState().initializeTasks();
          }}
        >
          <RefreshCw aria-hidden="true" className="size-3.5" />
          {t('common:actions.refresh')}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 1. Commands & Shortcuts Verification */}
        <Panel className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-medium">
              <Keyboard aria-hidden="true" className="size-4 text-(--dt-brand-primary)" />
              <span>{t('desktopIntegration:devtools.shortcutsTitle')}</span>
            </div>
            <Button
              size="xs"
              variant="default"
              onClick={() => useLifecycleStore.getState().setCommandPaletteOpen(true)}
            >
              <Command aria-hidden="true" className="size-3.5" />
              {t('desktopIntegration:devtools.openPalette')}
            </Button>
          </div>

          <div className="space-y-1.5">
            <span className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('desktopIntegration:devtools.recorderTestLabel')}
            </span>
            <HotkeyRecorder
              defaultAccelerator="Ctrl+Shift+Y"
              scope="application"
              value={sandboxShortcut}
              onCapture={(next) => setSandboxShortcut(next)}
              onClear={() => setSandboxShortcut('')}
              onRecordingChange={(rec) => useShortcutStore.getState().setRecording(rec)}
              onReset={() => setSandboxShortcut('Ctrl+Shift+Y')}
            />
          </div>

          <div className="space-y-1.5 pt-1">
            {Object.values(globalStatuses).length === 0 ? (
              <p className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('desktopIntegration:devtools.noGlobalStatusInBrowser')}
              </p>
            ) : (
              Object.values(globalStatuses).map((status) => (
                <div
                  key={status.id}
                  className="flex items-center justify-between gap-2 rounded border border-(--dt-border-subtle) px-2.5 py-1.5 text-(--dt-font-size-caption)"
                >
                  <span className="font-mono">{status.id}</span>
                  <div className="flex items-center gap-1.5">
                    {status.accelerator ? (
                      <Badge size="sm" variant="outline">
                        {status.accelerator}
                      </Badge>
                    ) : null}
                    <Badge
                      size="sm"
                      variant={
                        !status.implemented
                          ? 'secondary'
                          : status.registered
                            ? 'success'
                            : status.enabled
                              ? 'error'
                              : 'outline'
                      }
                    >
                      {!status.implemented
                        ? t('desktopIntegration:shortcuts.status.reserved')
                        : status.registered
                          ? t('desktopIntegration:shortcuts.status.registered')
                          : status.enabled
                            ? t('desktopIntegration:shortcuts.status.failed')
                            : t('desktopIntegration:shortcuts.status.disabled')}
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </div>
        </Panel>

        {/* 2. Tray, Autostart, Single Instance & Exit */}
        <Panel className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-medium">
              <Power aria-hidden="true" className="size-4 text-(--dt-brand-primary)" />
              <span>{t('desktopIntegration:devtools.lifecycleTitle')}</span>
            </div>
            <Badge size="sm" variant={isTauriRuntime() ? 'info' : 'outline'}>
              {isTauriRuntime()
                ? t('desktopIntegration:devtools.desktopRuntime')
                : t('desktopIntegration:devtools.browserRuntime')}
            </Badge>
          </div>

          <div className="grid grid-cols-2 gap-2 text-(--dt-font-size-caption)">
            <div className="rounded border border-(--dt-border-subtle) p-2">
              <div className="text-muted-foreground">
                {t('desktopIntegration:devtools.trayState')}
              </div>
              <div className="mt-1 font-medium">
                {trayStatus.active
                  ? t('desktopIntegration:devtools.active')
                  : t('desktopIntegration:devtools.inactive')}
              </div>
            </div>
            <div className="rounded border border-(--dt-border-subtle) p-2">
              <div className="text-muted-foreground">
                {t('desktopIntegration:devtools.autostartState')}
              </div>
              <div className="mt-1 font-medium">
                {autostartStatus.osEnabled
                  ? t('desktopIntegration:devtools.enabled')
                  : t('desktopIntegration:devtools.disabled')}
                {autostartStatus.mismatch ? ' (!)' : ''}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded border border-(--dt-border-subtle) px-2.5 py-1.5 text-(--dt-font-size-caption)">
              <span>{t('desktopIntegration:devtools.autostartToggle')}</span>
              <Switch
                checked={
                  isTauriRuntime() && autostartStatus.supported
                    ? autostartStatus.osEnabled
                    : autostartStatus.userPreference
                }
                disabled={busy}
                onCheckedChange={(checked) =>
                  void useLifecycleStore.getState().setAutostartEnabled(checked)
                }
              />
            </div>

            <Button
              disabled={!isTauriRuntime() || !trayStatus.active}
              size="xs"
              variant="outline"
              onClick={() => void useLifecycleStore.getState().hideMainWindowToTray()}
            >
              <Minimize2 aria-hidden="true" className="size-3.5" />
              {t('desktopIntegration:devtools.hideToTray')}
            </Button>

            <Button
              disabled={!isTauriRuntime()}
              size="xs"
              variant="outline"
              onClick={() => void useLifecycleStore.getState().requestExit(false)}
            >
              <ShieldAlert aria-hidden="true" className="size-3.5" />
              {t('desktopIntegration:devtools.testClosePrompt')}
            </Button>
          </div>

          <div className="rounded border border-(--dt-border-subtle) bg-(--dt-bg-subtle)/50 p-2 text-[11px] text-muted-foreground">
            <div>
              {t('desktopIntegration:devtools.singleInstanceInfo', {
                active: String(lifecycleStatus.singleInstanceActive),
                count: lifecycleStatus.launchArgs.length,
              })}
            </div>
            {lastSingleInstance ? (
              <div className="mt-0.5 font-mono">{JSON.stringify(lastSingleInstance.args)}</div>
            ) : null}
          </div>
        </Panel>

        {/* 3. Notifications & DND Verification */}
        <Panel className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-medium">
              <Bell aria-hidden="true" className="size-4 text-(--dt-brand-primary)" />
              <span>{t('desktopIntegration:devtools.notificationsTitle')}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {dndActive ? (
                <Badge size="sm" variant="warning">
                  {t('desktopIntegration:notifications.dnd.activeBadge')}
                </Badge>
              ) : null}
              <Button
                size="xs"
                variant="outline"
                onClick={() => useLifecycleStore.getState().setNotificationCenterOpen(true)}
              >
                {t('desktopIntegration:notifications.settings.openCenter')} ({notifications.length})
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                void useNotificationStore.getState().notify({
                  title: 'DevTools Info Toast',
                  message: 'Verified in-app toast & history delivery.',
                  level: 'info',
                  moduleId: 'devtools',
                })
              }
            >
              Info + Center
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                void useNotificationStore.getState().notify({
                  title: 'Native Toast Check',
                  message: 'Triggered Windows native notification channel with in-app fallback.',
                  level: 'success',
                  moduleId: 'devtools',
                  preferNative: true,
                })
              }
            >
              Native + Center
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                for (let i = 0; i < 3; i += 1) {
                  void useNotificationStore.getState().notify({
                    title: 'Dedupe Group Alert',
                    message: `Deduplicated alert burst iteration #${i + 1}`,
                    level: 'warning',
                    moduleId: 'devtools',
                    groupKey: 'devtools-dedupe',
                  });
                }
              }}
            >
              Dedupe Burst ×3
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                void useNotificationStore.getState().notify({
                  title: 'Sensitive Redaction Check',
                  message: 'Bearer secretToken123456789 password=topsecret',
                  level: 'error',
                  moduleId: 'devtools',
                })
              }
            >
              Sanitize Secret
            </Button>
          </div>

          <div className="text-[11px] text-muted-foreground">
            {t('desktopIntegration:devtools.capabilitySummary', {
              supported: String(capabilities?.nativeSupported ?? false),
              state: capabilities?.permissionState ?? 'unknown',
            })}
          </div>
        </Panel>

        {/* 4. Background Task Center Verification */}
        <Panel className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-medium">
              <Activity aria-hidden="true" className="size-4 text-(--dt-brand-primary)" />
              <span>{t('desktopIntegration:devtools.tasksTitle')}</span>
            </div>
            <Button
              size="xs"
              variant="outline"
              onClick={() => useLifecycleStore.getState().setTaskCenterOpen(true)}
            >
              {t('desktopIntegration:tasks.actions.openCenter')} ({tasks.length})
            </Button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Button
              size="xs"
              variant="default"
              onClick={() => void useTaskStore.getState().createDevSampleTask(false, false)}
            >
              {t('desktopIntegration:devtools.startStandardTask')}
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() => void useTaskStore.getState().createDevSampleTask(false, true)}
            >
              {t('desktopIntegration:devtools.startIndeterminateTask')}
            </Button>
            <Button
              size="xs"
              variant="destructive"
              onClick={() => void useTaskStore.getState().createDevSampleTask(true, false)}
            >
              {t('desktopIntegration:devtools.startFailingTask')}
            </Button>
          </div>

          <div className="space-y-1.5">
            {tasks.slice(0, 3).map((task) => {
              const pct = getTaskProgressPercent(task);
              return (
                <div
                  key={task.id}
                  className="flex items-center justify-between gap-2 rounded border border-(--dt-border-subtle) px-2.5 py-1.5 text-(--dt-font-size-caption)"
                >
                  <span className="truncate font-medium">{task.title}</span>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="tabular-nums text-muted-foreground">
                      {pct !== null ? `${pct}%` : task.status}
                    </span>
                    <Badge size="sm" variant="outline">
                      {t(`desktopIntegration:tasks.status.${task.status}`)}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>
    </div>
  );
}
