import { create } from 'zustand';
import { AppError, normalizeAppError } from '@/shared/errors';
import {
  invokeWindowClose,
  invokeWindowFocus,
  invokeWindowGetNativeMaterialSupport,
  invokeWindowGetState,
  invokeWindowHide,
  invokeWindowList,
  invokeWindowListMonitors,
  invokeWindowMinimize,
  invokeWindowOpen,
  invokeWindowSetAlwaysOnTop,
  invokeWindowSetBounds,
  invokeWindowSetNativeMaterial,
  invokeWindowShow,
  invokeWindowToggleMaximize,
  isTauriRuntime,
  type MonitorInfoDto,
  type NativeMaterialSupportDto,
  type NativeWindowBackdrop,
  type OpenWindowRequest,
  type SetWindowBoundsRequest,
  type WindowStateDto,
} from '@/shared/ipc';
import { getCurrentWindowLabelSafe, validateInternalWindowRoute } from '@/shared/window';

const FALLBACK_WINDOW_STATE: WindowStateDto = {
  label: 'main',
  kind: 'main',
  title: 'Desktop Tools',
  route: '/overview',
  visible: true,
  focused: true,
  maximized: false,
  minimized: false,
  alwaysOnTop: false,
  decorations: true,
  nativeBackdrop: 'none',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
};

const FALLBACK_NATIVE_SUPPORT: NativeMaterialSupportDto = {
  osLabel: 'Browser Preview',
  windowsBuild: 0,
  micaSupported: false,
  micaAltSupported: false,
  acrylicSupported: false,
  blurSupported: false,
  activeBackdrop: 'none',
};

function applyNativeBackdropAttribute(backdrop: NativeWindowBackdrop): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.documentElement.dataset.nativeBackdrop = backdrop;
}

interface WindowStoreState {
  readonly currentWindow: WindowStateDto;
  readonly windows: readonly WindowStateDto[];
  readonly monitors: readonly MonitorInfoDto[];
  readonly nativeMaterialSupport: NativeMaterialSupportDto;
  readonly initialized: boolean;
  readonly lastError: AppError | null;

  initializeWindowManager: () => Promise<void>;
  refreshWindowManager: () => Promise<void>;
  applyRemoteWindowState: (state: WindowStateDto) => void;
  openWindow: (request: OpenWindowRequest) => Promise<WindowStateDto | null>;
  closeWindow: (label?: string) => Promise<void>;
  focusWindow: (label?: string) => Promise<void>;
  showWindow: (label?: string) => Promise<void>;
  hideWindow: (label?: string) => Promise<void>;
  minimizeWindow: (label?: string) => Promise<void>;
  toggleMaximize: (label?: string) => Promise<void>;
  setAlwaysOnTop: (alwaysOnTop: boolean, label?: string) => Promise<void>;
  setWindowBounds: (request: SetWindowBoundsRequest) => Promise<void>;
  setNativeMaterial: (backdrop: NativeWindowBackdrop, label?: string) => Promise<void>;
  clearError: () => void;
}

