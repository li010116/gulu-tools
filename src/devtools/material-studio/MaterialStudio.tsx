import {
  Camera,
  Copy,
  Download,
  Layers,
  Pin,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Upload,
  Video,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactElement,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  GlassButton,
  GlassIconButton,
  GlassPanel,
  GlassPopover,
  GlassSurface,
  GlassToolbar,
  GlassToolbarSeparator,
} from '@/components/effects';
import { Icon, StatusIcon } from '@/components/icons';
import { MaterialSettingsSection } from '@/components/settings';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { Slider } from '@/components/ui/slider';
import { toastManager } from '@/components/ui/toast';
import {
  GLASS_SHAPES,
  MATERIAL_PRESET_IDS,
  resolveMaterialPreset,
  resolveMaterialSurfacePlan,
  useMaterialPreference,
  type GlassShaderUniforms,
  type GlassShape,
  type MaterialPresetId,
} from '@/design-system/materials';
import {
  BACKDROP_TEXTURE_KINDS,
  buildLocalSampleBackdropSvgUrl,
  renderBackdropToCanvas,
  sharedWebGLGlassEngine,
  type BackdropTextureKind,
  type WebGLTelemetrySnapshot,
} from '@/shared/rendering';
import { useEffectsStore, useThemeStore } from '@/stores';

export interface MaterialStudioProps {
  readonly portalContainer?: HTMLElement | null;
}

const STUDIO_DEBUG_STORAGE_KEY = 'desktop-tools.material-studio.debug-snapshot.v1';
const STAGE_UV_OFFSET: readonly [number, number] = [0.04, 0.14];
const STAGE_UV_SCALE: readonly [number, number] = [0.44, 0.72];

interface StudioDebugSnapshot {
  readonly preset: MaterialPresetId;
  readonly shape: GlassShape;
  readonly borderRadiusPx: number;
  readonly backdropKind: BackdropTextureKind;
  readonly uniforms: GlassShaderUniforms;
}

