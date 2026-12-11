export function formatDateTime(
  value: Date | number,
  locale: string,
  options: Intl.DateTimeFormatOptions = {
    dateStyle: 'medium',
    timeStyle: 'medium',
  },
): string {
  const date = typeof value === 'number' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return new Intl.DateTimeFormat(locale, options).format(date);
}

export function formatFullDate(value: Date | number, locale: string, timeZone?: string): string {
  return formatDateTime(value, locale, {
    dateStyle: 'full',
    ...(timeZone ? { timeZone } : {}),
  });
}

export function formatShortDate(value: Date | number, locale: string, timeZone?: string): string {
  return formatDateTime(value, locale, {
    dateStyle: 'short',
    ...(timeZone ? { timeZone } : {}),
  });
}

export function formatTime(
  value: Date | number,
  locale: string,
  options?: {
    readonly hour12?: boolean;
    readonly showSeconds?: boolean;
    readonly timeZone?: string;
  },
): string {
  return formatDateTime(value, locale, {
    hour: '2-digit',
    minute: '2-digit',
    ...(options?.showSeconds ? { second: '2-digit' } : {}),
    hour12: options?.hour12,
    ...(options?.timeZone ? { timeZone: options.timeZone } : {}),
  });
}

export function formatTimestamp(
  timestampMs: number,
  locale: string,
  options?: { readonly hour12?: boolean; readonly timeZone?: string },
): string {
  return formatDateTime(timestampMs, locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: options?.hour12 ?? false,
    ...(options?.timeZone ? { timeZone: options.timeZone } : {}),
  });
}

export function getCurrentTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

const RELATIVE_TIME_DIVISIONS: ReadonlyArray<{
  readonly amount: number;
  readonly unit: Intl.RelativeTimeFormatUnit;
}> = [
  { amount: 60, unit: 'second' },
  { amount: 60, unit: 'minute' },
  { amount: 24, unit: 'hour' },
  { amount: 7, unit: 'day' },
  { amount: 4.34524, unit: 'week' },
  { amount: 12, unit: 'month' },
  { amount: Number.POSITIVE_INFINITY, unit: 'year' },
];

export function formatRelativeTime(
  target: Date | number,
  locale: string,
  now: Date | number = Date.now(),
  numeric: Intl.RelativeTimeFormatNumeric = 'auto',
): string {
  const targetMs = typeof target === 'number' ? target : target.getTime();
  const nowMs = typeof now === 'number' ? now : now.getTime();
  if (!Number.isFinite(targetMs) || !Number.isFinite(nowMs)) {
    return '—';
  }

  let duration = (targetMs - nowMs) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric });

  for (const division of RELATIVE_TIME_DIVISIONS) {
    if (Math.abs(duration) < division.amount) {
      return rtf.format(Math.round(duration), division.unit);
    }
    duration /= division.amount;
  }

  return rtf.format(0, 'second');
}

/**
 * Formats an elapsed duration in milliseconds using Intl unit formatting where suitable,
 * keeping original numeric precision untouched.
 */
export function formatDuration(durationMs: number, locale: string): string {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return '—';
  }

  if (durationMs < 1000) {
    return new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: 'millisecond',
      unitDisplay: 'narrow',
      maximumFractionDigits: 1,
    }).format(durationMs);
  }

  const totalSeconds = Math.floor(durationMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const formatPart = (val: number, unit: 'day' | 'hour' | 'minute' | 'second'): string =>
    new Intl.NumberFormat(locale, {
      style: 'unit',
      unit,
      unitDisplay: 'narrow',
      maximumFractionDigits: 0,
    }).format(val);

  const parts: string[] = [];
  if (days > 0) parts.push(formatPart(days, 'day'));
  if (hours > 0) parts.push(formatPart(hours, 'hour'));
  if (minutes > 0) parts.push(formatPart(minutes, 'minute'));
  if (seconds > 0 || parts.length === 0) parts.push(formatPart(seconds, 'second'));

  return parts.slice(0, 3).join(' ');
}
