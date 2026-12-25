import { translateDynamicKey } from '@/i18n';
import { formatDateTime, formatFileSize } from '@/i18n/formatters';
import { formatAppError, normalizeAppError } from '@/shared/errors';
import { useLocaleStore } from '@/stores';

export function formatFrpErrorMessage(error: unknown): string {
  const formatted = formatAppError(normalizeAppError(error), translateDynamicKey);
  return formatted.hint ? `${formatted.message} (${formatted.hint})` : formatted.message;
}

export function formatFrpDateTime(tsMs: number): string {
  const locale = useLocaleStore.getState().formattingLocale || 'en-US';
  return formatDateTime(tsMs, locale);
}

export function formatFrpBytes(bytes: number): string {
  const locale = useLocaleStore.getState().formattingLocale || 'en-US';
  return formatFileSize(bytes, locale, { standard: 'binary' });
}

export function parseFrpPort(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const port = Number(trimmed);
  return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : null;
}
