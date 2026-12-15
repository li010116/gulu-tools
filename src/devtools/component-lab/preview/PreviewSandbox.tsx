import { createInstance, type i18n as I18nInstance } from 'i18next';
import { MotionConfig } from 'motion/react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from 'react';
import { I18nextProvider, initReactI18next, useTranslation } from 'react-i18next';
import { IconConfigProvider } from '@/components/icons';
import {
  MATERIAL_QUALITY_BUDGETS,
  MaterialContext,
  useMaterialPreference,
  type MaterialRuntimeState,
} from '@/design-system/materials';
import {
  MotionContext,
  useMotionPreference,
  type MotionRuntimeState,
} from '@/design-system/motion';
import {
  CORE_NAMESPACES,
  DEFAULT_NAMESPACE,
  FALLBACK_LOCALE,
  I18N_NAMESPACES,
  ensureLocaleNamespaces,
  i18n as globalI18n,
  type SupportedLocale,
} from '@/i18n';
import { INITIAL_CORE_RESOURCES } from '@/i18n/loader';
import { buildLocalSampleBackdropSvgUrl } from '@/shared/rendering';
import { cn } from '@/shared/utils/cn';
import { useDensityStore, useThemeStore, useWindowStore } from '@/stores';
import type {
  LabBackgroundKind,
  SandboxDensityMode,
  SandboxLocaleMode,
  SandboxMaterialMode,
  SandboxMotionMode,
  SandboxThemeMode,
  ViewportPreset,
} from '../registry/labTypes';
import { toPseudoLocalizedText } from './pseudoLocalization';

function createSandboxI18n(lng: SupportedLocale, pseudo: boolean): I18nInstance {
  const instance = createInstance();
  void instance
    .use(initReactI18next)
    .use({
      type: 'postProcessor',
      name: 'pseudo',
      process(value: string) {
        return toPseudoLocalizedText(value);
      },
    })
    .init({
      resources: {
        'en-US': { ...INITIAL_CORE_RESOURCES['en-US'] },
        'zh-CN': { ...INITIAL_CORE_RESOURCES['zh-CN'] },
      },
      lng,
      fallbackLng: FALLBACK_LOCALE,
      defaultNS: DEFAULT_NAMESPACE,
      ns: [...CORE_NAMESPACES],
      postProcess: pseudo ? ['pseudo'] : false,
      interpolation: { escapeValue: false },
      returnNull: false,
      react: { useSuspense: false },
    });
  return instance;
}

const VIEWPORT_DIMENSIONS: Readonly<
  Record<Exclude<ViewportPreset, 'auto' | 'custom'>, { readonly w: number; readonly h: number }>
> = {
  '800x600': { w: 800, h: 600 },
  '1024x768': { w: 1024, h: 768 },
  '1280x800': { w: 1280, h: 800 },
  '1440x900': { w: 1440, h: 900 },
  '1920x1080': { w: 1920, h: 1080 },
};

export interface PreviewSandboxProps {
  readonly sandboxTheme: SandboxThemeMode;
  readonly sandboxDensity: SandboxDensityMode;
  readonly sandboxLocale: SandboxLocaleMode;
  readonly sandboxMotion: SandboxMotionMode;
  readonly sandboxMaterial: SandboxMaterialMode;
  readonly viewportPreset: ViewportPreset;
  readonly customWidth: number;
  readonly customHeight: number;
  readonly backgroundKind: LabBackgroundKind;
  readonly showBoundaries: boolean;
  readonly showGrid: boolean;
  readonly remountKey: number;
  readonly fullscreen?: boolean;
  readonly children: (portalContainer: HTMLElement | null) => ReactNode;
  readonly className?: string;
}

