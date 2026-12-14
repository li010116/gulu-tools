import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect, useMemo, useState, type PropsWithChildren, type ReactElement } from 'react';
import { IconConfigProvider, type IconRuntimeConfig } from '@/components/icons';
import {
  MaterialContextProvider,
  detectMaterialEnvironment,
  notifyMaterialAdapters,
  resolveEffectiveMaterialConfig,
  type MaterialRuntimeState,
} from '@/design-system/materials';
import {
  MotionContextProvider,
  notifyMotionAdapters,
  resolveEffectiveMotionMode,
  type MotionRuntimeState,
} from '@/design-system/motion';
import { isTauriRuntime, type EffectsStateDto } from '@/shared/ipc';
import { sharedWebGLGlassEngine } from '@/shared/rendering';
import {
  EFFECTS_BROADCAST_CHANNEL,
  EFFECTS_MIRROR_STORAGE_KEY,
  useEffectsStore,
  useThemeStore,
  type EffectsBroadcastMessage,
} from '@/stores';

/**
 * Synchronizes Rust persisted icon/effects preferences, visibility pause policy,
 * and theme/accessibility signals into the global `IconConfigProvider`.
 */
export function EffectsProvider({ children }: PropsWithChildren): ReactElement {
  const motionMode = useEffectsStore((s) => s.motionMode);
  const pageTransitions = useEffectsStore((s) => s.pageTransitions);
  const dataAnimations = useEffectsStore((s) => s.dataAnimations);
  const animatedIcons = useEffectsStore((s) => s.animatedIcons);
  const pauseNonEssentialAnimations = useEffectsStore((s) => s.pauseNonEssentialAnimations);
  const glassIcons = useEffectsStore((s) => s.glassIcons);
  const lowPerformanceMode = useEffectsStore((s) => s.lowPerformanceMode);
  const glassMaterials = useEffectsStore((s) => s.glassMaterials);
  const shaderEffects = useEffectsStore((s) => s.shaderEffects);
  const materialQuality = useEffectsStore((s) => s.materialQuality);
  const dynamicMaterialLighting = useEffectsStore((s) => s.dynamicMaterialLighting);
  const windowVisible = useEffectsStore((s) => s.windowVisible);
  const revision = useEffectsStore((s) => s.revision);
  const [reducedTransparency, setReducedTransparency] = useState<boolean>(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-transparency: reduce)').matches,
  );

  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const resolvedContrast = useThemeStore((s) => s.resolvedContrast);
  const forcedColors = useThemeStore((s) => s.forcedColors);
  const systemReducedMotion = useThemeStore((s) => s.systemReducedMotion);
  const reducedMotionPreference = useThemeStore((s) => s.reducedMotionPreference);
  const resolvedReducedMotion = useThemeStore((s) => s.resolvedReducedMotion);

  useEffect(() => {
    void useEffectsStore.getState().initializeEffects();

    const cleanups: Array<() => void> = [];
    let disposed = false;
    let unlistenTauri: UnlistenFn | undefined;

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mql = window.matchMedia('(prefers-reduced-transparency: reduce)');
      const handleTransparencyChange = (event: MediaQueryListEvent) => {
        setReducedTransparency(event.matches);
      };
      mql.addEventListener('change', handleTransparencyChange);
      cleanups.push(() => mql.removeEventListener('change', handleTransparencyChange));
    }

    if (typeof document !== 'undefined') {
      const handleVisibility = () => {
        useEffectsStore.getState().setWindowVisible(document.visibilityState !== 'hidden');
      };
      document.addEventListener('visibilitychange', handleVisibility);
      cleanups.push(() => document.removeEventListener('visibilitychange', handleVisibility));
    }

    if (isTauriRuntime()) {
      const currentLabel = getCurrentWindow().label;
      void listen<EffectsStateDto>('app:effects-changed', (event) => {
        if (disposed) {
          return;
        }
        useEffectsStore.getState().applyRemoteEffectsState(event.payload, currentLabel);
      })
        .then((fn) => {
          if (disposed) {
            fn();
          } else {
            unlistenTauri = fn;
          }
        })
        .catch(() => {
          // Ignore listener cleanup race during window teardown.
        });
    } else if (typeof window !== 'undefined') {
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const channel = new BroadcastChannel(EFFECTS_BROADCAST_CHANNEL);
          const onMessage = (event: MessageEvent<EffectsBroadcastMessage>) => {
            const msg = event.data;
            if (!msg || msg.senderId === useEffectsStore.getState().senderId) {
              return;
            }
            useEffectsStore.getState().applyRemoteEffectsState(msg.state);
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
        if (event.key !== EFFECTS_MIRROR_STORAGE_KEY || !event.newValue) {
          return;
        }
        try {
          const parsed = JSON.parse(event.newValue) as EffectsStateDto;
          const store = useEffectsStore.getState();
          store.applyRemoteEffectsState({
            ...parsed,
            revision: store.revision + 1,
          });
        } catch {
          // Ignore malformed local mirror value.
        }
      };
      window.addEventListener('storage', onStorage);
      cleanups.push(() => window.removeEventListener('storage', onStorage));
    }

    return () => {
      disposed = true;
      unlistenTauri?.();
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }, []);

  const manualReducedMotion = reducedMotionPreference === 'reduce';
  const effectiveMode = useMemo(
    () =>
      resolveEffectiveMotionMode({
        motionMode,
        systemReducedMotion,
        manualReducedMotion,
        lowPerformanceMode,
      }),
    [motionMode, systemReducedMotion, manualReducedMotion, lowPerformanceMode],
  );

  const motionRuntimeState = useMemo<MotionRuntimeState>(
    () => ({
      motionMode,
      effectiveMode,
      reducedMotion: effectiveMode !== 'full',
      systemReducedMotion,
      manualReducedMotion,
      lowPerformanceMode,
      pageTransitions,
      dataAnimations,
      animatedIcons,
      pauseNonEssentialAnimations,
      windowVisible,
    }),
    [
      motionMode,
      effectiveMode,
      systemReducedMotion,
      manualReducedMotion,
      lowPerformanceMode,
      pageTransitions,
      dataAnimations,
      animatedIcons,
      pauseNonEssentialAnimations,
      windowVisible,
    ],
  );

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.motionPreference = motionMode;
      document.documentElement.dataset.motionMode = effectiveMode;
    }
    notifyMotionAdapters({
      effectiveMode,
      reducedMotion: effectiveMode !== 'full',
      windowVisible,
      lowPerformanceMode,
      pauseNonEssentialAnimations,
      shaderAnimationsEnabled:
        windowVisible && effectiveMode === 'full' && !pauseNonEssentialAnimations,
      revision,
    });
  }, [
    motionMode,
    effectiveMode,
    windowVisible,
    lowPerformanceMode,
    pauseNonEssentialAnimations,
    revision,
  ]);

  const iconRuntimeConfig = useMemo<IconRuntimeConfig>(
    () => ({
      animatedIcons,
      pauseNonEssentialAnimations,
      glassIcons,
      lowPerformanceMode,
      reducedMotion: resolvedReducedMotion || effectiveMode !== 'full',
      highContrast: resolvedContrast === 'high',
      forcedColors,
      windowVisible,
      resolvedTheme,
    }),
    [
      animatedIcons,
      pauseNonEssentialAnimations,
      glassIcons,
      lowPerformanceMode,
      resolvedReducedMotion,
      effectiveMode,
      resolvedContrast,
      forcedColors,
      windowVisible,
      resolvedTheme,
    ],
  );

  const materialEnvironment = useMemo(() => {
    const base = detectMaterialEnvironment(false);
    return {
      ...base,
      prefersReducedTransparency: reducedTransparency,
    };
  }, [reducedTransparency]);

  const materialRuntimeState = useMemo<MaterialRuntimeState>(() => {
    const resolutionInput = {
      qualityMode: materialQuality,
      glassMaterials,
      shaderEffects,
      dynamicMaterialLighting,
      lowPerformanceMode,
      highContrast: resolvedContrast === 'high',
      forcedColors,
      reducedMotion: effectiveMode !== 'full',
      windowVisible,
      pauseNonEssentialAnimations,
      environment: materialEnvironment,
    };
    const resolved = resolveEffectiveMaterialConfig(resolutionInput);
    return {
      ...resolutionInput,
      ...resolved,
    };
  }, [
    materialQuality,
    glassMaterials,
    shaderEffects,
    dynamicMaterialLighting,
    lowPerformanceMode,
    resolvedContrast,
    forcedColors,
    effectiveMode,
    windowVisible,
    pauseNonEssentialAnimations,
    materialEnvironment,
  ]);

  useEffect(() => {
    sharedWebGLGlassEngine.setGlobalPaused(!windowVisible);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.materialPreference = materialQuality;
      document.documentElement.dataset.materialQuality = materialRuntimeState.effectiveQuality;
      document.documentElement.dataset.glassMaterials = String(glassMaterials);
      document.documentElement.dataset.shaderEffects = String(materialRuntimeState.shaderAllowed);
      document.documentElement.dataset.dynamicMaterialLighting = String(
        materialRuntimeState.dynamicLightingEnabled,
      );
    }
    notifyMaterialAdapters({
      effectiveQuality: materialRuntimeState.effectiveQuality,
      shaderAllowed: materialRuntimeState.shaderAllowed,
      dynamicLightingEnabled: materialRuntimeState.dynamicLightingEnabled,
      windowVisible,
      fallbackReason: materialRuntimeState.fallbackReason,
      revision,
    });
  }, [materialQuality, glassMaterials, materialRuntimeState, windowVisible, revision]);

  return (
    <MotionContextProvider value={motionRuntimeState}>
      <MaterialContextProvider value={materialRuntimeState}>
        <IconConfigProvider value={iconRuntimeConfig}>{children}</IconConfigProvider>
      </MaterialContextProvider>
    </MotionContextProvider>
  );
}
