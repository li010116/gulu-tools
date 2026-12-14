import type { TaskItemSnapshotDto, TaskRunStatus } from '@/shared/ipc';

const ACTIVE_TASK_STATUSES = new Set<TaskRunStatus>([
  'queued',
  'running',
  'pausing',
  'paused',
  'cancelling',
]);

const TERMINAL_TASK_STATUSES = new Set<TaskRunStatus>([
  'completed',
  'failed',
  'cancelled',
  'interrupted',
]);

export function isActiveTaskStatus(status: TaskRunStatus): boolean {
  return ACTIVE_TASK_STATUSES.has(status);
}

export function isTerminalTaskStatus(status: TaskRunStatus): boolean {
  return TERMINAL_TASK_STATUSES.has(status);
}

/**
 * Returns an exact 0..100 integer percentage for determinate tasks, or `null` when
 * the task reports indeterminate progress so the UI never fabricates a percentage.
 */
export function getTaskProgressPercent(
  task: Pick<TaskItemSnapshotDto, 'current' | 'total' | 'indeterminate' | 'status'>,
): number | null {
  if (task.indeterminate || typeof task.total !== 'number' || task.total <= 0) {
    return null;
  }
  if (task.status === 'completed') {
    return 100;
  }
  return Math.min(100, Math.max(0, Math.round((task.current / task.total) * 100)));
}

export function sortTasksForDisplay(
  tasks: readonly TaskItemSnapshotDto[],
): readonly TaskItemSnapshotDto[] {
  return [...tasks].sort((a, b) => {
    const aActive = isActiveTaskStatus(a.status) ? 0 : 1;
    const bActive = isActiveTaskStatus(b.status) ? 0 : 1;
    if (aActive !== bActive) {
      return aActive - bActive;
    }
    return b.updatedAtMs - a.updatedAtMs;
  });
}
