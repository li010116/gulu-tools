import { AlertTriangle, Bell, CheckCircle2, Keyboard, RotateCcw, Send } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { HotkeyRecorder } from '@/components/shortcuts';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import { SearchInput } from '@/components/ui/input-extras';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { translateDynamicKey } from '@/i18n';
import type { DndMode } from '@/shared/ipc';
import { isDndActive } from '@/shared/notifications';
import type { ShortcutScope } from '@/shared/shortcuts';
import {
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_TASK_PREFS,
  useLifecycleStore,
  useNotificationStore,
  useSettingsStore,
  useShortcutStore,
} from '@/stores';
import { SettingRow, SettingSection } from '../components/SettingControlPrimitives';

interface PendingConflictPrompt {
  readonly targetId: string;
  readonly conflictId: string;
  readonly accelerator: string;
}

const RETENTION_OPTIONS = [1, 3, 7, 14, 30, 90] as const;
const MAX_HISTORY_OPTIONS = [25, 50, 100, 250, 500] as const;
const HOUR_OPTIONS = Array.from({ length: 24 }, (_, h) => h);

export function ShortcutsSettingsPanel({
  highlightedId,
}: {
  readonly highlightedId?: string;
}): ReactElement {
  const { t } = useTranslation(['desktopIntegration', 'settingsCenter', 'common']);
  const descriptors = useShortcutStore((s) => s.descriptors);
  const globalStatuses = useShortcutStore((s) => s.globalStatuses);
  const busy = useShortcutStore((s) => s.busy);
  const bindingsPref = useSettingsStore((s) => s.shortcuts.bindings);

  const [query, setQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<ShortcutScope | 'all'>('all');
  const [rowErrors, setRowErrors] = useState<Readonly<Record<string, string>>>({});
  const [conflictPrompt, setConflictPrompt] = useState<PendingConflictPrompt | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  useEffect(() => {
    void useShortcutStore.getState().initializeShortcuts();
  }, []);

  const effectiveBindings = useMemo(
    () => useShortcutStore.getState().getAllEffectiveBindings(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [descriptors, globalStatuses, bindingsPref],
  );

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    return effectiveBindings.filter((item) => {
      if (scopeFilter !== 'all' && item.descriptor.scope !== scopeFilter) return false;
      if (!trimmed) return true;
      const title = translateDynamicKey(item.descriptor.titleKey).toLowerCase();
      const desc = translateDynamicKey(item.descriptor.descriptionKey).toLowerCase();
      const accel = (item.accelerator ?? '').toLowerCase();
      return (
        title.includes(trimmed) ||
        desc.includes(trimmed) ||
        accel.includes(trimmed) ||
        item.descriptor.id.toLowerCase().includes(trimmed)
      );
    });
  }, [effectiveBindings, query, scopeFilter]);

  const setRowError = (id: string, messageKey?: string) => {
    setRowErrors((prev) => {
      const next = { ...prev };
      if (messageKey) {
        next[id] = messageKey;
      } else {
        delete next[id];
      }
      return next;
    });
  };

  const handleOutcome = (
    id: string,
    outcome: Awaited<
      ReturnType<ReturnType<typeof useShortcutStore.getState>['updateShortcutBinding']>
    >,
    candidateAccelerator?: string,
  ) => {
    if (outcome.ok) {
      setRowError(id);
      return;
    }
    if (outcome.conflicts.length > 0 && candidateAccelerator) {
      setConflictPrompt({
        targetId: id,
        conflictId: outcome.conflicts[0]!,
        accelerator: candidateAccelerator,
      });
      return;
    }
    setRowError(id, outcome.errorKey);
  };

  const conflictTargetItem = conflictPrompt
    ? effectiveBindings.find((b) => b.descriptor.id === conflictPrompt.conflictId)
    : undefined;

  return (
    <div
      className={
        highlightedId === 'setting-shortcuts-catalog'
          ? 'space-y-(--dt-space-section) rounded-xl ring-2 ring-(--dt-brand-primary)/40'
          : 'space-y-(--dt-space-section)'
      }
      id="setting-shortcuts-catalog"
    >
      <Alert variant="info">
        <Keyboard aria-hidden="true" />
        <AlertTitle>{t('desktopIntegration:shortcuts.settings.bannerTitle')}</AlertTitle>
        <AlertDescription>{t('desktopIntegration:shortcuts.settings.bannerDesc')}</AlertDescription>
      </Alert>

      <SettingSection
        description={t('desktopIntegration:shortcuts.settings.sectionDesc')}
        title={t('desktopIntegration:shortcuts.settings.sectionTitle')}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'global', 'application', 'context'] as const).map((scope) => (
              <Button
                key={scope}
                size="xs"
                variant={scopeFilter === scope ? 'default' : 'outline'}
                onClick={() => setScopeFilter(scope)}
              >
                {t(`desktopIntegration:shortcuts.scopes.${scope}`)}
              </Button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <SearchInput
              className="w-56"
              debounceMs={120}
              placeholder={t('desktopIntegration:shortcuts.settings.searchPlaceholder')}
              value={query}
              onSearch={setQuery}
              onValueChange={setQuery}
            />
            <Button
              disabled={busy}
              size="xs"
              variant="outline"
              onClick={() => setConfirmResetAll(true)}
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              {t('desktopIntegration:shortcuts.settings.resetAll')}
            </Button>
          </div>
        </div>

        <div className="@container flex flex-col divide-y divide-(--dt-border-subtle)">
          {filtered.map((item) => {
            const d = item.descriptor;
            const globalFailed =
              d.scope === 'global' && d.implemented && item.enabled && !item.registered;
            const rowErrorKey = rowErrors[d.id];
            const rowError = rowErrorKey
              ? translateDynamicKey(rowErrorKey)
              : globalFailed && item.errorReason
                ? t('desktopIntegration:shortcuts.status.reasonPrefix', {
                    reason: item.errorReason.includes(':')
                      ? translateDynamicKey(item.errorReason)
                      : item.errorReason,
                  })
                : undefined;
            const errorId = `shortcut-error-${d.id}`;

            return (
              <div
                key={d.id}
                className="grid min-w-0 grid-cols-1 gap-x-3 gap-y-2 py-3 first:pt-1 last:pb-1 @2xl:grid-cols-2 @2xl:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-(--dt-font-size-body)">
                      {translateDynamicKey(d.titleKey)}
                    </span>
                    <Badge size="sm" variant="outline">
                      {t(`desktopIntegration:shortcuts.scopes.${d.scope}`)}
                    </Badge>
                    {!d.implemented && d.reservedForTask ? (
                      <Badge size="sm" variant="secondary">
                        {t('settingsCenter:common.reservedFor', { task: d.reservedForTask })}
                      </Badge>
                    ) : d.scope === 'global' ? (
                      globalFailed ? (
                        <Badge size="sm" variant="error">
                          <AlertTriangle aria-hidden="true" className="size-3" />
                          {t('desktopIntegration:shortcuts.status.failed')}
                        </Badge>
                      ) : item.enabled && item.registered ? (
                        <Badge size="sm" variant="success">
                          <CheckCircle2 aria-hidden="true" className="size-3" />
                          {t('desktopIntegration:shortcuts.status.registered')}
                        </Badge>
                      ) : (
                        <Badge size="sm" variant="secondary">
                          {t('desktopIntegration:shortcuts.status.disabled')}
                        </Badge>
                      )
                    ) : null}
                  </div>
                  <p className="text-(--dt-font-size-caption) text-muted-foreground">
                    {translateDynamicKey(d.descriptionKey)}
                  </p>
                </div>

                <div className="flex min-w-0 items-center gap-3 @2xl:justify-self-end">
                  <HotkeyRecorder
                    busy={busy}
                    className="min-w-0 wrap-anywhere"
                    defaultAccelerator={d.defaultAccelerator}
                    disabled={!d.implemented || !d.editable}
                    scope={d.scope}
                    value={item.accelerator}
                    onCapture={async (nextAccel) => {
                      const outcome = await useShortcutStore
                        .getState()
                        .updateShortcutBinding(d.id, {
                          accelerator: nextAccel,
                          enabled: true,
                        });
                      handleOutcome(d.id, outcome, nextAccel);
                    }}
                    onClear={async () => {
                      const outcome = await useShortcutStore
                        .getState()
                        .updateShortcutBinding(d.id, {
                          accelerator: '',
                          enabled: false,
                        });
                      handleOutcome(d.id, outcome);
                    }}
                    onRecordingChange={(rec) => useShortcutStore.getState().setRecording(rec)}
                    onReset={async () => {
                      const outcome = await useShortcutStore.getState().resetShortcut(d.id);
                      handleOutcome(d.id, outcome);
                    }}
                  />

                  <Switch
                    aria-describedby={rowError ? errorId : undefined}
                    aria-label={translateDynamicKey(d.titleKey)}
                    checked={item.enabled}
                    disabled={!d.implemented || busy || !item.accelerator}
                    onCheckedChange={async (checked) => {
                      const outcome = await useShortcutStore
                        .getState()
                        .updateShortcutBinding(d.id, { enabled: checked });
                      handleOutcome(d.id, outcome, item.accelerator);
                    }}
                  />
                </div>
                {rowError ? (
                  <p
                    className="col-span-full wrap-anywhere text-(--dt-font-size-caption) text-destructive-foreground"
                    id={errorId}
                    role="alert"
                  >
                    {rowError}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      </SettingSection>

      <AlertDialog
        open={conflictPrompt !== null}
        onOpenChange={(open) => {
          if (!open) setConflictPrompt(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('desktopIntegration:shortcuts.conflictDialog.title')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('desktopIntegration:shortcuts.conflictDialog.description', {
                accelerator: conflictPrompt?.accelerator ?? '',
                conflictName: conflictTargetItem
                  ? translateDynamicKey(conflictTargetItem.descriptor.titleKey)
                  : (conflictPrompt?.conflictId ?? ''),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setConflictPrompt(null)}>
              {t('common:actions.cancel')}
            </Button>
            <Button
              variant="default"
              onClick={async () => {
                if (!conflictPrompt) return;
                const { targetId, conflictId, accelerator } = conflictPrompt;
                setConflictPrompt(null);
                const outcome = await useShortcutStore
                  .getState()
                  .replaceConflictAndUpdate(targetId, conflictId, accelerator);
                handleOutcome(targetId, outcome, accelerator);
              }}
            >
              {t('desktopIntegration:shortcuts.conflictDialog.replaceAction')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>

      <DangerDialog
        confirmLabel={t('desktopIntegration:shortcuts.settings.resetAll')}
        description={t('desktopIntegration:shortcuts.settings.resetAllConfirmDesc')}
        open={confirmResetAll}
        title={t('desktopIntegration:shortcuts.settings.resetAllConfirmTitle')}
        onConfirm={async () => {
          await useShortcutStore.getState().resetAllShortcuts();
          setRowErrors({});
        }}
        onOpenChange={setConfirmResetAll}
      />
    </div>
  );
}

export function NotificationsSettingsPanel({
  highlightedId,
}: {
  readonly highlightedId?: string;
}): ReactElement {
  const { t } = useTranslation(['desktopIntegration', 'settingsCenter', 'common']);
  const notifications = useSettingsStore((s) => s.notifications);
  const tasks = useSettingsStore((s) => s.tasks);
  const updateNotifications = useSettingsStore((s) => s.updateNotifications);
  const updateTasks = useSettingsStore((s) => s.updateTasks);
  const resetCategory = useSettingsStore((s) => s.resetCategory);
  const capabilities = useNotificationStore((s) => s.capabilities);
  const lastNativeResultReason = useNotificationStore((s) => s.lastNativeResultReason);

  useEffect(() => {
    void useNotificationStore.getState().refreshCapabilities();
  }, []);

  const dndActive = isDndActive(notifications);

  return (
    <div className="space-y-(--dt-space-section)">
      <Alert variant="info">
        <Bell aria-hidden="true" />
        <AlertTitle>{t('desktopIntegration:notifications.settings.capabilityTitle')}</AlertTitle>
        <AlertDescription>
          {capabilities?.nativeSupported
            ? t('desktopIntegration:notifications.settings.capabilitySupported')
            : t('desktopIntegration:notifications.settings.capabilityFallback')}
          {lastNativeResultReason ? ` (${lastNativeResultReason})` : ''}
        </AlertDescription>
      </Alert>

      <SettingSection
        description={t('desktopIntegration:notifications.settings.channelsDesc')}
        resetLabel={t('settingsCenter:common.resetCategory')}
        title={t('desktopIntegration:notifications.settings.channelsTitle')}
        onResetSection={() => void resetCategory('notifications')}
      >
        <SettingRow
          description={t('desktopIntegration:notifications.settings.inAppDesc')}
          highlighted={highlightedId === 'setting-notifications-inAppEnabled'}
          id="setting-notifications-inAppEnabled"
          modified={notifications.inAppEnabled !== DEFAULT_NOTIFICATION_PREFS.inAppEnabled}
          title={t('desktopIntegration:notifications.settings.inAppTitle')}
          onReset={() =>
            void updateNotifications({ inAppEnabled: DEFAULT_NOTIFICATION_PREFS.inAppEnabled })
          }
        >
          <Switch
            checked={notifications.inAppEnabled}
            onCheckedChange={(v) => void updateNotifications({ inAppEnabled: v })}
          />
        </SettingRow>

        <SettingRow
          description={t('desktopIntegration:notifications.settings.nativeDesc')}
          highlighted={highlightedId === 'setting-notifications-windowsNativeEnabled'}
          id="setting-notifications-windowsNativeEnabled"
          modified={
            notifications.windowsNativeEnabled !== DEFAULT_NOTIFICATION_PREFS.windowsNativeEnabled
          }
          title={t('desktopIntegration:notifications.settings.nativeTitle')}
          onReset={() =>
            void updateNotifications({
              windowsNativeEnabled: DEFAULT_NOTIFICATION_PREFS.windowsNativeEnabled,
            })
          }
        >
          <Switch
            checked={notifications.windowsNativeEnabled}
            onCheckedChange={(v) => void updateNotifications({ windowsNativeEnabled: v })}
          />
        </SettingRow>

        <SettingRow
          description={t('desktopIntegration:notifications.settings.soundDesc')}
          modified={notifications.soundEnabled !== DEFAULT_NOTIFICATION_PREFS.soundEnabled}
          title={t('desktopIntegration:notifications.settings.soundTitle')}
          onReset={() =>
            void updateNotifications({ soundEnabled: DEFAULT_NOTIFICATION_PREFS.soundEnabled })
          }
        >
          <Switch
            checked={notifications.soundEnabled}
            onCheckedChange={(v) => void updateNotifications({ soundEnabled: v })}
          />
        </SettingRow>

        <SettingRow
          description={t('desktopIntegration:notifications.settings.dndDesc')}
          highlighted={highlightedId === 'setting-notifications-dndMode'}
          id="setting-notifications-dndMode"
          modified={notifications.dndMode !== DEFAULT_NOTIFICATION_PREFS.dndMode}
          title={t('desktopIntegration:notifications.settings.dndTitle')}
          onReset={() => void updateNotifications({ dndMode: DEFAULT_NOTIFICATION_PREFS.dndMode })}
        >
          <div className="flex flex-wrap items-center gap-2">
            {dndActive ? (
              <Badge size="sm" variant="warning">
                {t('desktopIntegration:notifications.dnd.activeBadge')}
              </Badge>
            ) : null}
            <Select
              value={notifications.dndMode}
              onValueChange={(val) => {
                if (val) void updateNotifications({ dndMode: val as DndMode });
              }}
            >
              <SelectTrigger className="w-40" size="sm">
                <SelectValue>
                  {t(`desktopIntegration:notifications.dnd.modes.${notifications.dndMode}`)}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="off">
                  {t('desktopIntegration:notifications.dnd.modes.off')}
                </SelectItem>
                <SelectItem value="on">
                  {t('desktopIntegration:notifications.dnd.modes.on')}
                </SelectItem>
                <SelectItem value="scheduled">
                  {t('desktopIntegration:notifications.dnd.modes.scheduled')}
                </SelectItem>
              </SelectPopup>
            </Select>
          </div>
        </SettingRow>

        {notifications.dndMode === 'scheduled' ? (
          <SettingRow
            description={t('desktopIntegration:notifications.settings.dndScheduleDesc')}
            title={t('desktopIntegration:notifications.settings.dndScheduleTitle')}
          >
            <div className="flex items-center gap-2">
              <Select
                value={String(notifications.dndStartHour)}
                onValueChange={(val) => {
                  if (val !== null) void updateNotifications({ dndStartHour: Number(val) });
                }}
              >
                <SelectTrigger className="w-24" size="sm">
                  <SelectValue>
                    {String(notifications.dndStartHour).padStart(2, '0')}:00
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {HOUR_OPTIONS.map((hour) => (
                    <SelectItem key={hour} value={String(hour)}>
                      {String(hour).padStart(2, '0')}:00
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              <span className="text-muted-foreground">–</span>
              <Select
                value={String(notifications.dndEndHour)}
                onValueChange={(val) => {
                  if (val !== null) void updateNotifications({ dndEndHour: Number(val) });
                }}
              >
                <SelectTrigger className="w-24" size="sm">
                  <SelectValue>{String(notifications.dndEndHour).padStart(2, '0')}:00</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {HOUR_OPTIONS.map((hour) => (
                    <SelectItem key={hour} value={String(hour)}>
                      {String(hour).padStart(2, '0')}:00
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          </SettingRow>
        ) : null}

        <SettingRow
          description={t('desktopIntegration:notifications.settings.retentionDesc')}
          modified={notifications.retentionDays !== DEFAULT_NOTIFICATION_PREFS.retentionDays}
          title={t('desktopIntegration:notifications.settings.retentionTitle')}
          onReset={() =>
            void updateNotifications({ retentionDays: DEFAULT_NOTIFICATION_PREFS.retentionDays })
          }
        >
          <Select
            value={String(notifications.retentionDays)}
            onValueChange={(val) => {
              if (val) void updateNotifications({ retentionDays: Number(val) });
            }}
          >
            <SelectTrigger className="w-32" size="sm">
              <SelectValue>
                {t('desktopIntegration:notifications.settings.retentionDaysOption', {
                  days: notifications.retentionDays,
                })}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {RETENTION_OPTIONS.map((days) => (
                <SelectItem key={days} value={String(days)}>
                  {t('desktopIntegration:notifications.settings.retentionDaysOption', { days })}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </SettingRow>

        <SettingRow
          description={t('desktopIntegration:notifications.settings.testDesc')}
          title={t('desktopIntegration:notifications.settings.testTitle')}
        >
          <div className="flex items-center gap-2">
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                void useNotificationStore.getState().notify({
                  title: t('desktopIntegration:notifications.testSample.title'),
                  message: t('desktopIntegration:notifications.testSample.message'),
                  level: 'info',
                  moduleId: 'settings',
                  preferNative: true,
                });
              }}
            >
              <Send aria-hidden="true" className="size-3.5" />
              {t('desktopIntegration:notifications.settings.sendTest')}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => useLifecycleStore.getState().setNotificationCenterOpen(true)}
            >
              {t('desktopIntegration:notifications.settings.openCenter')}
            </Button>
          </div>
        </SettingRow>
      </SettingSection>

      <SettingSection
        description={t('desktopIntegration:tasks.settings.sectionDesc')}
        resetLabel={t('settingsCenter:common.resetCategory')}
        title={t('desktopIntegration:tasks.settings.sectionTitle')}
        onResetSection={() => void resetCategory('tasks')}
      >
        <SettingRow
          description={t('desktopIntegration:tasks.settings.notifyOnCompleteDesc')}
          highlighted={highlightedId === 'setting-tasks-notifyOnComplete'}
          id="setting-tasks-notifyOnComplete"
          modified={tasks.notifyOnComplete !== DEFAULT_TASK_PREFS.notifyOnComplete}
          title={t('desktopIntegration:tasks.settings.notifyOnCompleteTitle')}
          onReset={() =>
            void updateTasks({ notifyOnComplete: DEFAULT_TASK_PREFS.notifyOnComplete })
          }
        >
          <Switch
            checked={tasks.notifyOnComplete}
            onCheckedChange={(v) => void updateTasks({ notifyOnComplete: v })}
          />
        </SettingRow>

        <SettingRow
          description={t('desktopIntegration:tasks.settings.notifyOnFailureDesc')}
          modified={tasks.notifyOnFailure !== DEFAULT_TASK_PREFS.notifyOnFailure}
          title={t('desktopIntegration:tasks.settings.notifyOnFailureTitle')}
          onReset={() => void updateTasks({ notifyOnFailure: DEFAULT_TASK_PREFS.notifyOnFailure })}
        >
          <Switch
            checked={tasks.notifyOnFailure}
            onCheckedChange={(v) => void updateTasks({ notifyOnFailure: v })}
          />
        </SettingRow>

        <SettingRow
          description={t('desktopIntegration:tasks.settings.maxHistoryDesc')}
          modified={tasks.maxHistory !== DEFAULT_TASK_PREFS.maxHistory}
          title={t('desktopIntegration:tasks.settings.maxHistoryTitle')}
          onReset={() => void updateTasks({ maxHistory: DEFAULT_TASK_PREFS.maxHistory })}
        >
          <Select
            value={String(tasks.maxHistory)}
            onValueChange={(val) => {
              if (val) void updateTasks({ maxHistory: Number(val) });
            }}
          >
            <SelectTrigger className="w-32" size="sm">
              <SelectValue>{tasks.maxHistory}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {MAX_HISTORY_OPTIONS.map((count) => (
                <SelectItem key={count} value={String(count)}>
                  {count}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </SettingRow>
      </SettingSection>
    </div>
  );
}
