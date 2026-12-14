import type { DndMode, NotificationPreferencesDto } from '@/shared/ipc';

export type NotificationLevel = 'info' | 'success' | 'warning' | 'error';

export type NotificationChannel = 'toast' | 'inApp' | 'native';

export interface NotificationRecord {
  readonly id: string;
  readonly title: string;
  readonly message: string;
  readonly level: NotificationLevel;
  readonly moduleId: string;
  readonly actionCommandId?: string;
  readonly actionLabel?: string;
  readonly actionRoute?: string;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly read: boolean;
  readonly groupKey?: string;
  readonly count: number;
  readonly channelsDelivered: readonly NotificationChannel[];
}

export interface NotifyRequest {
  readonly title: string;
  readonly message: string;
  readonly level?: NotificationLevel;
  readonly moduleId?: string;
  readonly groupKey?: string;
  readonly dedupeWindowMs?: number;
  readonly actionCommandId?: string;
  readonly actionLabel?: string;
  readonly actionRoute?: string;
  readonly preferNative?: boolean;
  readonly bypassDnd?: boolean;
  readonly bypassModuleFilter?: boolean;
  readonly toastOnly?: boolean;
}

const SENSITIVE_TEXT_PATTERNS: readonly RegExp[] = [
  /(authorization\s*:\s*bearer\s+)[a-zA-Z0-9._\-+/=]+/gi,
  /(bearer\s+)[a-zA-Z0-9._\-+/=]{8,}/gi,
  /((?:password|passwd|secret|token|api[_-]?key|credential)\s*[=:]\s*)([^\s,;]+)/gi,
];

export function sanitizeNotificationText(raw: string): string {
  let out = raw;
  for (const pattern of SENSITIVE_TEXT_PATTERNS) {
    out = out.replace(pattern, '$1[REDACTED]');
  }
  return out;
}

export function isDndActive(
  prefs: Pick<NotificationPreferencesDto, 'dndMode' | 'dndStartHour' | 'dndEndHour'>,
  now: Date = new Date(),
): boolean {
  const mode: DndMode = prefs.dndMode;
  if (mode === 'on') return true;
  if (mode === 'off') return false;

  const hour = now.getHours();
  const start = Math.min(23, Math.max(0, Math.round(prefs.dndStartHour)));
  const end = Math.min(23, Math.max(0, Math.round(prefs.dndEndHour)));

  if (start === end) {
    return true;
  }
  if (start < end) {
    return hour >= start && hour < end;
  }
  return hour >= start || hour < end;
}

export function buildNotificationDedupeKey(
  moduleId: string,
  level: NotificationLevel,
  title: string,
  groupKey?: string,
): string {
  return groupKey ? `${moduleId}:${groupKey}` : `${moduleId}:${level}:${title.trim()}`;
}

export function isModuleNotificationEnabled(
  prefs: Pick<NotificationPreferencesDto, 'moduleOverrides'>,
  moduleId: string,
): boolean {
  if (Object.prototype.hasOwnProperty.call(prefs.moduleOverrides, moduleId)) {
    return prefs.moduleOverrides[moduleId] !== false;
  }
  return true;
}

export function pruneNotificationRecords(
  items: readonly NotificationRecord[],
  retentionDays: number,
  maxItems = 200,
  nowMs: number = Date.now(),
): readonly NotificationRecord[] {
  const clampedDays = Math.min(90, Math.max(1, Math.round(retentionDays)));
  const cutoffMs = nowMs - clampedDays * 24 * 60 * 60 * 1000;
  return items.filter((item) => item.updatedAtMs >= cutoffMs).slice(0, maxItems);
}
