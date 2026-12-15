import { create } from 'zustand';
import type {
  LabBackgroundKind,
  LabBottomTab,
  LabSectionId,
  SandboxDensityMode,
  SandboxLocaleMode,
  SandboxMaterialMode,
  SandboxMotionMode,
  SandboxThemeMode,
  ViewportPreset,
} from '../registry/labTypes';

const COMPONENT_LAB_STORAGE_KEY = 'desktop-tools.component-lab.v1';

export interface SavedLabPreset {
  readonly id: string;
  readonly name: string;
  readonly sandboxTheme: SandboxThemeMode;
  readonly sandboxDensity: SandboxDensityMode;
  readonly sandboxLocale: SandboxLocaleMode;
  readonly sandboxMotion: SandboxMotionMode;
  readonly sandboxMaterial: SandboxMaterialMode;
  readonly viewportPreset: ViewportPreset;
  readonly backgroundKind: LabBackgroundKind;
}

interface PersistedLabSlice {
  readonly activeSection: LabSectionId;
  readonly selectedComponentId: string;
  readonly selectedStoryId: string;
  readonly inspectorOpen: boolean;
  readonly bottomPanelOpen: boolean;
  readonly bottomTab: LabBottomTab;
  readonly showBoundaries: boolean;
  readonly showGrid: boolean;
  readonly sandboxTheme: SandboxThemeMode;
  readonly sandboxDensity: SandboxDensityMode;
  readonly sandboxLocale: SandboxLocaleMode;
  readonly sandboxMotion: SandboxMotionMode;
  readonly sandboxMaterial: SandboxMaterialMode;
  readonly viewportPreset: ViewportPreset;
  readonly customWidth: number;
  readonly customHeight: number;
  readonly backgroundKind: LabBackgroundKind;
  readonly favorites: readonly string[];
  readonly recentComponentIds: readonly string[];
  readonly recentPresets: readonly SavedLabPreset[];
}

const DEFAULT_PERSISTED_SLICE: PersistedLabSlice = {
  activeSection: 'overview',
  selectedComponentId: 'button',
  selectedStoryId: 'default',
  inspectorOpen: true,
  bottomPanelOpen: true,
  bottomTab: 'code',
  showBoundaries: false,
  showGrid: false,
  sandboxTheme: 'inherit',
  sandboxDensity: 'inherit',
  sandboxLocale: 'inherit',
  sandboxMotion: 'inherit',
  sandboxMaterial: 'inherit',
  viewportPreset: 'auto',
  customWidth: 1024,
  customHeight: 768,
  backgroundKind: 'app-canvas',
  favorites: ['button', 'split-button', 'search-input', 'status-pill'],
  recentComponentIds: ['button'],
  recentPresets: [],
};

function loadPersistedLabSlice(): PersistedLabSlice {
  if (typeof window === 'undefined' || !window.localStorage) {
    return DEFAULT_PERSISTED_SLICE;
  }
  try {
    const raw = window.localStorage.getItem(COMPONENT_LAB_STORAGE_KEY);
    if (!raw) return DEFAULT_PERSISTED_SLICE;
    const parsed = JSON.parse(raw) as Partial<PersistedLabSlice>;
    return {
      ...DEFAULT_PERSISTED_SLICE,
      ...parsed,
      favorites: Array.isArray(parsed.favorites)
        ? parsed.favorites.filter((x): x is string => typeof x === 'string')
        : DEFAULT_PERSISTED_SLICE.favorites,
      recentComponentIds: Array.isArray(parsed.recentComponentIds)
        ? parsed.recentComponentIds.filter((x): x is string => typeof x === 'string').slice(0, 10)
        : DEFAULT_PERSISTED_SLICE.recentComponentIds,
      recentPresets: Array.isArray(parsed.recentPresets) ? parsed.recentPresets.slice(0, 8) : [],
    };
  } catch {
    return DEFAULT_PERSISTED_SLICE;
  }
}

function savePersistedLabSlice(slice: PersistedLabSlice): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(COMPONENT_LAB_STORAGE_KEY, JSON.stringify(slice));
  } catch {
    // Ignore storage quota or restricted webview errors.
  }
}

