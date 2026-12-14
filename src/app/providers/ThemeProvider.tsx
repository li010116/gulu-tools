import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, type PropsWithChildren, type ReactElement } from 'react';
import {
  THEME_MIRROR_STORAGE_KEY,
  parseThemeMode,
  resolveSystemTheme,
} from '@/design-system/themes';
import { isTauriRuntime, type ThemeStateDto } from '@/shared/ipc';
import { THEME_BROADCAST_CHANNEL, useThemeStore, type ThemeBroadcastMessage } from '@/stores';

function addMediaListener(query: MediaQueryList, listener: () => void): () => void {
  if (typeof query.addEventListener === 'function') {
    query.addEventListener('change', listener);
    return () => query.removeEventListener('change', listener);
  }
  query.addListener(listener);
  return () => query.removeListener(listener);
}

/**
 * Global ThemeProvider managing startup restoration, OS theme & accessibility media listeners,
 * sleep/resume reconciliation, and bidirectional cross-window theme synchronization.
 */
export function ThemeProvider({ children }: PropsWithChildren): ReactElement {
  useEffect(() => {
    const store = useThemeStore.getState();
    void store.initializeTheme();

    const cleanups: Array<() => void> = [];

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const colorSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const onColorSchemeChange = () => {
        if (isTauriRuntime()) {
          void useThemeStore.getState().reconcileSystemTheme();
        } else {
          void useThemeStore.getState().handleSystemThemeChange(resolveSystemTheme());
        }
      };
      cleanups.push(addMediaListener(colorSchemeQuery, onColorSchemeChange));

      const contrastQuery = window.matchMedia('(prefers-contrast: more)');
      const forcedColorsQuery = window.matchMedia('(forced-colors: active)');
      const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onA11yChange = () => {
        useThemeStore.getState().handleAccessibilityMediaChange();
      };

      cleanups.push(addMediaListener(contrastQuery, onA11yChange));
      cleanups.push(addMediaListener(forcedColorsQuery, onA11yChange));
      cleanups.push(addMediaListener(reducedMotionQuery, onA11yChange));
    }

    // Reconcile OS theme and accessibility flags after system sleep/resume or window reactivation
    const reconcileSystemState = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      const currentStore = useThemeStore.getState();
      if (isTauriRuntime()) {
        void currentStore.reconcileSystemTheme();
      } else {
        void currentStore.handleSystemThemeChange(resolveSystemTheme());
      }
      currentStore.handleAccessibilityMediaChange();
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', reconcileSystemState);
      cleanups.push(() => document.removeEventListener('visibilitychange', reconcileSystemState));
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', reconcileSystemState);
      cleanups.push(() => window.removeEventListener('focus', reconcileSystemState));
    }

    // Cross-window synchronization
    let disposed = false;
    let unlistenTauri: UnlistenFn | undefined;

    if (isTauriRuntime()) {
      const currentLabel = getCurrentWindow().label;
      void listen<ThemeStateDto>('app:theme-changed', (event) => {
        if (disposed) {
          return;
        }
        useThemeStore.getState().applyRemoteThemeState(event.payload, currentLabel);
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
          const channel = new BroadcastChannel(THEME_BROADCAST_CHANNEL);
          const onMessage = (event: MessageEvent<ThemeBroadcastMessage>) => {
            const msg = event.data;
            if (!msg || msg.senderId === useThemeStore.getState().senderId) {
              return;
            }
            useThemeStore.getState().applyRemoteThemeState(msg.state);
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
        if (event.key !== THEME_MIRROR_STORAGE_KEY) {
          return;
        }
        const nextMode = parseThemeMode(event.newValue);
        const current = useThemeStore.getState();
        if (nextMode === current.mode) {
          return;
        }
        const systemTheme = resolveSystemTheme();
        current.applyRemoteThemeState({
          mode: nextMode,
          systemTheme,
          resolvedTheme: nextMode === 'system' ? systemTheme : nextMode,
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

  return <>{children}</>;
}
