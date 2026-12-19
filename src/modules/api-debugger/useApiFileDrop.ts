import { listen } from '@tauri-apps/api/event';
import { useEffect, useRef } from 'react';
import { isTauriRuntime } from '@/shared/ipc/client';

export function useApiFileDrop(selector: string, enabled: boolean, onDrop: () => void) {
  const action = useRef(onDrop);
  useEffect(() => {
    action.current = onDrop;
  }, [onDrop]);
  useEffect(() => {
    if (!enabled || !isTauriRuntime()) return;
    let closed = false;
    const unlisten = listen<[number, number]>('app:api-user-drop', ({ payload: [x, y] }) => {
      const scale = window.devicePixelRatio || 1;
      if (!closed && document.elementFromPoint(x / scale, y / scale)?.closest(selector)) {
        action.current();
      }
    });
    return () => {
      closed = true;
      void unlisten.then(
        (dispose) => dispose(),
        () => undefined,
      );
    };
  }, [enabled, selector]);
}
