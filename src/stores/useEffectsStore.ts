import { create } from 'zustand';
import {
  MATERIAL_QUALITY_MODES,
  detectMaterialEnvironment,
  resolveEffectiveMaterialConfig,
  type MaterialQualityMode,
} from '@/design-system/materials';
import { MOTION_MODES, resolveEffectiveMotionMode, type MotionMode } from '@/design-system/motion';
import { AppError, normalizeAppError } from '@/shared/errors';
import {
  invokeEffectsGetState,
  invokeEffectsResetDefault,
  invokeEffectsUpdateState,
  isTauriRuntime,
  type EffectsPreferencesDto,
  type EffectsStateDto,
} from '@/shared/ipc';

export const EFFECTS_MIRROR_STORAGE_KEY = 'desktop-tools.effects-prefs.v1';
export const EFFECTS_BROADCAST_CHANNEL = 'desktop-tools.effects.sync';

export interface EffectsBroadcastMessage {
  readonly senderId: string;
  readonly state: EffectsStateDto;
}

export const DEFAULT_EFFECTS_PREFERENCES: EffectsPreferencesDto = {
  motionMode: 'system',
  pageTransitions: true,
  dataAnimations: true,
  animatedIcons: true,
  pauseNonEssentialAnimations: false,
  glassIcons: true,
  lowPerformanceMode: false,
  glassMaterials: true,
  shaderEffects: true,
  materialQuality: 'auto',
  dynamicMaterialLighting: true,
};

const VALID_MOTION_MODES = new Set<string>(MOTION_MODES);
const VALID_MATERIAL_QUALITIES = new Set<string>(MATERIAL_QUALITY_MODES);

function normalizeMotionMode(raw: unknown): MotionMode {
  return typeof raw === 'string' && VALID_MOTION_MODES.has(raw) ? (raw as MotionMode) : 'system';
}

function normalizeMaterialQualityMode(raw: unknown): MaterialQualityMode {
  return typeof raw === 'string' && VALID_MATERIAL_QUALITIES.has(raw)
    ? (raw as MaterialQualityMode)
    : 'auto';
}

function createWindowSenderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `win-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeEffectsPreferences(
  raw: Partial<EffectsPreferencesDto> | null | undefined,
): EffectsPreferencesDto {
  return {
    motionMode:
      raw?.motionMode !== undefined
        ? normalizeMotionMode(raw.motionMode)
        : DEFAULT_EFFECTS_PREFERENCES.motionMode,
    pageTransitions:
      typeof raw?.pageTransitions === 'boolean'
        ? raw.pageTransitions
        : DEFAULT_EFFECTS_PREFERENCES.pageTransitions,
    dataAnimations:
      typeof raw?.dataAnimations === 'boolean'
        ? raw.dataAnimations
        : DEFAULT_EFFECTS_PREFERENCES.dataAnimations,
    animatedIcons:
      typeof raw?.animatedIcons === 'boolean'
        ? raw.animatedIcons
        : DEFAULT_EFFECTS_PREFERENCES.animatedIcons,
    pauseNonEssentialAnimations:
      typeof raw?.pauseNonEssentialAnimations === 'boolean'
        ? raw.pauseNonEssentialAnimations
        : DEFAULT_EFFECTS_PREFERENCES.pauseNonEssentialAnimations,
    glassIcons:
      typeof raw?.glassIcons === 'boolean'
        ? raw.glassIcons
        : DEFAULT_EFFECTS_PREFERENCES.glassIcons,
    lowPerformanceMode:
      typeof raw?.lowPerformanceMode === 'boolean'
        ? raw.lowPerformanceMode
        : DEFAULT_EFFECTS_PREFERENCES.lowPerformanceMode,
    glassMaterials:
      typeof raw?.glassMaterials === 'boolean'
        ? raw.glassMaterials
        : DEFAULT_EFFECTS_PREFERENCES.glassMaterials,
    shaderEffects:
      typeof raw?.shaderEffects === 'boolean'
        ? raw.shaderEffects
        : DEFAULT_EFFECTS_PREFERENCES.shaderEffects,
    materialQuality:
      raw?.materialQuality !== undefined
        ? normalizeMaterialQualityMode(raw.materialQuality)
        : DEFAULT_EFFECTS_PREFERENCES.materialQuality,
    dynamicMaterialLighting:
      typeof raw?.dynamicMaterialLighting === 'boolean'
        ? raw.dynamicMaterialLighting
        : DEFAULT_EFFECTS_PREFERENCES.dynamicMaterialLighting,
  };
}

export function readMirroredEffectsPreferences(): EffectsPreferencesDto {
  if (typeof window === 'undefined') {
    return DEFAULT_EFFECTS_PREFERENCES;
  }
  try {
    const raw = window.localStorage.getItem(EFFECTS_MIRROR_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_EFFECTS_PREFERENCES;
    }
    return normalizeEffectsPreferences(JSON.parse(raw) as Partial<EffectsPreferencesDto>);
  } catch {
    return DEFAULT_EFFECTS_PREFERENCES;
  }
}

export function writeMirroredEffectsPreferences(prefs: EffectsPreferencesDto): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(EFFECTS_MIRROR_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore localStorage quota/restriction failures in restricted webviews.
  }
}

function postBrowserEffectsBroadcast(senderId: string, state: EffectsStateDto): void {
  if (typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    const channel = new BroadcastChannel(EFFECTS_BROADCAST_CHANNEL);
    const message: EffectsBroadcastMessage = { senderId, state };
    channel.postMessage(message);
    channel.close();
  } catch {
    // Ignore unavailable BroadcastChannel.
  }
}

export function applyEffectsToDocument(prefs: EffectsPreferencesDto, windowVisible: boolean): void {
  if (typeof document === 'undefined') {
    return;
  }
  const root = document.documentElement;
  const mediaReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const domReduced = root.dataset.reducedMotion === 'true';
  const effectiveMode = resolveEffectiveMotionMode({
    motionMode: prefs.motionMode,
    systemReducedMotion: mediaReduced,
    manualReducedMotion: domReduced,
    lowPerformanceMode: prefs.lowPerformanceMode,
  });

  root.dataset.motionPreference = prefs.motionMode;
  root.dataset.motionMode = effectiveMode;
  root.dataset.pageTransitions = String(prefs.pageTransitions);
  root.dataset.dataAnimations = String(prefs.dataAnimations);
  root.dataset.animatedIcons = String(prefs.animatedIcons);
  root.dataset.pauseNonEssential = String(prefs.pauseNonEssentialAnimations);
  root.dataset.glassIcons = String(prefs.glassIcons);
  root.dataset.lowPerformance = String(prefs.lowPerformanceMode);
  root.dataset.windowHidden = String(!windowVisible);

  const materialEnv = detectMaterialEnvironment();
  const resolvedMaterial = resolveEffectiveMaterialConfig({
    qualityMode: prefs.materialQuality,
    glassMaterials: prefs.glassMaterials,
    shaderEffects: prefs.shaderEffects,
    dynamicMaterialLighting: prefs.dynamicMaterialLighting,
    lowPerformanceMode: prefs.lowPerformanceMode,
    highContrast: root.dataset.contrast === 'high',
    forcedColors: root.dataset.forcedColors === 'true',
    reducedMotion: effectiveMode !== 'full',
    windowVisible,
    pauseNonEssentialAnimations: prefs.pauseNonEssentialAnimations,
    environment: materialEnv,
  });

  root.dataset.materialPreference = prefs.materialQuality;
  root.dataset.materialQuality = resolvedMaterial.effectiveQuality;
  root.dataset.glassMaterials = String(prefs.glassMaterials);
  root.dataset.shaderEffects = String(resolvedMaterial.shaderAllowed);
  root.dataset.dynamicMaterialLighting = String(resolvedMaterial.dynamicLightingEnabled);
}

interface EffectsStoreState extends EffectsPreferencesDto {
  readonly windowVisible: boolean;
  readonly revision: number;
  readonly initialized: boolean;
  readonly senderId: string;
  readonly lastError: AppError | null;

  initializeEffects: () => Promise<void>;
  updateEffects: (patch: Partial<EffectsPreferencesDto>) => Promise<void>;
  resetEffects: () => Promise<void>;
  setWindowVisible: (visible: boolean) => void;
  applyRemoteEffectsState: (payload: EffectsStateDto, currentWindowLabel?: string) => void;
  clearError: () => void;
}

const initialPrefs = readMirroredEffectsPreferences();
const initialVisible =
  typeof document === 'undefined' ? true : document.visibilityState !== 'hidden';

export const useEffectsStore = create<EffectsStoreState>((set, get) => ({
  ...initialPrefs,
  windowVisible: initialVisible,
  revision: 0,
  initialized: false,
  senderId: createWindowSenderId(),
  lastError: null,

  initializeEffects: async () => {
    const visible = typeof document === 'undefined' ? true : document.visibilityState !== 'hidden';

    if (!isTauriRuntime()) {
      const stored = readMirroredEffectsPreferences();
      set((prev) => ({
        ...stored,
        windowVisible: visible,
        revision: Math.max(prev.revision, 1),
        initialized: true,
        lastError: null,
      }));
      applyEffectsToDocument(stored, visible);
      return;
    }

    try {
      const remote = await invokeEffectsGetState();
      const prefs = normalizeEffectsPreferences(remote);
      writeMirroredEffectsPreferences(prefs);
      set((prev) => ({
        ...prefs,
        windowVisible: visible,
        revision: Math.max(prev.revision, remote.revision),
        initialized: true,
        lastError: null,
      }));
      applyEffectsToDocument(prefs, visible);
    } catch (error) {
      set({
        initialized: true,
        windowVisible: visible,
        lastError: normalizeAppError(error),
      });
      applyEffectsToDocument(get(), visible);
    }
  },

  updateEffects: async (patch) => {
    const prev = get();
    const nextPrefs = normalizeEffectsPreferences({
      motionMode: patch.motionMode ?? prev.motionMode,
      pageTransitions: patch.pageTransitions ?? prev.pageTransitions,
      dataAnimations: patch.dataAnimations ?? prev.dataAnimations,
      animatedIcons: patch.animatedIcons ?? prev.animatedIcons,
      pauseNonEssentialAnimations:
        patch.pauseNonEssentialAnimations ?? prev.pauseNonEssentialAnimations,
      glassIcons: patch.glassIcons ?? prev.glassIcons,
      lowPerformanceMode: patch.lowPerformanceMode ?? prev.lowPerformanceMode,
      glassMaterials: patch.glassMaterials ?? prev.glassMaterials,
      shaderEffects: patch.shaderEffects ?? prev.shaderEffects,
      materialQuality: patch.materialQuality ?? prev.materialQuality,
      dynamicMaterialLighting: patch.dynamicMaterialLighting ?? prev.dynamicMaterialLighting,
    });

    const changed =
      nextPrefs.motionMode !== prev.motionMode ||
      nextPrefs.pageTransitions !== prev.pageTransitions ||
      nextPrefs.dataAnimations !== prev.dataAnimations ||
      nextPrefs.animatedIcons !== prev.animatedIcons ||
      nextPrefs.pauseNonEssentialAnimations !== prev.pauseNonEssentialAnimations ||
      nextPrefs.glassIcons !== prev.glassIcons ||
      nextPrefs.lowPerformanceMode !== prev.lowPerformanceMode ||
      nextPrefs.glassMaterials !== prev.glassMaterials ||
      nextPrefs.shaderEffects !== prev.shaderEffects ||
      nextPrefs.materialQuality !== prev.materialQuality ||
      nextPrefs.dynamicMaterialLighting !== prev.dynamicMaterialLighting;

    if (!changed) {
      return;
    }

    writeMirroredEffectsPreferences(nextPrefs);
    applyEffectsToDocument(nextPrefs, prev.windowVisible);

    if (!isTauriRuntime()) {
      const nextRev = prev.revision + 1;
      set({
        ...nextPrefs,
        revision: nextRev,
        lastError: null,
      });
      postBrowserEffectsBroadcast(prev.senderId, {
        ...nextPrefs,
        revision: nextRev,
      });
      return;
    }

    set({ ...nextPrefs, lastError: null });
    try {
      const remote = await invokeEffectsUpdateState(patch);
      const synced = normalizeEffectsPreferences(remote);
      writeMirroredEffectsPreferences(synced);
      applyEffectsToDocument(synced, get().windowVisible);
      set((curr) => ({
        ...synced,
        revision: Math.max(curr.revision, remote.revision),
        lastError: null,
      }));
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  resetEffects: async () => {
    const prev = get();
    writeMirroredEffectsPreferences(DEFAULT_EFFECTS_PREFERENCES);
    applyEffectsToDocument(DEFAULT_EFFECTS_PREFERENCES, prev.windowVisible);

    if (!isTauriRuntime()) {
      const nextRev = prev.revision + 1;
      set({
        ...DEFAULT_EFFECTS_PREFERENCES,
        revision: nextRev,
        lastError: null,
      });
      postBrowserEffectsBroadcast(prev.senderId, {
        ...DEFAULT_EFFECTS_PREFERENCES,
        revision: nextRev,
      });
      return;
    }

    set({ ...DEFAULT_EFFECTS_PREFERENCES, lastError: null });
    try {
      const remote = await invokeEffectsResetDefault();
      const synced = normalizeEffectsPreferences(remote);
      writeMirroredEffectsPreferences(synced);
      applyEffectsToDocument(synced, get().windowVisible);
      set((curr) => ({
        ...synced,
        revision: Math.max(curr.revision, remote.revision),
        lastError: null,
      }));
    } catch (error) {
      set({ lastError: normalizeAppError(error) });
    }
  },

  setWindowVisible: (visible) => {
    const curr = get();
    if (curr.windowVisible === visible) {
      return;
    }
    set({ windowVisible: visible });
    applyEffectsToDocument(curr, visible);
  },

  applyRemoteEffectsState: (payload, currentWindowLabel) => {
    const curr = get();
    if (payload.revision <= curr.revision) {
      return;
    }
    if (currentWindowLabel && payload.originWindow === currentWindowLabel) {
      set({ revision: payload.revision });
      return;
    }

    const synced = normalizeEffectsPreferences(payload);
    writeMirroredEffectsPreferences(synced);
    applyEffectsToDocument(synced, curr.windowVisible);
    set({
      ...synced,
      revision: payload.revision,
      lastError: null,
    });
  },

  clearError: () => set({ lastError: null }),
}));
