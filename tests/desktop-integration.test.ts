import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CommandRegistry } from '@/shared/commands';
import {
  buildNotificationDedupeKey,
  isDndActive,
  pruneNotificationRecords,
  sanitizeNotificationText,
} from '@/shared/notifications';
import {
  detectInternalShortcutConflicts,
  formatAcceleratorDisplay,
  isWindowsReservedShortcut,
  normalizeAccelerator,
  validateShortcutBinding,
} from '@/shared/shortcuts';
import { getTaskProgressPercent, isActiveTaskStatus, sortTasksForDisplay } from '@/shared/tasks';
import {
  DEFAULT_GENERAL_PREFS,
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_TASK_PREFS,
  useNotificationStore,
  useSettingsStore,
  useShortcutStore,
  useTaskStore,
} from '@/stores';

describe('Command Registry', () => {
  it('registers, filters availability, records recents, and blocks unimplemented commands', async () => {
    const registry = new CommandRegistry();
    let count = 0;

    registry.register({
      id: 'test.run',
      titleKey: 'desktopIntegration:commands.items.openSettings.title',
      category: 'app',
      implemented: true,
      execute: () => {
        count += 1;
      },
    });
    registry.register({
      id: 'test.future',
      titleKey: 'desktopIntegration:commands.items.launcherOverlay.title',
      category: 'module',
      implemented: false,
      reservedForTask: 'TASK-020',
      execute: () => {
        count += 100;
      },
    });

    const ctx = { route: '/', isDesktopRuntime: false, developerModeEnabled: false };
    const palette = registry.listForPalette(ctx);
    expect(palette).toHaveLength(2);
    expect(palette.find((p) => p.command.id === 'test.future')?.availability.enabled).toBe(false);

    const ok = await registry.execute('test.run', ctx);
    expect(ok.executed).toBe(true);
    expect(count).toBe(1);
    expect(registry.getRecentIds()[0]).toBe('test.run');

    const blocked = await registry.execute('test.future', ctx);
    expect(blocked.executed).toBe(false);
    expect(count).toBe(1);
  });
});

describe('Shortcut Utilities & Conflict Detection', () => {
  it('normalizes modifiers cleanly and rejects Windows reserved shortcuts', () => {
    expect(normalizeAccelerator('shift + ctrl + p')).toBe('Ctrl+Shift+P');
    expect(normalizeAccelerator('control+alt+m')).toBe('Ctrl+Alt+M');
    expect(normalizeAccelerator('ctrl+,')).toBe('Ctrl+Comma');
    expect(formatAcceleratorDisplay('Ctrl+Comma')).toBe('Ctrl + ,');
    expect(isWindowsReservedShortcut('Alt+F4')).toBe(true);
    expect(isWindowsReservedShortcut('Ctrl+Alt+Delete')).toBe(true);
    expect(validateShortcutBinding('Ctrl+Alt+Delete', 'global').valid).toBe(false);
    expect(validateShortcutBinding('K', 'global').valid).toBe(false);
    expect(validateShortcutBinding('F8', 'global').valid).toBe(true);
  });

  it('detects internal conflicts across global, application, and matching context scopes', () => {
    const candidates = [
      { id: 'global.show', scope: 'global' as const, accelerator: 'Ctrl+Alt+M', enabled: true },
      {
        id: 'app.palette',
        scope: 'application' as const,
        contextScope: 'app' as const,
        accelerator: 'Ctrl+Shift+P',
        enabled: true,
      },
      {
        id: 'ctx.tableSearch',
        scope: 'context' as const,
        contextScope: 'table' as const,
        accelerator: 'Ctrl+F',
        enabled: true,
      },
      {
        id: 'ctx.editorSearch',
        scope: 'context' as const,
        contextScope: 'editor' as const,
        accelerator: 'Ctrl+H',
        enabled: true,
      },
    ];

    expect(detectInternalShortcutConflicts(candidates, 'app.custom', 'Ctrl+Shift+P')).toEqual([
      'app.palette',
    ]);
    expect(detectInternalShortcutConflicts(candidates, 'ctx.editorSearch', 'Ctrl+F')).toEqual([]);
    expect(detectInternalShortcutConflicts(candidates, 'app.custom', 'Ctrl+Alt+M')).toEqual([
      'global.show',
    ]);
  });
});

describe('Shortcut Store Conflict & Reset Flow', () => {
  beforeEach(async () => {
    await useSettingsStore.getState().resetCategory('all');
  });

  it('detects conflicts, replaces conflicting bindings, and resets cleanly', async () => {
    const store = useShortcutStore.getState();
    const conflictOutcome = await store.updateShortcutBinding('app.toggleTheme', {
      accelerator: 'Ctrl+Shift+P',
      enabled: true,
    });
    expect(conflictOutcome.ok).toBe(false);
    expect(conflictOutcome.conflicts).toContain('app.openCommandPalette');

    const replaced = await store.replaceConflictAndUpdate(
      'app.toggleTheme',
      'app.openCommandPalette',
      'Ctrl+Shift+P',
    );
    expect(replaced.ok).toBe(true);
    expect(useShortcutStore.getState().getEffectiveBinding('app.toggleTheme')?.accelerator).toBe(
      'Ctrl+Shift+P',
    );
    expect(useShortcutStore.getState().getEffectiveBinding('app.openCommandPalette')?.enabled).toBe(
      false,
    );

    await store.resetAllShortcuts();
    expect(useShortcutStore.getState().getEffectiveBinding('app.toggleTheme')?.accelerator).toBe(
      'Ctrl+Shift+T',
    );
  });
});

