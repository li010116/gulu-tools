import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, type PropsWithChildren, type ReactElement } from 'react';
import { I18nextProvider } from 'react-i18next';
import {
  LOCALE_MIRROR_STORAGE_KEY,
  detectRawSystemLocaleTag,
  i18n,
  parseLanguageMode,
  resolveEffectiveLocale,
  resolveFormattingLocale,
} from '@/i18n';
import { isTauriRuntime, type LocaleStateDto } from '@/shared/ipc';
import { LOCALE_BROADCAST_CHANNEL, useLocaleStore, type LocaleBroadcastMessage } from '@/stores';

/**
 * Global I18nProvider managing startup locale restoration, OS locale re-checks on focus/visibility
 * and WebView `languagechange`, plus ordered cross-window language synchronization with full cleanup.
 */
export function I18nProvider({ children }: PropsWithChildren): ReactElement {
  useEffect(() => {
    void useLocaleStore.getState().initializeLocale();

    const cleanups: Array<() => void> = [];

    const reconcileSystemLocale = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void useLocaleStore.getState().refreshSystemLocale();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('languagechange', reconcileSystemLocale);
      window.addEventListener('focus', reconcileSystemLocale);
      cleanups.push(() => {
        window.removeEventListener('languagechange', reconcileSystemLocale);
        window.removeEventListener('focus', reconcileSystemLocale);
      });
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', reconcileSystemLocale);
      cleanups.push(() => document.removeEventListener('visibilitychange', reconcileSystemLocale));
    }

    let disposed = false;
    let unlistenTauri: UnlistenFn | undefined;

    if (isTauriRuntime()) {
      const currentLabel = getCurrentWindow().label;
      void listen<LocaleStateDto>('app:language-changed', (event) => {
        if (disposed) {
          return;
        }
        void useLocaleStore.getState().applyRemoteLocaleState(event.payload, currentLabel);
      })
        .then((fn) => {
          if (disposed) {
            fn();
          } else {
            unlistenTauri = fn;
          }
        })
        .catch(() => {
          // Ignore listener registration errors if window is closing.
        });
    } else if (typeof window !== 'undefined') {
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const channel = new BroadcastChannel(LOCALE_BROADCAST_CHANNEL);
          const onMessage = (event: MessageEvent<LocaleBroadcastMessage>) => {
            const msg = event.data;
            if (!msg || msg.senderId === useLocaleStore.getState().senderId) {
              return;
            }
            void useLocaleStore.getState().applyRemoteLocaleState(msg.state);
          };
          channel.addEventListener('message', onMessage);
          cleanups.push(() => {
            channel.removeEventListener('message', onMessage);
            channel.close();
          });
        } catch {
          // Ignore unavailable BroadcastChannel.
        }
      }

      const onStorage = (event: StorageEvent) => {
        if (event.key !== LOCALE_MIRROR_STORAGE_KEY) {
          return;
        }
        const nextMode = parseLanguageMode(event.newValue);
        const current = useLocaleStore.getState();
        if (nextMode === current.mode) {
          return;
        }
        const systemLocale = detectRawSystemLocaleTag();
        const resolvedLocale = resolveEffectiveLocale(nextMode, systemLocale);
        void current.applyRemoteLocaleState({
          mode: nextMode,
          systemLocale,
          resolvedLocale,
          formattingLocale: resolveFormattingLocale(resolvedLocale),
          revision: current.revision + 1,
        });
      };

      window.addEventListener('storage', onStorage);
      cleanups.push(() => window.removeEventListener('storage', onStorage));
    }

    return () => {
      disposed = true;
      if (unlistenTauri) {
        unlistenTauri();
      }
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }, []);

  return <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;
}