interface ComponentLabState extends PersistedLabSlice {
  readonly searchQuery: string;
  readonly fullscreenPreview: boolean;
  readonly remountKey: number;
  readonly propOverrides: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly simulatedStateByComponent: Readonly<Record<string, string | undefined>>;

  setActiveSection: (section: LabSectionId) => void;
  selectComponent: (componentId: string, storyId?: string) => void;
  selectStory: (storyId: string) => void;
  setSearchQuery: (query: string) => void;
  setInspectorOpen: (open: boolean) => void;
  setBottomPanelOpen: (open: boolean) => void;
  setBottomTab: (tab: LabBottomTab) => void;
  setFullscreenPreview: (fullscreen: boolean) => void;
  setShowBoundaries: (show: boolean) => void;
  setShowGrid: (show: boolean) => void;
  triggerRemount: () => void;

  setSandboxTheme: (mode: SandboxThemeMode) => void;
  setSandboxDensity: (mode: SandboxDensityMode) => void;
  setSandboxLocale: (mode: SandboxLocaleMode) => void;
  setSandboxMotion: (mode: SandboxMotionMode) => void;
  setSandboxMaterial: (mode: SandboxMaterialMode) => void;
  setViewportPreset: (preset: ViewportPreset) => void;
  setCustomViewportSize: (width: number, height: number) => void;
  setBackgroundKind: (kind: LabBackgroundKind) => void;

  setComponentProp: (componentId: string, propName: string, value: unknown) => void;
  resetComponentProps: (componentId: string) => void;
  setSimulatedState: (componentId: string, state: string | undefined) => void;
  toggleFavorite: (componentId: string) => void;
  saveCurrentPreset: (name: string) => void;
  applySavedPreset: (preset: SavedLabPreset) => void;
  resetSandboxEnvironment: () => void;
  resetLabLayout: () => void;
}

function extractPersisted(state: ComponentLabState): PersistedLabSlice {
  return {
    activeSection: state.activeSection,
    selectedComponentId: state.selectedComponentId,
    selectedStoryId: state.selectedStoryId,
    inspectorOpen: state.inspectorOpen,
    bottomPanelOpen: state.bottomPanelOpen,
    bottomTab: state.bottomTab,
    showBoundaries: state.showBoundaries,
    showGrid: state.showGrid,
    sandboxTheme: state.sandboxTheme,
    sandboxDensity: state.sandboxDensity,
    sandboxLocale: state.sandboxLocale,
    sandboxMotion: state.sandboxMotion,
    sandboxMaterial: state.sandboxMaterial,
    viewportPreset: state.viewportPreset,
    customWidth: state.customWidth,
    customHeight: state.customHeight,
    backgroundKind: state.backgroundKind,
    favorites: state.favorites,
    recentComponentIds: state.recentComponentIds,
    recentPresets: state.recentPresets,
  };
}

const initial = loadPersistedLabSlice();

