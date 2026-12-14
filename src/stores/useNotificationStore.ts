import { create } from 'zustand';
import {
  invokeNotificationGetCapabilities,
  invokeNotificationSendNative,
  isTauriRuntime,
  type NotificationCapabilitiesDto,
} from '@/shared/ipc';
import {
  buildNotificationDedupeKey,
  isDndActive,
  isModuleNotificationEnabled,
  pruneNotificationRecords,
  sanitizeNotificationText,
  type NotificationChannel,
  type NotificationRecord,
  type NotifyRequest,
} from '@/shared/notifications';
import { useSettingsStore } from './useSettingsStore';

const NOTIFICATIONS_STORAGE_KEY = 'desktop-tools.notifications.history.v1';
const DEFAULT_DEDUPE_WINDOW_MS = 5000;
const RATE_LIMIT_WINDOW_MS = 4000;
const RATE_LIMIT_MAX_TOASTS = 6;
const MAX_NOTIFICATION_ITEMS = 200;

export type ToastBridge = (record: NotificationRecord) => void;

let registeredToastBridge: ToastBridge | null = null;

export function registerNotificationToastBridge(bridge: ToastBridge | null): void {
  registeredToastBridge = bridge;
}

function createNotificationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadStoredNotifications(retentionDays: number): readonly NotificationRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return pruneNotificationRecords(
      parsed as NotificationRecord[],
      retentionDays,
      MAX_NOTIFICATION_ITEMS,
    );
  } catch {
    return [];
  }
}

function saveStoredNotifications(items: readonly NotificationRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage write errors.
  }
}

interface NotificationStoreState {
  readonly items: readonly NotificationRecord[];
  readonly capabilities: NotificationCapabilitiesDto | null;
  readonly dedupeCache: Readonly<
    Record<string, { readonly id: string; readonly lastAtMs: number }>
  >;
  readonly recentToastTimestamps: readonly number[];
  readonly lastNativeResultReason?: string;

  refreshCapabilities: () => Promise<void>;
  notify: (request: NotifyRequest) => Promise<NotificationRecord | null>;
  markRead: (id: string) => void;
  markUnread: (id: string) => void;
  markAllRead: () => void;
  removeNotification: (id: string) => void;
  clearAll: () => void;
  pruneExpired: () => void;
}

const initialRetention = useSettingsStore.getState().notifications.retentionDays;

