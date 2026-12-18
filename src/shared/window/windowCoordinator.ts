import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauriRuntime } from '@/shared/ipc';

export type WindowResizeDirection =
  'East' | 'North' | 'NorthEast' | 'NorthWest' | 'South' | 'SouthEast' | 'SouthWest' | 'West';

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

/**
 * Initiates native OS window edge/corner resize dragging via Tauri when running inside Desktop WebView2.
 * No-op in standard browser preview.
 */
export async function startNativeWindowResize(direction: WindowResizeDirection): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  try {
    await getCurrentWindow().startResizeDragging(direction);
  } catch {
    // Ignore resize cancellation or unsupported focus race.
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
