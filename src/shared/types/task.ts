/**
 * Shared protocol definitions for cancellable long-running background tasks.
 * Task schedulers and executors are implemented only when required by concrete modules.
 */
export type TaskId = string;

export type TaskStatus = 'pending' | 'running' | 'completed' | 'cancelled' | 'failed' | 'timed_out';

export interface TaskProgress {
  readonly current: number;
  readonly total?: number;
  readonly messageKey?: string;
}

export interface TaskSnapshot {
  readonly id: TaskId;
  readonly kind: string;
  readonly status: TaskStatus;
  readonly startedAtMs: number;
  readonly updatedAtMs: number;
  readonly progress?: TaskProgress;
}