export const useWindowStore = create<WindowStoreState>((set, get) => ({
  currentWindow: FALLBACK_WINDOW_STATE,
  windows: [FALLBACK_WINDOW_STATE],
  monitors: [],
  nativeMaterialSupport: FALLBACK_NATIVE_SUPPORT,
  initialized: false,
  lastError: null,

  initializeWindowManager: async () => {
    if (!isTauriRuntime()) {
      const screenW = typeof window !== 'undefined' ? window.screen.availWidth : 1920;
      const screenH = typeof window !== 'undefined' ? window.screen.availHeight : 1040;
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      set({
        currentWindow: {
          ...FALLBACK_WINDOW_STATE,
          bounds: {
            x: 0,
            y: 0,
            width: typeof window !== 'undefined' ? window.innerWidth : 1280,
            height: typeof window !== 'undefined' ? window.innerHeight : 800,
          },
        },
        monitors: [
          {
            id: 'browser-screen-0',
            name: 'Browser Display',
            x: 0,
            y: 0,
            width: screenW,
            height: screenH,
            workX: 0,
            workY: 0,
            workWidth: screenW,
            workHeight: screenH,
            scaleFactor: dpr,
            isPrimary: true,
            isCurrent: true,
          },
        ],
        nativeMaterialSupport: FALLBACK_NATIVE_SUPPORT,
        initialized: true,
        lastError: null,
      });
      applyNativeBackdropAttribute('none');
      return;
    }

    await get().refreshWindowManager();
  },

  refreshWindowManager: async () => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      const [current, list, monitors, support] = await Promise.all([
        invokeWindowGetState(),
        invokeWindowList(),
        invokeWindowListMonitors(),
        invokeWindowGetNativeMaterialSupport(),
      ]);
      applyNativeBackdropAttribute(current.nativeBackdrop);
      set({
        currentWindow: current,
        windows: list,
        monitors,
        nativeMaterialSupport: support,
        initialized: true,
        lastError: null,
      });
    } catch (error) {
      set({
        initialized: true,
        lastError: normalizeAppError(error),
      });
    }
  },

  applyRemoteWindowState: (state) => {
    const currentLabel = getCurrentWindowLabelSafe();
    set((prev) => {
      const exists = prev.windows.some((w) => w.label === state.label);
      const nextWindows = exists
        ? prev.windows.map((w) => (w.label === state.label ? state : w))
        : [...prev.windows, state];

      const isSelf = state.label === currentLabel;
      if (isSelf) {
        applyNativeBackdropAttribute(state.nativeBackdrop);
      }

      return {
        currentWindow: isSelf ? state : prev.currentWindow,
        windows: nextWindows,
      };
    });
  },

  openWindow: async (request) => {
    const safeRoute = validateInternalWindowRoute(request.route);
    if (!safeRoute) {
      return null;
    }

    if (!isTauriRuntime()) {
      if (typeof window !== 'undefined') {
        const w = request.width ?? 920;
        const h = request.height ?? 640;
        window.open(`#${safeRoute}`, '_blank', `width=${w},height=${h}`);
      }
      return null;
    }

    try {
      const created = await invokeWindowOpen({ ...request, route: safeRoute });
      await get().refreshWindowManager();
      return created;
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
      return null;
    }
  },

  closeWindow: async (label) => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      await invokeWindowClose(label);
      await get().refreshWindowManager();
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  focusWindow: async (label) => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      await invokeWindowFocus(label);
      await get().refreshWindowManager();
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  showWindow: async (label) => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      await invokeWindowShow(label);
      await get().refreshWindowManager();
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  hideWindow: async (label) => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      await invokeWindowHide(label);
      await get().refreshWindowManager();
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  minimizeWindow: async (label) => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      await invokeWindowMinimize(label);
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  toggleMaximize: async (label) => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      const next = await invokeWindowToggleMaximize(label);
      get().applyRemoteWindowState(next);
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  setAlwaysOnTop: async (alwaysOnTop, label) => {
    if (!isTauriRuntime()) {
      set((prev) => ({
        currentWindow: { ...prev.currentWindow, alwaysOnTop },
      }));
      return;
    }
    try {
      const next = await invokeWindowSetAlwaysOnTop(alwaysOnTop, label);
      get().applyRemoteWindowState(next);
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  setWindowBounds: async (request) => {
    if (!isTauriRuntime()) {
      return;
    }
    try {
      const next = await invokeWindowSetBounds(request);
      get().applyRemoteWindowState(next);
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  setNativeMaterial: async (backdrop, label) => {
    if (!isTauriRuntime()) {
      applyNativeBackdropAttribute('none');
      return;
    }
    try {
      const support = await invokeWindowSetNativeMaterial(backdrop, label);
      set({ nativeMaterialSupport: support });
      await get().refreshWindowManager();
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  clearError: () => set({ lastError: null }),
}));
