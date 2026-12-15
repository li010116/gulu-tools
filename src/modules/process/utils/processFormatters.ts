import { formatDateTime, formatDuration, formatFileSize, formatNumber } from '@/i18n/formatters';
import type { FieldAvailability, ProcessSummaryDto } from '@/shared/ipc';
import type { CpuDisplayMode, MemoryUnitMode } from '../types/processTypes';

const FILETIME_EPOCH_DIFF_100NS = BigInt('116444736000000000');

export function formatCpuPercent(
  proc: ProcessSummaryDto,
  mode: CpuDisplayMode,
  locale: string,
): string | null {
  const val = mode === 'singleCore' ? proc.cpuSingleCorePercent : proc.cpuTotalPercent;
  if (val === null || val === undefined || proc.cpuStatus !== 'available') {
    return null;
  }
  return `${formatNumber(val, locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`;
}

export function formatMemoryBytes(
  bytes: number | null | undefined,
  unit: MemoryUnitMode,
  locale: string,
): string {
  if (bytes === null || bytes === undefined) return '—';
  return formatFileSize(bytes, locale, {
    standard: unit === 'decimal' ? 'decimal' : 'binary',
  });
}

export function formatProcessUptime(uptimeMs: number | null | undefined, locale: string): string {
  if (uptimeMs === null || uptimeMs === undefined) return '—';
  return formatDuration(uptimeMs, locale);
}

export function formatFiletime100ns(
  ft100ns: string | number | null | undefined,
  locale: string,
): string {
  if (ft100ns === null || ft100ns === undefined || ft100ns === '') return '—';
  try {
    const big = typeof ft100ns === 'string' ? BigInt(ft100ns) : BigInt(Math.trunc(ft100ns));
    if (big <= FILETIME_EPOCH_DIFF_100NS) return '—';
    const ms = Number((big - FILETIME_EPOCH_DIFF_100NS) / BigInt(10_000));
    return formatDateTime(ms, locale);
  } catch {
    return '—';
  }
}

export function hasPotentialSecretInCmdline(cmdline: string | null | undefined): boolean {
  if (!cmdline) return false;
  return /(--?(?:token|password|passwd|secret|api[-_]?key|auth|bearer)\b|:\/\/[^:\s]+:[^@\s]+@)/i.test(
    cmdline,
  );
}

export function availabilityToTranslationKey(status: FieldAvailability): string {
  return `process:availability.${status}`;
}