export function MaterialStudio({ portalContainer }: MaterialStudioProps): ReactElement {
  const { t } = useTranslation(['designSystem', 'settings', 'common']);
  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const resolvedContrast = useThemeStore((s) => s.resolvedContrast);
  const setContrastPreference = useThemeStore((s) => s.setContrastPreference);

  const glassMaterials = useEffectsStore((s) => s.glassMaterials);
  const shaderEffects = useEffectsStore((s) => s.shaderEffects);
  const materialQuality = useEffectsStore((s) => s.materialQuality);
  const dynamicMaterialLighting = useEffectsStore((s) => s.dynamicMaterialLighting);
  const lowPerformanceMode = useEffectsStore((s) => s.lowPerformanceMode);
  const updateEffects = useEffectsStore((s) => s.updateEffects);
  const resetEffects = useEffectsStore((s) => s.resetEffects);

  const runtime = useMaterialPreference();

  const [activePreset, setActivePreset] = useState<MaterialPresetId>('liquid-glass');
  const [shape, setShape] = useState<GlassShape>('rounded-rect');
  const [borderRadiusPx, setBorderRadiusPx] = useState<number>(12);
  const [backdropKind, setBackdropKind] = useState<BackdropTextureKind>('labeled-ui');
  const [uniformEdits, setUniformEdits] = useState<Partial<GlassShaderUniforms>>({});
  const [hasSavedSnapshot, setHasSavedSnapshot] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(window.localStorage.getItem(STUDIO_DEBUG_STORAGE_KEY));
  });

  const [telemetry, setTelemetry] = useState<WebGLTelemetrySnapshot>(() =>
    sharedWebGLGlassEngine.getTelemetry(),
  );
  useEffect(() => {
    return sharedWebGLGlassEngine.subscribeTelemetry(setTelemetry);
  }, []);

  // Controlled backdrop canvas state (passed directly into GLSL Texture Refraction)
  const backdropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [backdropCanvasEl, setBackdropCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const [backdropVersion, setBackdropVersion] = useState(1);
  const [customImageUrl, setCustomImageUrl] = useState<string | null>(null);
  const customImageRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (customImageUrl && customImageUrl.startsWith('blob:')) {
        URL.revokeObjectURL(customImageUrl);
      }
    };
  }, [customImageUrl]);

  const redrawBackdrop = useCallback(() => {
    const canvas = backdropCanvasRef.current;
    if (!canvas) {
      return;
    }
    renderBackdropToCanvas(canvas, backdropKind, resolvedTheme, customImageRef.current);
    setBackdropVersion((v) => v + 1);
  }, [backdropKind, resolvedTheme]);

  useEffect(() => {
    if (backdropKind !== 'image') {
      redrawBackdrop();
      return;
    }
    const src = customImageUrl ?? buildLocalSampleBackdropSvgUrl(resolvedTheme);
    const img = new Image();
    let cancelled = false;
    img.onload = () => {
      if (cancelled) return;
      customImageRef.current = img;
      redrawBackdrop();
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [backdropKind, customImageUrl, redrawBackdrop, resolvedTheme]);

  const setBackdropRef = useCallback((el: HTMLCanvasElement | null) => {
    backdropCanvasRef.current = el;
    setBackdropCanvasEl(el);
  }, []);

  const basePreset = useMemo(
    () => resolveMaterialPreset(activePreset, resolvedTheme),
    [activePreset, resolvedTheme],
  );

  const effectiveUniforms: GlassShaderUniforms = useMemo(
    () => ({
      ...basePreset.activeUniforms,
      ...uniformEdits,
    }),
    [basePreset.activeUniforms, uniformEdits],
  );

  const stagePlan = useMemo(
    () =>
      resolveMaterialSurfacePlan(
        activePreset,
        {
          ...runtime,
          shaderAllowed: runtime.shaderAllowed && !telemetry.simulatedFailure,
          fallbackReason: telemetry.simulatedFailure
            ? 'webgl-context-lost'
            : runtime.fallbackReason,
        },
        Boolean(backdropCanvasEl),
      ),
    [activePreset, backdropCanvasEl, runtime, telemetry.simulatedFailure],
  );

  const handleSelectPreset = (presetId: MaterialPresetId) => {
    const def = resolveMaterialPreset(presetId, resolvedTheme);
    setActivePreset(presetId);
    setShape(def.defaultShape);
    setBorderRadiusPx(def.defaultRadiusPx);
    setUniformEdits({});
  };

  const patchUniform = <K extends keyof GlassShaderUniforms>(
    key: K,
    value: GlassShaderUniforms[K],
  ) => {
    setUniformEdits((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleResetPreset = () => {
    const def = resolveMaterialPreset(activePreset, resolvedTheme);
    setShape(def.defaultShape);
    setBorderRadiusPx(def.defaultRadiusPx);
    setUniformEdits({});
  };

  const buildDebugSnapshot = (): StudioDebugSnapshot => ({
    preset: activePreset,
    shape,
    borderRadiusPx,
    backdropKind,
    uniforms: effectiveUniforms,
  });

  const handleSaveSnapshot = () => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STUDIO_DEBUG_STORAGE_KEY, JSON.stringify(buildDebugSnapshot()));
    setHasSavedSnapshot(true);
    toastManager.add({
      title: t('designSystem:materialStudio.devStorage.savedToast'),
      type: 'success',
    });
  };

  const handleLoadSnapshot = () => {
    if (typeof window === 'undefined') return;
    const raw = window.localStorage.getItem(STUDIO_DEBUG_STORAGE_KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as StudioDebugSnapshot;
      setActivePreset(parsed.preset);
      setShape(parsed.shape);
      setBorderRadiusPx(parsed.borderRadiusPx);
      setBackdropKind(parsed.backdropKind);
      setUniformEdits(parsed.uniforms);
    } catch {
      // Ignore invalid local debug payload.
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(buildDebugSnapshot(), null, 2));
      toastManager.add({
        title: t('designSystem:materialStudio.devStorage.copiedToast'),
        type: 'success',
      });
    } catch {
      // Clipboard may be unavailable in restricted headless contexts.
    }
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(buildDebugSnapshot(), null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `material-preset-${activePreset}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleImageUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCustomImageUrl((prev) => {
      if (prev && prev.startsWith('blob:')) {
        URL.revokeObjectURL(prev);
      }
      return url;
    });
    setBackdropKind('image');
  };

  const backdropKey = `studio-${backdropKind}-${resolvedTheme}-${customImageUrl ?? 'builtin'}`;
  const settingsValue = {
    glassMaterials,
    shaderEffects,
    materialQuality,
    dynamicMaterialLighting,
    lowPerformanceMode,
  };

  const isTintDefault = uniformEdits.uTintRgb === undefined;
  const themeDefaultTint = basePreset.activeUniforms.uTintRgb;
  const cobaltTint: readonly [number, number, number] =
    resolvedTheme === 'dark' ? [0.1, 0.17, 0.34] : [0.88, 0.93, 1.0];
  const tealTint: readonly [number, number, number] =
    resolvedTheme === 'dark' ? [0.08, 0.24, 0.26] : [0.87, 0.97, 0.96];

  return (
    <div className="space-y-(--dt-space-section)">
      {/* Header & Technical Boundary Notice */}
      <Panel
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() => setContrastPreference(resolvedContrast === 'high' ? 'normal' : 'high')}
              size="xs"
              variant={resolvedContrast === 'high' ? 'default' : 'outline'}
            >
              {t('designSystem:controls.contrastHigh')}
            </Button>
            <Button
              data-testid="simulate-webgl-failure-btn"
              onClick={() =>
                sharedWebGLGlassEngine.setSimulatedFailure(!telemetry.simulatedFailure)
              }
              size="xs"
              variant={telemetry.simulatedFailure ? 'destructive' : 'outline'}
            >
              {telemetry.simulatedFailure
                ? t('designSystem:materialStudio.restoreWebgl')
                : t('designSystem:materialStudio.simulateFailure')}
            </Button>
          </div>
        }
        title={
          <span className="inline-flex items-center gap-2">
            <Icon icon={Sparkles} size="sm" tone="primary" />
            <span>{t('designSystem:materialStudio.title')}</span>
          </span>
        }
      >
        <div className="space-y-3">
          <p className="text-(--dt-font-size-body) text-muted-foreground">
            {t('designSystem:materialStudio.description')}
          </p>
          <div className="flex items-start gap-2 rounded-md border border-(--dt-status-info)/30 bg-(--dt-status-info-soft) px-3 py-2 text-(--dt-font-size-caption) text-foreground">
            <Icon className="mt-0.5 shrink-0" icon={ShieldAlert} size="sm" tone="info" />
            <span>{t('designSystem:materialStudio.boundaryNote')}</span>
          </div>
        </div>
      </Panel>

      {/* Global Material Settings Section */}
      <MaterialSettingsSection
        onChange={(patch) => void updateEffects(patch)}
        onReset={() => void resetEffects()}
        value={settingsValue}
      />

      {/* Preset Selector & Backdrop Controls */}
      <Panel title={t('designSystem:materialStudio.presets.title')}>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {MATERIAL_PRESET_IDS.map((presetId) => (
              <Button
                aria-pressed={activePreset === presetId}
                data-preset-option={presetId}
                key={presetId}
                onClick={() => handleSelectPreset(presetId)}
                size="xs"
                variant={activePreset === presetId ? 'default' : 'outline'}
              >
                {t(`designSystem:materialStudio.presets.${presetId}`)}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border/60 pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-(--dt-font-size-caption) font-medium text-muted-foreground">
                {t('designSystem:materialStudio.shapes.label')}:
              </span>
              {GLASS_SHAPES.map((s) => (
                <Button
                  aria-pressed={shape === s}
                  data-shape-option={s}
                  key={s}
                  onClick={() => setShape(s)}
                  size="xs"
                  variant={shape === s ? 'default' : 'outline'}
                >
                  {t(`designSystem:materialStudio.shapes.${s}`)}
                </Button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-(--dt-font-size-caption) font-medium text-muted-foreground">
                {t('designSystem:materialStudio.backdrops.label')}:
              </span>
              {BACKDROP_TEXTURE_KINDS.map((kind) => (
                <Button
                  aria-pressed={backdropKind === kind}
                  data-backdrop-option={kind}
                  key={kind}
                  onClick={() => setBackdropKind(kind)}
                  size="xs"
                  variant={backdropKind === kind ? 'default' : 'outline'}
                >
                  {t(`designSystem:materialStudio.backdrops.${kind}`)}
                </Button>
              ))}
              <input
                accept="image/*"
                className="hidden"
                onChange={handleImageUpload}
                ref={fileInputRef}
                type="file"
              />
              <Button onClick={() => fileInputRef.current?.click()} size="xs" variant="secondary">
                <Icon icon={Upload} size="xs" />
                {t('designSystem:materialStudio.backdrops.uploadImage')}
              </Button>
            </div>
          </div>
        </div>
      </Panel>

      {/* Interactive Refraction Stage + Parameter Sliders */}
      <div className="grid grid-cols-1 gap-(--dt-space-panel) xl:grid-cols-12">
        <Panel
          actions={
            <Badge
              data-testid="studio-render-path-badge"
              variant={stagePlan.renderPath === 'shader' ? 'info' : 'secondary'}
            >
              {t(`designSystem:materialStudio.telemetry.paths.${stagePlan.renderPath}`)}
            </Badge>
          }
          className="xl:col-span-7"
          title={t('designSystem:materialStudio.stage.title')}
        >
          <div className="space-y-4">
            <div className="relative h-72 w-full overflow-hidden rounded-lg border border-border/80">
              <canvas
                className="absolute inset-0 size-full object-cover"
                height={288}
                ref={setBackdropRef}
                width={720}
              />

              <div className="relative z-10 grid h-full grid-cols-1 gap-4 p-5 sm:grid-cols-2">
                <GlassSurface
                  backdropCanvas={backdropCanvasEl}
                  backdropKey={backdropKey}
                  backdropUvOffset={STAGE_UV_OFFSET}
                  backdropUvScale={STAGE_UV_SCALE}
                  backdropVersion={backdropVersion}
                  borderRadiusPx={borderRadiusPx}
                  className="flex h-full flex-col justify-between p-4"
                  data-testid="studio-primary-glass-surface"
                  preset={activePreset}
                  shape={shape}
                  theme={resolvedTheme}
                  uniformsOverride={effectiveUniforms}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-(--dt-font-size-body) text-foreground">
                        {t('designSystem:materialStudio.stage.glslCardTitle')}
                      </span>
                      <Badge variant="info">
                        {t(`designSystem:materialStudio.presets.${stagePlan.resolvedPresetId}`)}
                      </Badge>
                    </div>
                    <p className="text-(--dt-font-size-caption) text-muted-foreground">
                      {t('designSystem:materialStudio.stage.glslCardSubtitle')}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-3">
                    <StatusIcon
                      label={t('designSystem:materialStudio.stage.sampleStatus')}
                      showLabel
                      size="sm"
                      status="connected"
                    />
                    <GlassButton size="xs">
                      {t('designSystem:materialStudio.components.glassBtnLabel')}
                    </GlassButton>
                  </div>
                </GlassSurface>

                <GlassSurface
                  borderRadiusPx={borderRadiusPx}
                  className="flex h-full flex-col justify-between p-4"
                  data-testid="studio-css-reference-surface"
                  preset="frosted"
                  shape={shape}
                  theme={resolvedTheme}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-(--dt-font-size-body) text-foreground">
                        {t('designSystem:materialStudio.stage.cssCardTitle')}
                      </span>
                      <Badge variant="secondary">CSS</Badge>
                    </div>
                    <p className="text-(--dt-font-size-caption) text-muted-foreground">
                      {t('designSystem:materialStudio.stage.cssCardSubtitle')}
                    </p>
                  </div>
                  <div className="font-mono text-(--dt-font-size-caption) text-muted-foreground">
                    backdrop-filter: blur(var(--dt-frosted-blur))
                  </div>
                </GlassSurface>
              </div>
            </div>

            {/* Reusable Glass Components over controlled backdrop */}
            <div className="space-y-3 rounded-lg border border-border/80 bg-(--dt-surface-subtle) p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-(--dt-font-size-body) text-foreground">
                    {t('designSystem:materialStudio.components.title')}
                  </div>
                  <div className="text-(--dt-font-size-caption) text-muted-foreground">
                    {t('designSystem:materialStudio.components.description')}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <GlassToolbar
                  backdropCanvas={backdropCanvasEl}
                  backdropKey={backdropKey}
                  backdropVersion={backdropVersion}
                  statusSlot={
                    <StatusIcon
                      label={t('designSystem:materialStudio.components.toolbarReady')}
                      showLabel
                      size="xs"
                      status="idle"
                    />
                  }
                  theme={resolvedTheme}
                >
                  <GlassIconButton
                    icon={<Icon icon={Camera} size="sm" />}
                    label={t('designSystem:materialStudio.components.toolbarCapture')}
                    portalContainer={portalContainer}
                  />
                  <GlassIconButton
                    icon={<Icon icon={Video} size="sm" />}
                    label={t('designSystem:materialStudio.components.toolbarRecord')}
                    portalContainer={portalContainer}
                  />
                  <GlassToolbarSeparator />
                  <GlassIconButton
                    icon={<Icon icon={Pin} size="sm" />}
                    label={t('designSystem:materialStudio.components.toolbarPin')}
                    portalContainer={portalContainer}
                  />
                </GlassToolbar>

                <GlassPopover
                  portalContainer={portalContainer}
                  preset="frosted"
                  trigger={
                    <GlassButton size="sm" variant="outline">
                      <Icon icon={Layers} size="xs" />
                      {t('designSystem:materialStudio.components.popoverTrigger')}
                    </GlassButton>
                  }
                >
                  <div className="max-w-60 text-(--dt-font-size-caption) text-foreground">
                    {t('designSystem:materialStudio.components.popoverBody')}
                  </div>
                </GlassPopover>
              </div>

              <GlassPanel
                backdropCanvas={backdropCanvasEl}
                backdropKey={backdropKey}
                backdropVersion={backdropVersion}
                className="max-w-md"
                preset="acrylic"
                theme={resolvedTheme}
                title={t('designSystem:materialStudio.components.panelTitle')}
              >
                <p className="text-(--dt-font-size-caption) text-muted-foreground">
                  {t('designSystem:materialStudio.components.panelBody')}
                </p>
              </GlassPanel>
            </div>
          </div>
        </Panel>

        {/* Live Optical & Shader Sliders */}
        <Panel className="xl:col-span-5" title={t('designSystem:materialStudio.params.title')}>
          <div className="space-y-3.5">
            {(
              [
                ['uRefractionStrength', 0, 0.045, 0.001, 'refractionStrength', 3],
                ['uIOR', 1.0, 1.65, 0.01, 'ior', 2],
                ['uDistortionStrength', 0, 2.2, 0.05, 'distortionStrength', 2],
                ['uGlassDepth', 4, 42, 1, 'glassDepth', 0],
                ['uBlurRadius', 0, 32, 1, 'blurRadius', 0],
                ['uFresnelStrength', 0, 1.4, 0.05, 'fresnelStrength', 2],
                ['uChromaticAberration', 0, 0.005, 0.0002, 'chromaticAberration', 4],
                ['uEdgeHighlightPx', 0.5, 4.0, 0.25, 'edgeHighlightPx', 2],
                ['uSpecularStrength', 0, 1.0, 0.02, 'specularStrength', 2],
                ['uRoughness', 0.05, 0.9, 0.05, 'roughness', 2],
                ['uTintOpacity', 0.1, 0.95, 0.02, 'tintOpacity', 2],
                ['uNoiseGrain', 0, 0.04, 0.002, 'noiseGrain', 3],
              ] as const
            ).map(([uniformKey, min, max, step, i18nKey, digits]) => {
              const current = effectiveUniforms[uniformKey];
              return (
                <div className="space-y-1" key={uniformKey}>
                  <div className="flex items-center justify-between text-(--dt-font-size-caption)">
                    <span className="text-muted-foreground">
                      {t(`designSystem:materialStudio.params.${i18nKey}`)}
                    </span>
                    <span className="dt-tabular font-mono text-foreground">
                      {current.toFixed(digits)}
                    </span>
                  </div>
                  <Slider
                    aria-label={t(`designSystem:materialStudio.params.${i18nKey}`)}
                    max={max}
                    min={min}
                    onValueChange={(next) => {
                      const val = Array.isArray(next) ? next[0] : next;
                      if (typeof val === 'number') {
                        patchUniform(uniformKey, val);
                      }
                    }}
                    step={step}
                    value={current}
                  />
                </div>
              );
            })}

            <div className="space-y-1">
              <div className="flex items-center justify-between text-(--dt-font-size-caption)">
                <span className="text-muted-foreground">
                  {t('designSystem:materialStudio.params.borderRadiusPx')}
                </span>
                <span className="dt-tabular font-mono text-foreground">{borderRadiusPx}px</span>
              </div>
              <Slider
                aria-label={t('designSystem:materialStudio.params.borderRadiusPx')}
                max={32}
                min={0}
                onValueChange={(next) => {
                  const val = Array.isArray(next) ? next[0] : next;
                  if (typeof val === 'number') {
                    setBorderRadiusPx(val);
                  }
                }}
                step={1}
                value={borderRadiusPx}
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2">
              <span className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('designSystem:materialStudio.params.tintColorLabel')}:
              </span>
              <Button
                onClick={() => patchUniform('uTintRgb', themeDefaultTint)}
                size="xs"
                variant={isTintDefault ? 'default' : 'outline'}
              >
                {t('designSystem:materialStudio.params.tintAuto')}
              </Button>
              <Button
                onClick={() => patchUniform('uTintRgb', cobaltTint)}
                size="xs"
                variant={
                  !isTintDefault && effectiveUniforms.uTintRgb === cobaltTint
                    ? 'default'
                    : 'outline'
                }
              >
                {t('designSystem:materialStudio.params.tintCobalt')}
              </Button>
              <Button
                onClick={() => patchUniform('uTintRgb', tealTint)}
                size="xs"
                variant={
                  !isTintDefault && effectiveUniforms.uTintRgb === tealTint ? 'default' : 'outline'
                }
              >
                {t('designSystem:materialStudio.params.tintTeal')}
              </Button>
            </div>
          </div>
        </Panel>
      </div>

      {/* Live WebGL Telemetry + Developer Parameter Management */}
      <div className="grid grid-cols-1 gap-(--dt-space-panel) lg:grid-cols-2">
        <Panel title={t('designSystem:materialStudio.telemetry.title')}>
          <div className="space-y-3">
            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('designSystem:materialStudio.telemetry.disclaimer')}
            </p>
            <dl className="dt-tabular grid grid-cols-2 gap-2 text-(--dt-font-size-caption) sm:grid-cols-3">
              <div className="rounded border border-border/70 bg-(--dt-surface-subtle) px-2.5 py-2">
                <dt className="text-muted-foreground">
                  {t('designSystem:materialStudio.telemetry.renderPath')}
                </dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {t(`designSystem:materialStudio.telemetry.paths.${stagePlan.renderPath}`)}
                </dd>
              </div>
              <div className="rounded border border-border/70 bg-(--dt-surface-subtle) px-2.5 py-2">
                <dt className="text-muted-foreground">
                  {t('designSystem:materialStudio.telemetry.webglSupport')}
                </dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {telemetry.webglSupported && !telemetry.contextLost
                    ? t('designSystem:materialStudio.telemetry.supported')
                    : t('designSystem:materialStudio.telemetry.unavailable')}
                </dd>
              </div>
              <div className="rounded border border-border/70 bg-(--dt-surface-subtle) px-2.5 py-2">
                <dt className="text-muted-foreground">
                  {t('designSystem:materialStudio.telemetry.quality')}
                </dt>
                <dd className="mt-0.5 font-mono text-foreground">{runtime.effectiveQuality}</dd>
              </div>
              <div className="rounded border border-border/70 bg-(--dt-surface-subtle) px-2.5 py-2">
                <dt className="text-muted-foreground">
                  {t('designSystem:materialStudio.telemetry.frameTime')}
                </dt>
                <dd className="mt-0.5 font-mono text-foreground">{telemetry.lastFrameTimeMs} ms</dd>
              </div>
              <div className="rounded border border-border/70 bg-(--dt-surface-subtle) px-2.5 py-2">
                <dt className="text-muted-foreground">
                  {t('designSystem:materialStudio.telemetry.fps')}
                </dt>
                <dd className="mt-0.5 font-mono text-foreground">{telemetry.fps}</dd>
              </div>
              <div className="rounded border border-border/70 bg-(--dt-surface-subtle) px-2.5 py-2">
                <dt className="text-muted-foreground">
                  {t('designSystem:materialStudio.telemetry.contexts')}
                </dt>
                <dd className="mt-0.5 font-mono text-foreground">{telemetry.activeContextCount}</dd>
              </div>
              <div className="rounded border border-border/70 bg-(--dt-surface-subtle) px-2.5 py-2">
                <dt className="text-muted-foreground">
                  {t('designSystem:materialStudio.telemetry.textures')}
                </dt>
                <dd className="mt-0.5 font-mono text-foreground">{telemetry.activeTextureCount}</dd>
              </div>
              <div className="rounded border border-border/70 bg-(--dt-surface-subtle) px-2.5 py-2">
                <dt className="text-muted-foreground">
                  {t('designSystem:materialStudio.telemetry.resolution')}
                </dt>
                <dd className="mt-0.5 font-mono text-foreground">{telemetry.currentResolution}</dd>
              </div>
              <div className="rounded border border-border/70 bg-(--dt-surface-subtle) px-2.5 py-2">
                <dt className="text-muted-foreground">
                  {t('designSystem:materialStudio.telemetry.pausedState')}
                </dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {telemetry.paused
                    ? t('designSystem:materialStudio.telemetry.paused')
                    : t('designSystem:materialStudio.telemetry.active')}
                </dd>
              </div>
            </dl>
            <div className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('designSystem:materialStudio.telemetry.fallbackReason')}:{' '}
              <span className="font-mono text-foreground">{stagePlan.fallbackReason}</span>
            </div>
          </div>
        </Panel>

        <Panel title={t('designSystem:materialStudio.devStorage.title')}>
          <div className="flex flex-wrap gap-2">
            <Button onClick={handleResetPreset} size="xs" variant="outline">
              <Icon icon={RotateCcw} size="xs" />
              {t('designSystem:materialStudio.devStorage.resetPreset')}
            </Button>
            <Button onClick={handleSaveSnapshot} size="xs" variant="secondary">
              <Icon icon={Save} size="xs" />
              {t('designSystem:materialStudio.devStorage.saveSnapshot')}
            </Button>
            {hasSavedSnapshot ? (
              <Button onClick={handleLoadSnapshot} size="xs" variant="outline">
                {t('designSystem:materialStudio.devStorage.loadSnapshot')}
              </Button>
            ) : null}
            <Button onClick={() => void handleCopyJson()} size="xs" variant="outline">
              <Icon icon={Copy} size="xs" />
              {t('designSystem:materialStudio.devStorage.copyJson')}
            </Button>
            <Button onClick={handleExportJson} size="xs" variant="outline">
              <Icon icon={Download} size="xs" />
              {t('designSystem:materialStudio.devStorage.exportJson')}
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  );
}
