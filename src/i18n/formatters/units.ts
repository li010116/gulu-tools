import { formatNumber } from './number';

export type FileSizeStandard = 'binary' | 'decimal';

const DECIMAL_FILE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;
const BINARY_FILE_UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB'] as const;

/**
 * Formats a byte count with explicit distinction between decimal (SI, base 1000: KB/MB/GB/TB)
 * and binary (IEC, base 1024: KiB/MiB/GiB/TiB) units.
 */
export function formatFileSize(
  bytes: number,
  locale: string,
  options?: {
    readonly standard?: FileSizeStandard;
    readonly maximumFractionDigits?: number;
  },
): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return '—';
  }

  const standard = options?.standard ?? 'binary';
  const base = standard === 'decimal' ? 1000 : 1024;
  const units = standard === 'decimal' ? DECIMAL_FILE_UNITS : BINARY_FILE_UNITS;

  if (bytes < base) {
    return `${formatNumber(Math.round(bytes), locale)} B`;
  }

  let value = bytes;
  let unitIndex = 0;
  while (value >= base && unitIndex < units.length - 1) {
    value /= base;
    unitIndex += 1;
  }

  const maxDigits = options?.maximumFractionDigits ?? (value >= 100 ? 0 : value >= 10 ? 1 : 2);
  const unitLabel = units[unitIndex] ?? 'B';
  return `${formatNumber(value, locale, { maximumFractionDigits: maxDigits })} ${unitLabel}`;
}

export type NetworkRateUnitMode = 'byte' | 'bit';

const BYTE_RATE_UNITS = ['B/s', 'KB/s', 'MB/s', 'GB/s'] as const;
const BIT_RATE_UNITS = ['bps', 'Kbps', 'Mbps', 'Gbps'] as const;

/**
 * Formats network throughput from raw `bytesPerSecond` without ever conflating bits and bytes:
 * - `byte`: B/s, KB/s, MB/s, GB/s (1000-based byte throughput)
 * - `bit`: bps, Kbps, Mbps, Gbps (`bytesPerSecond * 8`, 1000-based bit throughput)
 */
export function formatNetworkRate(
  bytesPerSecond: number,
  locale: string,
  options?: {
    readonly unit?: NetworkRateUnitMode;
    readonly maximumFractionDigits?: number;
  },
): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond < 0) {
    return '—';
  }

  const unitMode = options?.unit ?? 'byte';
  const units = unitMode === 'bit' ? BIT_RATE_UNITS : BYTE_RATE_UNITS;
  let value = unitMode === 'bit' ? bytesPerSecond * 8 : bytesPerSecond;

  if (value < 1000) {
    return `${formatNumber(Math.round(value), locale)} ${units[0]}`;
  }

  let unitIndex = 0;
  while (value >= 1000 && unitIndex < units.length - 1) {
    value /= 1000;
    unitIndex += 1;
  }

  const maxDigits = options?.maximumFractionDigits ?? (value >= 100 ? 0 : value >= 10 ? 1 : 2);
  const unitLabel = units[unitIndex] ?? units[0];
  return `${formatNumber(value, locale, { maximumFractionDigits: maxDigits })} ${unitLabel}`;
}