export function PreviewSandbox({
  sandboxTheme,
  sandboxDensity,
  sandboxLocale,
  sandboxMotion,
  sandboxMaterial,
  viewportPreset,
  customWidth,
  customHeight,
  backgroundKind,
  showBoundaries,
  showGrid,
  remountKey,
  fullscreen = false,
  children,
  className,
}: PreviewSandboxProps): ReactElement {
  const { t } = useTranslation('componentLab');
  const globalResolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const globalContrast = useThemeStore((s) => s.resolvedContrast);
  const globalDensity = useDensityStore((s) => s.mode);
  const globalMotion = useMotionPreference();
  const globalMaterial = useMaterialPreference();
  const monitors = useWindowStore((s) => s.monitors);

  const [portalEl, setPortalEl] = useState<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [measuredFrame, setMeasuredFrame] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [windowDims, setWindowDims] = useState<{ w: number; h: number; dpr: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
    dpr: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
  });

  const [sandboxI18n, setSandboxI18n] = useState<I18nInstance>(() =>
    createSandboxI18n(
      (globalI18n.language as SupportedLocale) || FALLBACK_LOCALE,
      sandboxLocale === 'pseudo',
    ),
  );
  const [localeRevision, setLocaleRevision] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const isPseudo = sandboxLocale === 'pseudo';
    const targetLocale: SupportedLocale =
      sandboxLocale === 'inherit'
        ? (globalI18n.language as SupportedLocale) || FALLBACK_LOCALE
        : isPseudo
          ? 'en-US'
          : sandboxLocale;

    const syncLocale = async () => {
      const nextInstance = createSandboxI18n(targetLocale, isPseudo);
      await ensureLocaleNamespaces(nextInstance, targetLocale, I18N_NAMESPACES);
      if (cancelled) return;
      setSandboxI18n(nextInstance);
      setLocaleRevision((r) => r + 1);
    };

    void syncLocale();
    return () => {
      cancelled = true;
    };
  }, [sandboxLocale]);

  useEffect(() => {
    const updateWindowMetrics = () => {
      setWindowDims({
        w: window.innerWidth,
        h: window.innerHeight,
        dpr: window.devicePixelRatio || 1,
      });
    };
    window.addEventListener('resize', updateWindowMetrics);
    return () => window.removeEventListener('resize', updateWindowMetrics);
  }, []);

  useEffect(() => {
    const el = frameRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) {
        setMeasuredFrame({
          w: Math.round(rect.width),
          h: Math.round(rect.height),
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const effectiveTheme =
    sandboxTheme === 'inherit' ? globalResolvedTheme : sandboxTheme === 'dark' ? 'dark' : 'light';

  const effectiveContrast =
    sandboxTheme === 'high-contrast'
      ? 'high'
      : sandboxTheme === 'inherit'
        ? globalContrast
        : 'normal';

  const effectiveDensity = sandboxDensity === 'inherit' ? globalDensity : sandboxDensity;

  const effectiveMotionState: MotionRuntimeState = useMemo(() => {
    if (sandboxMotion === 'inherit') return globalMotion;
    const reduced = sandboxMotion === 'reduced' || sandboxMotion === 'off';
    return {
      ...globalMotion,
      motionMode: sandboxMotion,
      manualReducedMotion: reduced,
      effectiveMode: sandboxMotion,
      reducedMotion: reduced,
      animatedIcons: sandboxMotion !== 'off',
      pageTransitions: sandboxMotion === 'full',
      dataAnimations: sandboxMotion !== 'off',
    };
  }, [globalMotion, sandboxMotion]);

  const effectiveMaterialState: MaterialRuntimeState = useMemo(() => {
    if (sandboxMaterial === 'inherit') {
      if (effectiveContrast === 'high' && globalMaterial.effectiveQuality !== 'off') {
        return {
          ...globalMaterial,
          highContrast: true,
          effectiveQuality: 'off',
          shaderAllowed: false,
          dynamicLightingEnabled: false,
          budget: MATERIAL_QUALITY_BUDGETS.off,
          fallbackReason: 'high-contrast',
        };
      }
      return globalMaterial;
    }

    if (sandboxMaterial === 'solid' || effectiveContrast === 'high') {
      return {
        ...globalMaterial,
        glassMaterials: false,
        shaderEffects: false,
        highContrast: effectiveContrast === 'high',
        qualityMode: 'off',
        effectiveQuality: 'off',
        budget: MATERIAL_QUALITY_BUDGETS.off,
        shaderAllowed: false,
        dynamicLightingEnabled: false,
        fallbackReason: effectiveContrast === 'high' ? 'high-contrast' : 'glass-disabled',
      };
    }

    if (sandboxMaterial === 'css-glass') {
      return {
        ...globalMaterial,
        glassMaterials: true,
        shaderEffects: false,
        qualityMode: 'low',
        effectiveQuality: 'low',
        budget: MATERIAL_QUALITY_BUDGETS.low,
        shaderAllowed: false,
        dynamicLightingEnabled: false,
        fallbackReason: 'shader-disabled',
      };
    }

    return {
      ...globalMaterial,
      glassMaterials: true,
      shaderEffects: true,
      qualityMode: 'high',
      effectiveQuality: 'high',
      budget: MATERIAL_QUALITY_BUDGETS.high,
      shaderAllowed: globalMaterial.environment.webglSupported,
      dynamicLightingEnabled: globalMaterial.environment.webglSupported,
      fallbackReason: globalMaterial.environment.webglSupported ? 'none' : 'webgl-unavailable',
    };
  }, [effectiveContrast, globalMaterial, sandboxMaterial]);

  const localBackdropUrl = useMemo(
    () => buildLocalSampleBackdropSvgUrl(effectiveTheme),
    [effectiveTheme],
  );

  const backgroundStyle = useMemo<CSSProperties>(() => {
    switch (backgroundKind) {
      case 'solid':
        return { backgroundColor: 'var(--dt-surface-base)' };
      case 'grid':
        return {
          backgroundColor: 'var(--dt-surface-canvas)',
          backgroundImage:
            'linear-gradient(to right, color-mix(in oklab, var(--dt-border-default) 55%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklab, var(--dt-border-default) 55%, transparent) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        };
      case 'checkerboard':
        return {
          backgroundColor: 'var(--dt-surface-canvas)',
          backgroundImage:
            'conic-gradient(color-mix(in oklab, var(--dt-border-default) 45%, transparent) 90deg, transparent 90deg 180deg, color-mix(in oklab, var(--dt-border-default) 45%, transparent) 180deg 270deg, transparent 270deg)',
          backgroundSize: '16px 16px',
        };
      case 'gradient':
        return {
          backgroundImage:
            effectiveTheme === 'dark'
              ? 'radial-gradient(circle at 20% 20%, oklch(0.32 0.08 248 / 55%), transparent 55%), radial-gradient(circle at 80% 80%, oklch(0.32 0.07 190 / 45%), transparent 55%), linear-gradient(135deg, oklch(0.16 0.01 255), oklch(0.13 0.015 260))'
              : 'radial-gradient(circle at 20% 20%, oklch(0.88 0.06 248 / 55%), transparent 55%), radial-gradient(circle at 80% 80%, oklch(0.9 0.05 190 / 45%), transparent 55%), linear-gradient(135deg, oklch(0.98 0.004 250), oklch(0.94 0.008 250))',
        };
      case 'local-image':
        return {
          backgroundImage: `url("${localBackdropUrl}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        };
      default:
        return { backgroundColor: 'var(--dt-surface-canvas)' };
    }
  }, [backgroundKind, effectiveTheme, localBackdropUrl]);

  const viewportSizeStyle = useMemo<CSSProperties>(() => {
    if (viewportPreset === 'auto') {
      return { width: '100%', minHeight: fullscreen ? '64vh' : '320px' };
    }
    const dim =
      viewportPreset === 'custom'
        ? { w: customWidth, h: customHeight }
        : VIEWPORT_DIMENSIONS[viewportPreset];
    return {
      width: `${dim.w}px`,
      minHeight: `${dim.h}px`,
      maxWidth: 'none',
    };
  }, [customHeight, customWidth, fullscreen, viewportPreset]);

  const currentMonitor = monitors.find((m) => m.isCurrent) ?? monitors[0];

  const innerContent = (
    <div
      key={`${remountKey}-${localeRevision}`}
      ref={(node) => {
        setPortalEl(node);
        frameRef.current = node;
      }}
      className={cn(
        'relative rounded-lg border border-(--dt-border-default) p-(--dt-space-page) text-foreground transition-colors duration-(--dt-duration-fast)',
        effectiveTheme === 'dark' ? 'dark' : '',
        showBoundaries &&
          '[&_[data-slot]]:outline [&_[data-slot]]:outline-1 [&_[data-slot]]:outline-dashed [&_[data-slot]]:outline-(--dt-brand-primary)/60',
        className,
      )}
      data-contrast={effectiveContrast}
      data-density={effectiveDensity}
      data-lab-sandbox="true"
      data-reduced-motion={effectiveMotionState.reducedMotion ? 'true' : 'false'}
      data-theme={effectiveTheme}
      style={{
        ...backgroundStyle,
        ...viewportSizeStyle,
        colorScheme: effectiveTheme,
      }}
    >
      {showGrid ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 opacity-45"
          style={{
            backgroundImage:
              'linear-gradient(to right, oklch(0.6 0.16 248 / 18%) 1px, transparent 1px), linear-gradient(to bottom, oklch(0.6 0.16 248 / 18%) 1px, transparent 1px)',
            backgroundSize: '8px 8px',
          }}
        />
      ) : null}

      <div className="relative z-1">{children(portalEl)}</div>
    </div>
  );

  const wrappedProviders = (
    <MotionContext.Provider value={effectiveMotionState}>
      <MotionConfig reducedMotion={effectiveMotionState.reducedMotion ? 'always' : 'never'}>
        <MaterialContext.Provider value={effectiveMaterialState}>
          <IconConfigProvider
            value={{
              animatedIcons: effectiveMotionState.animatedIcons,
              pauseNonEssentialAnimations: effectiveMotionState.pauseNonEssentialAnimations,
              glassIcons: effectiveMaterialState.glassMaterials,
              lowPerformanceMode: effectiveMaterialState.lowPerformanceMode,
              reducedMotion: effectiveMotionState.reducedMotion,
              highContrast: effectiveMaterialState.highContrast,
              forcedColors: effectiveMaterialState.forcedColors,
              windowVisible: effectiveMaterialState.windowVisible,
              resolvedTheme: effectiveTheme,
            }}
          >
            {sandboxLocale === 'inherit' ? (
              innerContent
            ) : (
              <I18nextProvider i18n={sandboxI18n}>{innerContent}</I18nextProvider>
            )}
          </IconConfigProvider>
        </MaterialContext.Provider>
      </MotionConfig>
    </MotionContext.Provider>
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-auto rounded-xl border border-(--dt-border-subtle) bg-(--dt-surface-subtle)/60 p-3">
        {wrappedProviders}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground tabular-nums">
        <div className="flex flex-wrap items-center gap-3">
          <span>
            {t('sandbox.previewContainer')}: {measuredFrame.w} × {measuredFrame.h}px
          </span>
          <span>
            {t('sandbox.windowSize')}: {windowDims.w} × {windowDims.h}px
          </span>
          <span>DPR: {windowDims.dpr.toFixed(2)}</span>
          {currentMonitor ? (
            <span>
              {t('sandbox.monitorScale')}: {Math.round(currentMonitor.scaleFactor * 100)}% (
              {currentMonitor.name})
            </span>
          ) : null}
        </div>
        <span className="text-muted-foreground/85">{t('sandbox.isolationHint')}</span>
      </div>
    </div>
  );
}
