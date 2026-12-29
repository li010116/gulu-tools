import type { Kind } from '@/shared/ipc/launcher';

export type DiagnosticOutcome = 'ok' | 'partial' | 'cancelled' | 'error' | 'invalid';

/**
 * Privacy-safe diagnostic timing sample.
 * Never stores query strings, paths, filenames, aliases, or clipboard content.
 */
export interface LauncherTimingSample {
  readonly queryId: number;
  readonly windowLabel: 'main' | 'launcher';
  readonly scope: Kind | 'all';
  readonly debounceMs: number;
  readonly firstBatchMs: number | null;
  readonly firstAppMs: number | null;
  readonly firstFileMs: number | null;
  readonly settledMs: number;
  readonly candidateCount: number;
  readonly zeroResult: boolean;
  readonly indexCount: number;
  readonly status: DiagnosticOutcome;
  readonly recordedAtMs: number;
}

const MAX_SAMPLES = 100;
const samples: LauncherTimingSample[] = [];

export interface ActiveTimingSession {
  readonly queryId: number;
  readonly windowLabel: 'main' | 'launcher';
  readonly scope: Kind | 'all';
  readonly startedAt: number;
  readonly debounceMs: number;
  firstBatchMs: number | null;
  firstAppMs: number | null;
  firstFileMs: number | null;
}

export function beginTimingSession(
  queryId: number,
  windowLabel: 'main' | 'launcher',
  scope: Kind | '',
  debounceMs: number,
): ActiveTimingSession {
  return {
    queryId,
    windowLabel,
    scope: scope || 'all',
    startedAt: performance.now(),
    debounceMs,
    firstBatchMs: null,
    firstAppMs: null,
    firstFileMs: null,
  };
}

export function noteTimingBatch(
  session: ActiveTimingSession,
  hasRealApp: boolean,
  hasRealFile: boolean,
): void {
  const elapsed = Math.max(0, Math.round((performance.now() - session.startedAt) * 10) / 10);
  if (session.firstBatchMs === null) session.firstBatchMs = elapsed;
  if (hasRealApp && session.firstAppMs === null) session.firstAppMs = elapsed;
  if (hasRealFile && session.firstFileMs === null) session.firstFileMs = elapsed;
}

export function commitTimingSession(
  session: ActiveTimingSession,
  enabled: boolean,
  summary: {
    candidateCount: number;
    zeroResult: boolean;
    indexCount: number;
    status: DiagnosticOutcome;
  },
): LauncherTimingSample | null {
  if (!enabled) return null;
  const settledMs = Math.max(0, Math.round((performance.now() - session.startedAt) * 10) / 10);
  const record: LauncherTimingSample = {
    queryId: session.queryId,
    windowLabel: session.windowLabel,
    scope: session.scope,
    debounceMs: session.debounceMs,
    firstBatchMs: session.firstBatchMs,
    firstAppMs: session.firstAppMs,
    firstFileMs: session.firstFileMs,
    settledMs,
    candidateCount: summary.candidateCount,
    zeroResult: summary.zeroResult,
    indexCount: summary.indexCount,
    status: summary.status,
    recordedAtMs: Date.now(),
  };
  samples.push(record);
  if (samples.length > MAX_SAMPLES) {
    samples.shift();
  }
  return record;
}

export function getLauncherTimingSamples(): readonly LauncherTimingSample[] {
  return [...samples];
}

export function clearLauncherTimingSamples(): void {
  samples.length = 0;
}

export function summarizeLatency(values: readonly number[]): {
  count: number;
  p50: number;
  p95: number;
} {
  if (!values.length) return { count: 0, p50: 0, p95: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const p50 = sorted[Math.floor(sorted.length * 0.5)] ?? 0;
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
  return { count: sorted.length, p50, p95 };
}
