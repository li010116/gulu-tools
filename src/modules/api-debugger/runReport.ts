import type { ApiRunSnapshot } from '@/shared/ipc/apiDebugger';

export function summarizeRun(run: ApiRunSnapshot) {
  let passed = 0;
  let checks = 0;
  let checksPassed = 0;
  const durations: number[] = [];
  for (const step of run.steps) {
    if (step.passed) passed++;
    checks += step.checks.length;
    for (const check of step.checks) if (check.passed) checksPassed++;
    if (step.elapsedMs !== null) durations.push(step.elapsedMs);
  }
  const completed = run.steps.length;
  return {
    completed,
    passed,
    failed: completed - passed,
    remaining: Math.max(0, run.total - completed),
    checks,
    checksPassed,
    measured: durations.length,
    averageMs: durations.length
      ? durations.reduce((sum, value) => sum + value, 0) / durations.length
      : null,
    slowestMs: durations.length ? Math.max(...durations) : null,
  };
}

export function runReport(run: ApiRunSnapshot) {
  return {
    status: run.status,
    total: run.total,
    summary: summarizeRun(run),
    steps: run.steps.map(({ id, name, method, status, elapsedMs, passed, errorKey, checks }) => ({
      id,
      name,
      method,
      status,
      elapsedMs,
      passed,
      errorKey,
      checks: checks.map(({ index, kind, passed }) => ({ index, kind, passed })),
    })),
  };
}
