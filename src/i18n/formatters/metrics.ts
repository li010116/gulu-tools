import { formatDuration } from './dateTime';
import { formatNumber, formatPercent } from './number';

/** Formats CPU usage percentage where input is 0..100 (e.g. `34.8` -> `34.8%`). */
export function formatCpuUsage(percentValue: number, locale: string): string {
  return formatPercent(percentValue, locale, {
    isRatio: false,
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

/** Formats memory usage percentage where input is 0..100. */
export function formatMemoryUsage(percentValue: number, locale: string): string {
  return formatPercent(percentValue, locale, {
    isRatio: false,
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

/** Formats network latency in milliseconds (e.g. `14.6 ms`). */
export function formatLatencyMs(latencyMs: number, locale: string): string {
  if (!Number.isFinite(latencyMs) || latencyMs < 0) {
    return '—';
  }
  const digits = latencyMs < 10 ? 2 : latencyMs < 100 ? 1 : 0;
  return `${formatNumber(latencyMs, locale, { maximumFractionDigits: digits })} ms`;
}

/** Formats packet loss percentage where input is 0..100 (e.g. `0.25` -> `0.25%`). */
export function formatPacketLoss(percentValue: number, locale: string): string {
  return formatPercent(percentValue, locale, {
    isRatio: false,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

/** Formats HTTP/RPC request duration in milliseconds (switches to seconds above 1000 ms). */
export function formatRequestDuration(durationMs: number, locale: string): string {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return '—';
  }
  if (durationMs < 1000) {
    return `${formatNumber(durationMs, locale, { maximumFractionDigits: 1 })} ms`;
  }
  return `${formatNumber(durationMs / 1000, locale, { maximumFractionDigits: 2 })} s`;
}

/** Formats system or service uptime from seconds. */
export function formatUptime(uptimeSeconds: number, locale: string): string {
  if (!Number.isFinite(uptimeSeconds) || uptimeSeconds < 0) {
    return '—';
  }
  return formatDuration(uptimeSeconds * 1000, locale);
}
