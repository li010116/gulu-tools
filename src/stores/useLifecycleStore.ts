import { create } from 'zustand';
import { AppError, normalizeAppError } from '@/shared/errors';
import {
  invokeAppGetLifecycleStatus,
  invokeAppRequestExit,
  invokeAutostartGetStatus,
  invokeAutostartSetEnabled,
  invokeSettingsGetState,
  invokeTrayGetStatus,
  invokeTrayHideMainWindow,
  invokeTraySetEnabled,
  isTauriRuntime,
  type AutostartStatusDto,
  type ExitConfirmationPayloadDto,
  type LifecycleStatusDto,
  type SingleInstancePayloadDto,
  type TrayStatusDto,
} from '@/shared/ipc';
import { useSettingsStore } from './useSettingsStore';

interface LifecycleStoreState {
  readonly trayStatus: TrayStatusDto;
  readonly autostartStatus: AutostartStatusDto;
  readonly lifecycleStatus: LifecycleStatusDto;
  readonly hiddenToTray: boolean;
  readonly exitPrompt: ExitConfirmationPayloadDto | null;
  readonly lastSingleInstanceEvent?: SingleInstancePayloadDto;
  readonly commandPaletteOpen: boolean;
  readonly notificationCenterOpen: boolean;
  readonly taskCenterOpen: boolean;
  readonly busy: boolean;
  readonly lastError: AppError | null;

  refreshDesktopIntegration: () => Promise<void>;
  setAutostartEnabled: (enabled: boolean) => Promise<void>;
  setTrayEnabled: (enabled: boolean) => Promise<void>;
  hideMainWindowToTray: () => Promise<void>;
  requestExit: (force: boolean) => Promise<void>;
  applyTrayStatus: (status: TrayStatusDto) => void;
  setHiddenToTray: (hidden: boolean) => void;
  setExitPrompt: (payload: ExitConfirmationPayloadDto | null) => void;
  recordSingleInstanceEvent: (payload: SingleInstancePayloadDto) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setNotificationCenterOpen: (open: boolean) => void;
  setTaskCenterOpen: (open: boolean) => void;
  clearError: () => void;
}

export const useLifecycleStore = create<LifecycleStoreState>((set) => ({
  trayStatus: {
    active: false,
    supported: false,
  },
  autostartStatus: {
    supported: false,
    osEnabled: false,
    userPreference: false,
    mismatch: false,
  },
  lifecycleStatus: {
    singleInstanceActive: false,
    launchArgs: [],
    trayActive: false,
    activeTaskCount: 0,
  },
  hiddenToTray: false,
  exitPrompt: null,
  lastSingleInstanceEvent: undefined,
  commandPaletteOpen: false,
  notificationCenterOpen: false,
  taskCenterOpen: false,
  busy: false,
  lastError: null,

  refreshDesktopIntegration: async () => {
    if (!isTauriRuntime()) {
      set({
        trayStatus: { active: false, supported: false },
        autostartStatus: {
          supported: false,
          osEnabled: false,
          userPreference: useSettingsStore.getState().general.launchOnBoot,
          mismatch: false,
        },
        lifecycleStatus: {
          singleInstanceActive: false,
          launchArgs: [],
          trayActive: false,
          activeTaskCount: 0,
        },
      });
      return;
    }

    try {
      const [trayStatus, autostartStatus, lifecycleStatus] = await Promise.all([
        invokeTrayGetStatus(),
        invokeAutostartGetStatus(),
        invokeAppGetLifecycleStatus(),
      ]);
      set({
        trayStatus,
        autostartStatus,
        lifecycleStatus,
        lastError: null,
      });
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  setAutostartEnabled: async (enabled) => {
    if (!isTauriRuntime()) {
      await useSettingsStore.getState().updateGeneral({ launchOnBoot: enabled });
      set({
        autostartStatus: {
          supported: false,
          osEnabled: false,
          userPreference: enabled,
          mismatch: false,
        },
      });
      return;
    }

    set({ busy: true, lastError: null });
    try {
      const autostartStatus = await invokeAutostartSetEnabled(enabled);
      const freshSettings = await invokeSettingsGetState();
      useSettingsStore.getState().applyRemoteSettingsState(freshSettings);
      set({ autostartStatus, busy: false });
    } catch (error) {
      set({ busy: false, lastError: normalizeAppError(error) });
    }
  },

  setTrayEnabled: async (enabled) => {
    if (!isTauriRuntime()) {
      await useSettingsStore.getState().updateGeneral({ trayEnabled: enabled });
      return;
    }

    set({ busy: true, lastError: null });
    try {
      const trayStatus = await invokeTraySetEnabled(enabled);
      const freshSettings = await invokeSettingsGetState();
      useSettingsStore.getState().applyRemoteSettingsState(freshSettings);
      set({ trayStatus, busy: false });
    } catch (error) {
      set({ busy: false, lastError: normalizeAppError(error) });
    }
  },

  hideMainWindowToTray: async () => {
    if (!isTauriRuntime()) return;
    set({ busy: true, lastError: null });
    try {
      await invokeTrayHideMainWindow();
      set({ hiddenToTray: true, exitPrompt: null, busy: false });
    } catch (error) {
      set({ busy: false, lastError: normalizeAppError(error) });
    }
  },

  requestExit: async (force) => {
    if (!isTauriRuntime()) {
      set({ exitPrompt: null });
      return;
    }
    set({ busy: true, lastError: null });
    try {
      await invokeAppRequestExit(force);
      set({ exitPrompt: null, busy: false });
    } catch (error) {
      set({ busy: false, lastError: normalizeAppError(error) });
    }
  },

  applyTrayStatus: (trayStatus) => set({ trayStatus }),
  setHiddenToTray: (hiddenToTray) => set({ hiddenToTray }),
  setExitPrompt: (exitPrompt) => set({ exitPrompt }),
  recordSingleInstanceEvent: (lastSingleInstanceEvent) => set({ lastSingleInstanceEvent }),

  setCommandPaletteOpen: (open) =>
    set((s) => ({
      commandPaletteOpen: open,
      notificationCenterOpen: open ? false : s.notificationCenterOpen,
      taskCenterOpen: open ? false : s.taskCenterOpen,
    })),

  setNotificationCenterOpen: (open) =>
    set((s) => ({
      notificationCenterOpen: open,
      commandPaletteOpen: open ? false : s.commandPaletteOpen,
      taskCenterOpen: open ? false : s.taskCenterOpen,
    })),

  setTaskCenterOpen: (open) =>
    set((s) => ({
      taskCenterOpen: open,
      commandPaletteOpen: open ? false : s.commandPaletteOpen,
      notificationCenterOpen: open ? false : s.notificationCenterOpen,
    })),

  clearError: () => set({ lastError: null }),
}));
