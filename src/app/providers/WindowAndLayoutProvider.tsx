import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, type PropsWithChildren, type ReactElement } from 'react';
import {
  isTauriRuntime,
  type LayoutStateDto,
  type WindowLifecyclePayload,
  type WindowStateDto,
} from '@/shared/ipc';
import {
  LAYOUT_BROADCAST_CHANNEL,
  LAYOUT_MIRROR_STORAGE_KEY,
  useLayoutStore,
  useWindowStore,
  type LayoutBroadcastMessage,
} from '@/stores';

/**
 * Synchronizes authoritative window state, monitor geometry, native backdrop attributes,
 * and cross-window shell layout state between Rust and React stores.
 */
export function WindowAndLayoutProvider({ children }: PropsWithChildren): ReactElement {
  useEffect(() => {
    void useWindowStore.getState().initializeWindowManager();
    void useLayoutStore.getState().initializeLayout();

    const cleanups: Array<() => void> = [];
    let disposed = false;
    const unlisteners: UnlistenFn[] = [];

    if (isTauriRuntime()) {
      const currentLabel = getCurrentWindow().label;

      const subscribe = async () => {
        const u1 = await listen<WindowStateDto>('app:window-state-changed', (event) => {
          if (!disposed) {
            useWindowStore.getState().applyRemoteWindowState(event.payload);
          }
        });
        const u2 = await listen<WindowLifecyclePayload>('app:window-created', () => {
          if (!disposed) {
            void useWindowStore.getState().refreshWindowManager();
          }
        });
        const u3 = await listen<WindowLifecyclePayload>('app:window-closed', () => {
          if (!disposed) {
            void useWindowStore.getState().refreshWindowManager();
          }
        });
        const u4 = await listen<LayoutStateDto>('app:layout-changed', (event) => {
          if (!disposed) {
            useLayoutStore.getState().applyRemoteLayoutState(event.payload, currentLabel);
          }
        });

        if (disposed) {
          u1();
          u2();
          u3();
          u4();
        } else {
          unlisteners.push(u1, u2, u3, u4);
        }
      };

      void subscribe().catch(() => {
        // Ignore teardown race.
      });
    } else if (typeof window !== 'undefined') {
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const channel = new BroadcastChannel(LAYOUT_BROADCAST_CHANNEL);
          const onMessage = (event: MessageEvent<LayoutBroadcastMessage>) => {
            const msg = event.data;
            if (!msg || msg.senderId === useLayoutStore.getState().senderId) {
              return;
            }
            useLayoutStore.getState().applyRemoteLayoutState(msg.state);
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
        if (event.key !== LAYOUT_MIRROR_STORAGE_KEY || !event.newValue) {
          return;
        }
        try {
          const parsed = JSON.parse(event.newValue) as LayoutStateDto;
          const store = useLayoutStore.getState();
          store.applyRemoteLayoutState({
            ...parsed,
            revision: store.revision + 1,
          });
        } catch {
          // Ignore malformed mirror value.
        }
      };
      window.addEventListener('storage', onStorage);
      cleanups.push(() => window.removeEventListener('storage', onStorage));
    }

    return () => {
      disposed = true;
      for (const fn of unlisteners) {
        fn();
      }
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }, []);

  return <>{children}</>;
}
