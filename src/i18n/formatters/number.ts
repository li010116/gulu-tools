export interface NumberFormatOptions {
  readonly minimumFractionDigits?: number;
  readonly maximumFractionDigits?: number;
  readonly useGrouping?: boolean;
}

export function formatNumber(
  value: number,
  locale: string,
  options?: Intl.NumberFormatOptions,
): string {
  if (!Number.isFinite(value)) {
    return '—';
  }
  return new Intl.NumberFormat(locale, options).format(value);
}

/**
 * Formats a ratio (0..1, e.g. `0.425` -> `42.5%`) or direct percentage (`isRatio: false`).
 */
export function formatPercent(
  value: number,
  locale: string,
  options?: {
    readonly isRatio?: boolean;
    readonly minimumFractionDigits?: number;
    readonly maximumFractionDigits?: number;
  },
): string {
  if (!Number.isFinite(value)) {
    return '—';
  }
  const ratio = options?.isRatio === false ? value / 100 : value;
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: options?.minimumFractionDigits ?? 0,
    maximumFractionDigits: options?.maximumFractionDigits ?? 1,
  }).format(ratio);
}

export function formatCompactNumber(
  value: number,
  locale: string,
  maximumFractionDigits = 1,
): string {
  if (!Number.isFinite(value)) {
    return '—';
  }
  return new Intl.NumberFormat(locale, {
    notation: 'compact',
    compactDisplay: 'short',
    maximumFractionDigits,
  }).format(value);
}

export function formatCurrency(
  value: number,
  locale: string,
  currency: string,
  options?: NumberFormatOptions,
): string {
  if (!Number.isFinite(value)) {
    return '—';
  }
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: options?.minimumFractionDigits,
    maximumFractionDigits: options?.maximumFractionDigits,
  }).format(value);
}
