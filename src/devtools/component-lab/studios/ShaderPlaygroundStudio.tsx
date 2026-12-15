import { AlertTriangle, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { GlassSurface } from '@/components/effects';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Textarea } from '@/components/ui/textarea';
import {
  GLASS_SHAPES,
  LIQUID_GLASS_FRAGMENT_SHADER,
  MATERIAL_PRESET_IDS,
  resolveMaterialPreset,
  type GlassShaderUniforms,
  type GlassShape,
  type MaterialPresetId,
} from '@/design-system/materials';
import {
  renderBackdropToCanvas,
  sharedWebGLGlassEngine,
  type WebGLTelemetrySnapshot,
} from '@/shared/rendering';
import { useThemeStore } from '@/stores';
import { MAX_SHADER_SOURCE_CHARS, validateCustomFragmentShader } from './shaderValidation';

export function ShaderPlaygroundStudio(): ReactElement {
  const { t } = useTranslation('componentLab');
  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);

  const [presetId, setPresetId] = useState<MaterialPresetId>('liquid-glass');
  const [shape, setShape] = useState<GlassShape>('rounded-rect');
  const [borderRadiusPx, setBorderRadiusPx] = useState(14);
  const [paused, setPaused] = useState(false);

  const initialUniforms = useMemo(
    () => resolveMaterialPreset('liquid-glass', resolvedTheme).uniforms[resolvedTheme],
    [resolvedTheme],
  );
  const [uniforms, setUniforms] = useState<GlassShaderUniforms>(initialUniforms);

  const [telemetry, setTelemetry] = useState<WebGLTelemetrySnapshot>(() =>
    sharedWebGLGlassEngine.getTelemetry(),
  );

  const [shaderDraft, setShaderDraft] = useState<string>(LIQUID_GLASS_FRAGMENT_SHADER);
  const [compileStatus, setCompileStatus] = useState<'valid' | 'error'>('valid');
  const [compileMessage, setCompileMessage] = useState<string | null>(null);

  const backdropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [backdropCanvasEl, setBackdropCanvasEl] = useState<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = backdropCanvasRef.current;
    if (!canvas) return;
    canvas.width = 720;
    canvas.height = 300;
    renderBackdropToCanvas(canvas, 'gradient', resolvedTheme);
    setBackdropCanvasEl(canvas);
  }, [resolvedTheme]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTelemetry(sharedWebGLGlassEngine.getTelemetry());
    }, 350);
    return () => window.clearInterval(timer);
  }, []);

  const canEditShaderSource =
    import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEVTOOLS === 'true';

  const applyPreset = (nextId: MaterialPresetId) => {
    setPresetId(nextId);
    setUniforms(resolveMaterialPreset(nextId, resolvedTheme).uniforms[resolvedTheme]);
  };

  return (
    <div className="space-y-(--dt-space-section)">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {MATERIAL_PRESET_IDS.map((id) => (
            <Button
              key={id}
              size="xs"
              variant={presetId === id ? 'default' : 'outline'}
              onClick={() => applyPreset(id)}
            >
              {id}
            </Button>
          ))}

          <Select
            value={shape}
            onValueChange={(v) => {
              if (v) setShape(v as GlassShape);
            }}
          >
            <SelectTrigger className="w-36" size="sm">
              <SelectValue>{shape}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {GLASS_SHAPES.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>

        <div className="flex items-center gap-1.5">
          <Button size="xs" variant="outline" onClick={() => setPaused((p) => !p)}>
            {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
            {paused ? t('shaderLab.resume') : t('shaderLab.pause')}
          </Button>
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              setPresetId('liquid-glass');
              setShape('rounded-rect');
              setBorderRadiusPx(14);
              setUniforms(
                resolveMaterialPreset('liquid-glass', resolvedTheme).uniforms[resolvedTheme],
              );
              setShaderDraft(LIQUID_GLASS_FRAGMENT_SHADER);
              setCompileStatus('valid');
              setCompileMessage(null);
            }}
          >
            <RotateCcw className="size-3.5" />
            {t('shaderLab.reset')}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-3">
          <div className="relative flex h-64 items-center justify-center overflow-hidden rounded-xl border border-(--dt-border-default)">
            <canvas
              ref={backdropCanvasRef}
              className="absolute inset-0 h-full w-full object-cover"
            />
            {!paused ? (
              <GlassSurface
                backdropCanvas={backdropCanvasEl}
                backdropKey={`shader-lab-${resolvedTheme}`}
                borderRadiusPx={borderRadiusPx}
                className="relative z-1 flex h-36 w-72 items-center justify-center p-4"
                shape={shape}
                uniformsOverride={uniforms}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Sparkles className="size-4 text-(--dt-brand-primary)" />
                  <span>
                    {presetId} · {shape}
                  </span>
                </div>
              </GlassSurface>
            ) : (
              <Badge className="relative z-1" variant="secondary">
                {t('shaderLab.pausedBadge')}
              </Badge>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <MetricChip label="FPS" value={String(telemetry.fps)} />
            <MetricChip label="Frame Time" value={`${telemetry.lastFrameTimeMs.toFixed(2)} ms`} />
            <MetricChip label="Shaders" value={String(telemetry.activeShaderCount)} />
            <MetricChip label="Scale" value={String(telemetry.renderScale)} />
          </div>
        </div>

        <Panel className="space-y-2.5 p-3">
          <div className="font-medium text-(--dt-font-size-body)">
            {t('shaderLab.uniformsTitle')}
          </div>
          <UniformSlider
            label="Refraction"
            max={0.05}
            min={0}
            step={0.002}
            value={uniforms.uRefractionStrength}
            onChange={(v) => setUniforms((u) => ({ ...u, uRefractionStrength: v }))}
          />
          <UniformSlider
            label="Blur Radius"
            max={36}
            min={0}
            step={1}
            value={uniforms.uBlurRadius}
            onChange={(v) => setUniforms((u) => ({ ...u, uBlurRadius: v }))}
          />
          <UniformSlider
            label="Fresnel"
            max={1.5}
            min={0}
            step={0.05}
            value={uniforms.uFresnelStrength}
            onChange={(v) => setUniforms((u) => ({ ...u, uFresnelStrength: v }))}
          />
          <UniformSlider
            label="Chromatic"
            max={0.006}
            min={0}
            step={0.0005}
            value={uniforms.uChromaticAberration}
            onChange={(v) => setUniforms((u) => ({ ...u, uChromaticAberration: v }))}
          />
          <UniformSlider
            label="Edge Highlight (px)"
            max={4}
            min={0.5}
            step={0.25}
            value={uniforms.uEdgeHighlightPx}
            onChange={(v) => setUniforms((u) => ({ ...u, uEdgeHighlightPx: v }))}
          />
          <UniformSlider
            label="Glass Depth (px)"
            max={48}
            min={4}
            step={1}
            value={uniforms.uGlassDepth}
            onChange={(v) => setUniforms((u) => ({ ...u, uGlassDepth: v }))}
          />
          <UniformSlider
            label="Radius (px)"
            max={40}
            min={0}
            step={1}
            value={borderRadiusPx}
            onChange={setBorderRadiusPx}
          />
        </Panel>
      </div>

      {canEditShaderSource ? (
        <Panel className="space-y-2.5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 font-medium text-(--dt-font-size-body)">
                <span>{t('shaderLab.editorTitle')}</span>
                <Badge size="sm" variant={compileStatus === 'valid' ? 'success' : 'error'}>
                  {compileStatus === 'valid'
                    ? t('shaderLab.compiledOk')
                    : t('shaderLab.compileError')}
                </Badge>
              </div>
              <p className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('shaderLab.editorDesc', { maxChars: MAX_SHADER_SOURCE_CHARS })}
              </p>
            </div>
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                const check = validateCustomFragmentShader(shaderDraft);
                setCompileStatus(check.ok ? 'valid' : 'error');
                setCompileMessage(check.error ?? null);
              }}
            >
              {t('shaderLab.validateCompile')}
            </Button>
          </div>

          {compileMessage ? (
            <Alert variant="error">
              <AlertTriangle aria-hidden="true" />
              <AlertTitle>{t('shaderLab.compileError')}</AlertTitle>
              <AlertDescription className="font-mono text-xs">{compileMessage}</AlertDescription>
            </Alert>
          ) : null}

          <Textarea
            className="font-mono text-xs"
            rows={8}
            value={shaderDraft}
            onChange={(e) => setShaderDraft(e.target.value)}
          />
        </Panel>
      ) : null}
    </div>
  );
}

function MetricChip({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string;
}): ReactElement {
  return (
    <div className="rounded-lg border border-(--dt-border-subtle) bg-(--dt-surface-base) px-2.5 py-1.5">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="font-mono font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function UniformSlider({
  label,
  min,
  max,
  step,
  value,
  onChange,
}: {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
  readonly onChange: (next: number) => void;
}): ReactElement {
  return (
    <div className="grid grid-cols-[minmax(0,104px)_minmax(0,1fr)_44px] items-center gap-2 text-xs">
      <span className="truncate text-muted-foreground">{label}</span>
      <Slider
        className="min-w-0 [&_[data-slot=slider-control]]:!min-w-0"
        getAriaLabel={() => label}
        max={max}
        min={min}
        step={step}
        value={value}
        onValueChange={(v) => onChange(Array.isArray(v) ? (v[0] ?? value) : v)}
      />
      <span className="text-right font-mono tabular-nums">
        {value.toFixed(3).replace(/\.?0+$/, '')}
      </span>
    </div>
  );
}
