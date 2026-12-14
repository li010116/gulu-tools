import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, type PropsWithChildren, type ReactElement } from 'react';
import { isTauriRuntime, type SettingsStateDto } from '@/shared/ipc';
import {
  SETTINGS_BROADCAST_CHANNEL,
  SETTINGS_MIRROR_STORAGE_KEY,
  useSettingsStore,
  useThemeStore,
  type SettingsBroadcastMessage,
} from '@/stores';

/**
 * Coordinates unified Settings initialization, appearance/accessibility DOM bridges,
 * and ordered cross-window settings synchronization.
 */
export function SettingsProvider({ children }: PropsWithChildren): ReactElement {
  const contrastPreference = useSettingsStore((s) => s.accessibility.contrastPreference);
  const reducedMotionPreference = useSettingsStore((s) => s.accessibility.reducedMotionPreference);
  const initialized = useSettingsStore((s) => s.initialized);

  useEffect(() => {
    void useSettingsStore.getState().initializeSettings();

    const cleanups: Array<() => void> = [];
    let disposed = false;
    const unlisteners: UnlistenFn[] = [];

    if (isTauriRuntime()) {
      const currentLabel = getCurrentWindow().label;
      const subscribe = async () => {
        const unlisten = await listen<SettingsStateDto>('app:settings-changed', (event) => {
          if (!disposed) {
            useSettingsStore.getState().applyRemoteSettingsState(event.payload, currentLabel);
          }
        });
        if (disposed) {
          unlisten();
        } else {
          unlisteners.push(unlisten);
        }
      };

      void subscribe().catch(() => {
        // Ignore teardown race.
      });
    } else if (typeof window !== 'undefined') {
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const channel = new BroadcastChannel(SETTINGS_BROADCAST_CHANNEL);
          const onMessage = (event: MessageEvent<SettingsBroadcastMessage>) => {
            const msg = event.data;
            if (!msg || msg.senderId === useSettingsStore.getState().senderId) {
              return;
            }
            useSettingsStore.getState().applyRemoteSettingsState(msg.state);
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
        if (event.key !== SETTINGS_MIRROR_STORAGE_KEY || !event.newValue) {
          return;
        }
        void useSettingsStore.getState().initializeSettings();
      };
      window.addEventListener('storage', onStorage);
      cleanups.push(() => window.removeEventListener('storage', onStorage));
    }

    return () => {
      disposed = true;
      for (const unlisten of unlisteners) {
        unlisten();
      }
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }, []);

  // Bridge persisted Accessibility preferences to ThemeStore runtime DOM resolvers
  useEffect(() => {
    if (!initialized) {
      return;
    }
    const themeStore = useThemeStore.getState();
    if (themeStore.contrastPreference !== contrastPreference) {
      themeStore.setContrastPreference(contrastPreference);
    }
    if (themeStore.reducedMotionPreference !== reducedMotionPreference) {
      themeStore.setReducedMotionPreference(reducedMotionPreference);
    }
  }, [contrastPreference, initialized, reducedMotionPreference]);

  return <>{children}</>;
}
