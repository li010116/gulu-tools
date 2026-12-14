import { useSyncExternalStore } from 'react';

export interface ActiveBackgroundTaskDescriptor {
  readonly id: string;
  readonly moduleId: string;
  readonly label: string;
  readonly startedAtMs: number;
  readonly stop?: () => void | Promise<void>;
}

const activeTasks = new Map<string, ActiveBackgroundTaskDescriptor>();
const listeners = new Set<() => void>();
let cachedSnapshot: readonly ActiveBackgroundTaskDescriptor[] = [];

function notifyListeners(): void {
  cachedSnapshot = Array.from(activeTasks.values());
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Decouples background task lifecycle from React routes and individual secondary windows.
 * Switching modules or closing auxiliary windows does NOT stop tasks registered here.
 */
export function registerBackgroundTask(task: ActiveBackgroundTaskDescriptor): () => void {
  activeTasks.set(task.id, task);
  notifyListeners();
  return () => {
    unregisterBackgroundTask(task.id);
  };
}

export function unregisterBackgroundTask(taskId: string): void {
  if (activeTasks.delete(taskId)) {
    notifyListeners();
  }
}

export function getActiveBackgroundTasks(): readonly ActiveBackgroundTaskDescriptor[] {
  return cachedSnapshot;
}

export function useActiveBackgroundTasks(): readonly ActiveBackgroundTaskDescriptor[] {
  return useSyncExternalStore(
    (onStoreChange) => {
      listeners.add(onStoreChange);
      return () => listeners.delete(onStoreChange);
    },
    () => cachedSnapshot,
    () => cachedSnapshot,
  );
}