export const useNotificationStore = create<NotificationStoreState>((set, get) => ({
  items: loadStoredNotifications(initialRetention),
  capabilities: null,
  dedupeCache: {},
  recentToastTimestamps: [],
  lastNativeResultReason: undefined,

  refreshCapabilities: async () => {
    if (!isTauriRuntime()) {
      set({
        capabilities: {
          nativeSupported: false,
          permissionState: 'browser-preview',
          supportsActionButtons: false,
          supportsSound: false,
        },
      });
      return;
    }

    try {
      const capabilities = await invokeNotificationGetCapabilities();
      set({ capabilities });
    } catch {
      set({
        capabilities: {
          nativeSupported: false,
          permissionState: 'unavailable',
          supportsActionButtons: false,
          supportsSound: false,
        },
      });
    }
  },

  notify: async (request) => {
    const prefs = useSettingsStore.getState().notifications;
    const moduleId = request.moduleId ?? 'app';
    const level = request.level ?? 'info';

    if (!request.bypassModuleFilter && !isModuleNotificationEnabled(prefs, moduleId)) {
      return null;
    }

    const nowMs = Date.now();
    const cleanTitle = sanitizeNotificationText(request.title);
    const cleanMessage = sanitizeNotificationText(request.message);
    const dedupeKey = buildNotificationDedupeKey(moduleId, level, cleanTitle, request.groupKey);
    const dedupeWindow = request.dedupeWindowMs ?? DEFAULT_DEDUPE_WINDOW_MS;
    const prevDedupe = get().dedupeCache[dedupeKey];

    if (prevDedupe && nowMs - prevDedupe.lastAtMs <= dedupeWindow) {
      const existingIndex = get().items.findIndex((i) => i.id === prevDedupe.id);
      if (existingIndex >= 0) {
        const updatedItems = get().items.map((item) =>
          item.id === prevDedupe.id
            ? {
                ...item,
                message: cleanMessage,
                updatedAtMs: nowMs,
                read: false,
                count: item.count + 1,
              }
            : item,
        );
        saveStoredNotifications(updatedItems);
        set({
          items: updatedItems,
          dedupeCache: {
            ...get().dedupeCache,
            [dedupeKey]: { id: prevDedupe.id, lastAtMs: nowMs },
          },
        });
        return updatedItems[existingIndex] ?? null;
      }
    }

    const dndActive = !request.bypassDnd && isDndActive(prefs);
    const channels: NotificationChannel[] = [];
    const windowVisible =
      typeof document === 'undefined' ? true : document.visibilityState !== 'hidden';

    let nativeReason: string | undefined;

    // Rate limit rapid burst toast popups while preserving in-app history.
    const recentToasts = get().recentToastTimestamps.filter(
      (ts) => nowMs - ts <= RATE_LIMIT_WINDOW_MS,
    );
    const canPopupToast = recentToasts.length < RATE_LIMIT_MAX_TOASTS;

    if (!dndActive) {
      if (prefs.windowsNativeEnabled && request.preferNative && isTauriRuntime()) {
        try {
          const nativeRes = await invokeNotificationSendNative(cleanTitle, cleanMessage);
          if (nativeRes.delivered) {
            channels.push('native');
          } else {
            nativeReason = nativeRes.reason;
          }
        } catch (err) {
          nativeReason = err instanceof Error ? err.message : 'native-failed';
        }
      }

      const shouldFireToast =
        registeredToastBridge !== null &&
        canPopupToast &&
        (windowVisible ||
          request.toastOnly ||
          (!channels.includes('native') && request.preferNative));

      if (shouldFireToast) {
        channels.push('toast');
      }
    }

    if (prefs.inAppEnabled && !request.toastOnly) {
      channels.push('inApp');
    } else if (!dndActive && channels.length === 0 && registeredToastBridge && canPopupToast) {
      channels.push('toast');
    }

    const record: NotificationRecord = {
      id: createNotificationId(),
      title: cleanTitle,
      message: cleanMessage,
      level,
      moduleId,
      actionCommandId: request.actionCommandId,
      actionLabel: request.actionLabel,
      actionRoute: request.actionRoute,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
      read: false,
      groupKey: request.groupKey,
      count: 1,
      channelsDelivered: channels,
    };

    if (channels.includes('toast') && registeredToastBridge) {
      registeredToastBridge(record);
    }

    let nextItems = get().items;
    if (channels.includes('inApp')) {
      nextItems = pruneNotificationRecords(
        [record, ...get().items],
        prefs.retentionDays,
        MAX_NOTIFICATION_ITEMS,
        nowMs,
      );
      saveStoredNotifications(nextItems);
    }

    set({
      items: nextItems,
      dedupeCache: {
        ...get().dedupeCache,
        [dedupeKey]: { id: record.id, lastAtMs: nowMs },
      },
      recentToastTimestamps: channels.includes('toast') ? [...recentToasts, nowMs] : recentToasts,
      lastNativeResultReason: nativeReason,
    });

    return record;
  },

  markRead: (id) => {
    const next = get().items.map((item) => (item.id === id ? { ...item, read: true } : item));
    saveStoredNotifications(next);
    set({ items: next });
  },

  markUnread: (id) => {
    const next = get().items.map((item) => (item.id === id ? { ...item, read: false } : item));
    saveStoredNotifications(next);
    set({ items: next });
  },

  markAllRead: () => {
    const next = get().items.map((item) => ({ ...item, read: true }));
    saveStoredNotifications(next);
    set({ items: next });
  },

  removeNotification: (id) => {
    const next = get().items.filter((item) => item.id !== id);
    saveStoredNotifications(next);
    set({ items: next });
  },

  clearAll: () => {
    saveStoredNotifications([]);
    set({ items: [], dedupeCache: {} });
  },

  pruneExpired: () => {
    const retentionDays = useSettingsStore.getState().notifications.retentionDays;
    const next = pruneNotificationRecords(get().items, retentionDays, MAX_NOTIFICATION_ITEMS);
    if (next.length !== get().items.length) {
      saveStoredNotifications(next);
      set({ items: next });
    }
  },
}));
