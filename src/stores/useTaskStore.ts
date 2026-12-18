import { create } from 'zustand';
import { i18n, translateDynamicKey } from '@/i18n';
import { AppError, normalizeAppError } from '@/shared/errors';
import {
  invokeTaskCancel,
  invokeTaskClearCompleted,
  invokeTaskCreateDevSample,
  invokeTaskList,
  invokeTaskPause,
  invokeTaskResume,
  invokeTaskRetry,
  isTauriRuntime,
  type ServiceStatusSnapshotDto,
  type TaskItemSnapshotDto,
} from '@/shared/ipc';
import { isActiveTaskStatus, isTerminalTaskStatus, sortTasksForDisplay } from '@/shared/tasks';
import { useNotificationStore } from './useNotificationStore';
import { useSettingsStore } from './useSettingsStore';

interface TaskStoreState {
  readonly tasks: readonly TaskItemSnapshotDto[];
  readonly services: readonly ServiceStatusSnapshotDto[];
  readonly initialized: boolean;
  readonly busy: boolean;
  readonly lastError: AppError | null;

  initializeTasks: () => Promise<void>;
  upsertTaskSnapshot: (snapshot: TaskItemSnapshotDto) => void;
  upsertServiceSnapshot: (service: ServiceStatusSnapshotDto) => void;
  createDevSampleTask: (failMode: boolean, indeterminate: boolean) => Promise<void>;
  cancelTask: (taskId: string) => Promise<void>;
  pauseTask: (taskId: string) => Promise<void>;
  resumeTask: (taskId: string) => Promise<void>;
  retryTask: (taskId: string) => Promise<void>;
  clearCompleted: () => Promise<void>;
  clearError: () => void;
}

const browserTimers = new Map<string, ReturnType<typeof setInterval>>();

function emitTaskTerminalNotification(
  previous: TaskItemSnapshotDto | undefined,
  next: TaskItemSnapshotDto,
): void {
  if (!isTerminalTaskStatus(next.status)) return;
  if (previous && previous.status === next.status) return;
  if (previous && !isActiveTaskStatus(previous.status)) return;

  const taskPrefs = useSettingsStore.getState().tasks;
  const notifPrefs = useSettingsStore.getState().notifications;
  if (!notifPrefs.taskCompletionNotify) return;

  if (next.status === 'completed' && !taskPrefs.notifyOnComplete) return;
  if (next.status === 'failed' && !taskPrefs.notifyOnFailure) return;
  if (next.status === 'cancelled' || next.status === 'interrupted') return;

  const isFailed = next.status === 'failed';
  const title = isFailed
    ? i18n.t('desktopIntegration:tasks.notifications.failedTitle', { title: next.title })
    : i18n.t('desktopIntegration:tasks.notifications.completedTitle', { title: next.title });
  const rawError = next.errorMessage?.trim();
  const resolvedError = rawError
    ? i18n.exists(rawError)
      ? translateDynamicKey(rawError)
      : rawError
    : '';
  const message = isFailed
    ? resolvedError || i18n.t('desktopIntegration:tasks.notifications.failedBody')
    : i18n.t('desktopIntegration:tasks.notifications.completedBody');

  void useNotificationStore.getState().notify({
    title,
    message,
    level: isFailed ? 'error' : 'success',
    moduleId: next.moduleId,
    groupKey: `task-${next.id}`,
    preferNative: isFailed,
    actionCommandId: 'tasks.openCenter',
    actionLabel: i18n.t('desktopIntegration:tasks.actions.openCenter'),
  });
}