describe('Notifications, DND, Sanitization & Deduplication', () => {
  beforeEach(async () => {
    await useSettingsStore.getState().resetCategory('all');
    useNotificationStore.getState().clearAll();
  });

  afterEach(() => {
    useNotificationStore.getState().clearAll();
  });

  it('redacts credentials, evaluates overnight scheduled DND, and prunes expired records', () => {
    const sanitized = sanitizeNotificationText(
      'Authorization: Bearer abcdef123456 password=secret',
    );
    expect(sanitized).not.toContain('abcdef123456');
    expect(sanitized).not.toContain('password=secret');

    expect(
      isDndActive(
        { dndMode: 'scheduled', dndStartHour: 22, dndEndHour: 8 },
        new Date(2026, 0, 1, 23, 0),
      ),
    ).toBe(true);
    expect(
      isDndActive(
        { dndMode: 'scheduled', dndStartHour: 22, dndEndHour: 8 },
        new Date(2026, 0, 1, 14, 0),
      ),
    ).toBe(false);

    expect(buildNotificationDedupeKey('api', 'error', 'Timeout', 'net-timeout')).toBe(
      'api:net-timeout',
    );

    const now = Date.now();
    const pruned = pruneNotificationRecords(
      [
        {
          id: 'recent',
          title: 'Recent',
          message: 'ok',
          level: 'info',
          moduleId: 'app',
          createdAtMs: now,
          updatedAtMs: now,
          read: false,
          count: 1,
          channelsDelivered: ['inApp'],
        },
        {
          id: 'old',
          title: 'Old',
          message: 'stale',
          level: 'info',
          moduleId: 'app',
          createdAtMs: now - 10 * 86400_000,
          updatedAtMs: now - 10 * 86400_000,
          read: true,
          count: 1,
          channelsDelivered: ['inApp'],
        },
      ],
      7,
      200,
      now,
    );
    expect(pruned.map((i) => i.id)).toEqual(['recent']);
  });

  it('deduplicates repeated group alerts inside window and tracks unread counts', async () => {
    const store = useNotificationStore.getState();
    await store.notify({
      title: 'Port Watch',
      message: 'Token=xyz123',
      level: 'warning',
      moduleId: 'devtools',
      groupKey: 'port-watch',
    });
    await store.notify({
      title: 'Port Watch',
      message: 'Updated payload',
      level: 'warning',
      moduleId: 'devtools',
      groupKey: 'port-watch',
    });

    const items = useNotificationStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]?.count).toBe(2);
    expect(items[0]?.read).toBe(false);

    store.markAllRead();
    expect(useNotificationStore.getState().items[0]?.read).toBe(true);
  });
});

describe('Background Task State Machine & Terminal Notifications', () => {
  beforeEach(async () => {
    await useSettingsStore.getState().resetCategory('all');
    useNotificationStore.getState().clearAll();
  });

  it('never fabricates percentages for indeterminate tasks and emits one terminal alert', async () => {
    expect(
      getTaskProgressPercent({ current: 40, total: 100, indeterminate: false, status: 'running' }),
    ).toBe(40);
    expect(
      getTaskProgressPercent({
        current: 0,
        total: undefined,
        indeterminate: true,
        status: 'running',
      }),
    ).toBeNull();
    expect(isActiveTaskStatus('paused')).toBe(true);
    expect(isActiveTaskStatus('completed')).toBe(false);

    const sorted = sortTasksForDisplay([
      {
        id: 'done-1',
        moduleId: 'devtools',
        title: 'Done',
        description: '',
        kind: 'sample',
        status: 'completed',
        current: 100,
        total: 100,
        indeterminate: false,
        canCancel: false,
        canPause: false,
        canRetry: false,
        isDevSample: true,
        createdAtMs: 1,
        updatedAtMs: 20,
      },
      {
        id: 'run-1',
        moduleId: 'devtools',
        title: 'Run',
        description: '',
        kind: 'sample',
        status: 'running',
        current: 10,
        total: 100,
        indeterminate: false,
        canCancel: true,
        canPause: true,
        canRetry: false,
        isDevSample: true,
        createdAtMs: 1,
        updatedAtMs: 10,
      },
    ]);
    expect(sorted[0]?.id).toBe('run-1');

    const taskStore = useTaskStore.getState();
    taskStore.upsertTaskSnapshot(sorted[0]!);
    taskStore.upsertTaskSnapshot({
      ...sorted[0]!,
      current: 100,
      status: 'completed',
      canCancel: false,
      canPause: false,
      updatedAtMs: 30,
      completedAtMs: 30,
    });
    await Promise.resolve();
    expect(useNotificationStore.getState().items.some((n) => n.groupKey === 'task-run-1')).toBe(
      true,
    );
  });

  it('exposes consistent default general, notification, and task preferences', () => {
    expect(DEFAULT_GENERAL_PREFS.closeBehavior).toBe('ask');
    expect(DEFAULT_GENERAL_PREFS.trayEnabled).toBe(true);
    expect(DEFAULT_NOTIFICATION_PREFS.retentionDays).toBe(7);
    expect(DEFAULT_TASK_PREFS.maxHistory).toBe(100);
  });
});
