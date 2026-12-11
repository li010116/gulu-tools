import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, type PropsWithChildren, type ReactElement } from 'react';
import { DENSITY_MIRROR_STORAGE_KEY, parseDensityMode } from '@/design-system/density';
import { isTauriRuntime, type DensityStateDto } from '@/shared/ipc';
import { DENSITY_BROADCAST_CHANNEL, useDensityStore, type DensityBroadcastMessage } from '@/stores';

/**
 * Global DensityProvider managing startup restoration from authoritative Rust settings
 * and bidirectional cross-window synchronization (`app:density-changed` in Tauri,
 * BroadcastChannel + storage fallback in browser preview).
 */
export function DensityProvider({ children }: PropsWithChildren): ReactElement {
  useEffect(() => {
    void useDensityStore.getState().initializeDensity();

    const cleanups: Array<() => void> = [];
    let disposed = false;
    let unlistenTauri: UnlistenFn | undefined;

    if (isTauriRuntime()) {
      const currentLabel = getCurrentWindow().label;
      void listen<DensityStateDto>('app:density-changed', (event) => {
        if (disposed) {
          return;
        }
        useDensityStore.getState().applyRemoteDensityState(event.payload, currentLabel);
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
          const channel = new BroadcastChannel(DENSITY_BROADCAST_CHANNEL);
          const onMessage = (event: MessageEvent<DensityBroadcastMessage>) => {
            const msg = event.data;
            if (!msg || msg.senderId === useDensityStore.getState().senderId) {
              return;
            }
            useDensityStore.getState().applyRemoteDensityState(msg.state);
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
        if (event.key !== DENSITY_MIRROR_STORAGE_KEY) {
          return;
        }
        const nextMode = parseDensityMode(event.newValue);
        const current = useDensityStore.getState();
        if (nextMode === current.mode) {
          return;
        }
        current.applyRemoteDensityState({
          mode: nextMode,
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