export const useTaskStore = create<TaskStoreState>((set, get) => ({
  tasks: [],
  services: [],
  initialized: false,
  busy: false,
  lastError: null,

  initializeTasks: async () => {
    if (!isTauriRuntime()) {
      set({ initialized: true, lastError: null });
      return;
    }

    try {
      const snapshot = await invokeTaskList();
      set({
        tasks: sortTasksForDisplay(snapshot.tasks),
        services: snapshot.services,
        initialized: true,
        lastError: null,
      });
    } catch (error) {
      set({
        initialized: true,
        lastError: normalizeAppError(error),
      });
    }
  },

  upsertTaskSnapshot: (snapshot) => {
    const prevList = get().tasks;
    const previous = prevList.find((t) => t.id === snapshot.id);
    emitTaskTerminalNotification(previous, snapshot);

    const maxHistory = useSettingsStore.getState().tasks.maxHistory;
    const filtered = prevList.filter((t) => t.id !== snapshot.id);
    const next = sortTasksForDisplay([snapshot, ...filtered]).slice(0, maxHistory);
    set({ tasks: next });
  },

  upsertServiceSnapshot: (service) => {
    const filtered = get().services.filter((s) => s.id !== service.id);
    set({ services: [...filtered, service] });
  },

  createDevSampleTask: async (failMode, indeterminate) => {
    if (!isTauriRuntime()) {
      const id = `dev-task-${Date.now()}`;
      const now = Date.now();
      const total = indeterminate ? undefined : 100;
      const sample: TaskItemSnapshotDto = {
        id,
        moduleId: 'devtools',
        title: failMode
          ? i18n.t('desktopIntegration:tasks.devSample.failTitle')
          : indeterminate
            ? i18n.t('desktopIntegration:tasks.devSample.indeterminateTitle')
            : i18n.t('desktopIntegration:tasks.devSample.standardTitle'),
        description: i18n.t('desktopIntegration:tasks.devSample.browserDescription'),
        kind: failMode
          ? 'dev-sample-fail'
          : indeterminate
            ? 'dev-sample-indeterminate'
            : 'dev-sample',
        status: 'running',
        current: 0,
        total,
        indeterminate,
        canCancel: true,
        canPause: !indeterminate,
        canRetry: false,
        isDevSample: true,
        createdAtMs: now,
        startedAtMs: now,
        updatedAtMs: now,
      };
      get().upsertTaskSnapshot(sample);

      const timer = setInterval(() => {
        const cur = get().tasks.find((t) => t.id === id);
        if (!cur) {
          clearInterval(timer);
          browserTimers.delete(id);
          return;
        }
        if (cur.status === 'paused') return;
        if (cur.status !== 'running') {
          clearInterval(timer);
          browserTimers.delete(id);
          return;
        }
        const nextStep = cur.current + 20;
        if (failMode && nextStep >= 60) {
          clearInterval(timer);
          browserTimers.delete(id);
          get().upsertTaskSnapshot({
            ...cur,
            current: 60,
            status: 'failed',
            errorMessage: 'Simulated dev sample failure',
            canCancel: false,
            canPause: false,
            canRetry: true,
            updatedAtMs: Date.now(),
            completedAtMs: Date.now(),
          });
          return;
        }
        if (nextStep >= 100) {
          clearInterval(timer);
          browserTimers.delete(id);
          get().upsertTaskSnapshot({
            ...cur,
            current: indeterminate ? 0 : 100,
            status: 'completed',
            canCancel: false,
            canPause: false,
            canRetry: false,
            updatedAtMs: Date.now(),
            completedAtMs: Date.now(),
          });
          return;
        }
        get().upsertTaskSnapshot({
          ...cur,
          current: nextStep,
          updatedAtMs: Date.now(),
        });
      }, 400);
      browserTimers.set(id, timer);
      return;
    }

    set({ busy: true, lastError: null });
    try {
      const created = await invokeTaskCreateDevSample(failMode, indeterminate);
      get().upsertTaskSnapshot(created);
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    } finally {
      set({ busy: false });
    }
  },

  cancelTask: async (taskId) => {
    if (!isTauriRuntime()) {
      const cur = get().tasks.find((t) => t.id === taskId);
      if (cur && isActiveTaskStatus(cur.status)) {
        const timer = browserTimers.get(taskId);
        if (timer) {
          clearInterval(timer);
          browserTimers.delete(taskId);
        }
        get().upsertTaskSnapshot({
          ...cur,
          status: 'cancelled',
          canCancel: false,
          canPause: false,
          canRetry: true,
          updatedAtMs: Date.now(),
          completedAtMs: Date.now(),
        });
      }
      return;
    }

    try {
      const updated = await invokeTaskCancel(taskId);
      get().upsertTaskSnapshot(updated);
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  pauseTask: async (taskId) => {
    if (!isTauriRuntime()) {
      const cur = get().tasks.find((t) => t.id === taskId);
      if (cur && cur.status === 'running' && cur.canPause) {
        get().upsertTaskSnapshot({
          ...cur,
          status: 'paused',
          canPause: false,
          updatedAtMs: Date.now(),
        });
      }
      return;
    }

    try {
      const updated = await invokeTaskPause(taskId);
      get().upsertTaskSnapshot(updated);
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  resumeTask: async (taskId) => {
    if (!isTauriRuntime()) {
      const cur = get().tasks.find((t) => t.id === taskId);
      if (cur && cur.status === 'paused') {
        get().upsertTaskSnapshot({
          ...cur,
          status: 'running',
          canPause: !cur.indeterminate,
          updatedAtMs: Date.now(),
        });
      }
      return;
    }

    try {
      const updated = await invokeTaskResume(taskId);
      get().upsertTaskSnapshot(updated);
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  retryTask: async (taskId) => {
    if (!isTauriRuntime()) {
      const cur = get().tasks.find((t) => t.id === taskId);
      if (cur) {
        await get().createDevSampleTask(cur.kind === 'dev-sample-fail', cur.indeterminate);
      }
      return;
    }

    try {
      const created = await invokeTaskRetry(taskId);
      get().upsertTaskSnapshot(created);
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  clearCompleted: async () => {
    if (!isTauriRuntime()) {
      set({
        tasks: get().tasks.filter((t) => isActiveTaskStatus(t.status)),
      });
      return;
    }

    try {
      await invokeTaskClearCompleted();
      await get().initializeTasks();
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  clearError: () => set({ lastError: null }),
}));