export const useComponentLabStore = create<ComponentLabState>((set, get) => {
  const commit = (partial: Partial<ComponentLabState>) => {
    set(partial);
    savePersistedLabSlice(extractPersisted(get()));
  };

  return {
    ...initial,
    searchQuery: '',
    fullscreenPreview: false,
    remountKey: 0,
    propOverrides: {},
    simulatedStateByComponent: {},

    setActiveSection: (activeSection) => commit({ activeSection }),

    selectComponent: (selectedComponentId, storyId) => {
      const nextRecent = [
        selectedComponentId,
        ...get().recentComponentIds.filter((id) => id !== selectedComponentId),
      ].slice(0, 10);
      commit({
        activeSection: 'ui-gallery',
        selectedComponentId,
        selectedStoryId: storyId ?? 'default',
        recentComponentIds: nextRecent,
      });
    },

    selectStory: (selectedStoryId) => commit({ selectedStoryId }),
    setSearchQuery: (searchQuery) => set({ searchQuery }),
    setInspectorOpen: (inspectorOpen) => commit({ inspectorOpen }),
    setBottomPanelOpen: (bottomPanelOpen) => commit({ bottomPanelOpen }),
    setBottomTab: (bottomTab) => commit({ bottomTab }),
    setFullscreenPreview: (fullscreenPreview) => set({ fullscreenPreview }),
    setShowBoundaries: (showBoundaries) => commit({ showBoundaries }),
    setShowGrid: (showGrid) => commit({ showGrid }),
    triggerRemount: () => set((s) => ({ remountKey: s.remountKey + 1 })),

    setSandboxTheme: (sandboxTheme) => commit({ sandboxTheme }),
    setSandboxDensity: (sandboxDensity) => commit({ sandboxDensity }),
    setSandboxLocale: (sandboxLocale) => commit({ sandboxLocale }),
    setSandboxMotion: (sandboxMotion) => commit({ sandboxMotion }),
    setSandboxMaterial: (sandboxMaterial) => commit({ sandboxMaterial }),
    setViewportPreset: (viewportPreset) => commit({ viewportPreset }),
    setCustomViewportSize: (width, height) =>
      commit({
        viewportPreset: 'custom',
        customWidth: Math.min(2560, Math.max(320, Math.round(width))),
        customHeight: Math.min(1600, Math.max(240, Math.round(height))),
      }),
    setBackgroundKind: (backgroundKind) => commit({ backgroundKind }),

    setComponentProp: (componentId, propName, value) =>
      set((s) => ({
        propOverrides: {
          ...s.propOverrides,
          [componentId]: {
            ...(s.propOverrides[componentId] ?? {}),
            [propName]: value,
          },
        },
      })),

    resetComponentProps: (componentId) =>
      set((s) => {
        const nextProps = { ...s.propOverrides };
        delete nextProps[componentId];
        const nextStates = { ...s.simulatedStateByComponent };
        delete nextStates[componentId];
        return {
          propOverrides: nextProps,
          simulatedStateByComponent: nextStates,
        };
      }),

    setSimulatedState: (componentId, state) =>
      set((s) => ({
        simulatedStateByComponent: {
          ...s.simulatedStateByComponent,
          [componentId]: state,
        },
      })),

    toggleFavorite: (componentId) => {
      const exists = get().favorites.includes(componentId);
      const favorites = exists
        ? get().favorites.filter((id) => id !== componentId)
        : [componentId, ...get().favorites];
      commit({ favorites });
    },

    saveCurrentPreset: (name) => {
      const s = get();
      const preset: SavedLabPreset = {
        id: `preset-${Date.now()}`,
        name: name.trim() || 'Preset',
        sandboxTheme: s.sandboxTheme,
        sandboxDensity: s.sandboxDensity,
        sandboxLocale: s.sandboxLocale,
        sandboxMotion: s.sandboxMotion,
        sandboxMaterial: s.sandboxMaterial,
        viewportPreset: s.viewportPreset,
        backgroundKind: s.backgroundKind,
      };
      commit({ recentPresets: [preset, ...s.recentPresets].slice(0, 8) });
    },

    applySavedPreset: (preset) =>
      commit({
        sandboxTheme: preset.sandboxTheme,
        sandboxDensity: preset.sandboxDensity,
        sandboxLocale: preset.sandboxLocale,
        sandboxMotion: preset.sandboxMotion,
        sandboxMaterial: preset.sandboxMaterial,
        viewportPreset: preset.viewportPreset,
        backgroundKind: preset.backgroundKind,
      }),

    resetSandboxEnvironment: () =>
      commit({
        sandboxTheme: 'inherit',
        sandboxDensity: 'inherit',
        sandboxLocale: 'inherit',
        sandboxMotion: 'inherit',
        sandboxMaterial: 'inherit',
        viewportPreset: 'auto',
        backgroundKind: 'app-canvas',
        showBoundaries: false,
        showGrid: false,
      }),

    resetLabLayout: () =>
      commit({
        inspectorOpen: true,
        bottomPanelOpen: true,
        bottomTab: 'code',
        fullscreenPreview: false,
      }),
  };
});
