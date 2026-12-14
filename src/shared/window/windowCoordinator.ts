import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauriRuntime } from '@/shared/ipc';

/**
 * Initiates native OS window dragging via Tauri when running inside Desktop WebView2.
 * No-op in standard browser preview.
 */
export async function startNativeWindowDrag(): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  try {
    await getCurrentWindow().startDragging();
  } catch {
    // Ignore drag cancellation or unsupported focus race.
  }
}

export function getCurrentWindowLabelSafe(): string {
  if (!isTauriRuntime()) {
    return 'browser-main';
  }
  try {
    return getCurrentWindow().label;
  } catch {
    return 'main';
  }
}
