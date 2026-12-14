'use client';

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  resolveMaterialPreset,
  resolveMaterialSurfacePlan,
  useMaterialPreference,
  type GlassShaderUniforms,
  type GlassShape,
  type MaterialFallbackReason,
  type MaterialPresetId,
} from '@/design-system/materials';
import { sharedWebGLGlassEngine } from '@/shared/rendering';
import { cn } from '@/shared/utils/cn';
import { ShaderSurface } from '../shader/ShaderSurface';

export interface GlassSurfaceProps extends HTMLAttributes<HTMLDivElement> {
  /** Material preset governing shader optics, CSS glass fallback, and high-contrast solid mode. */
  readonly preset?: MaterialPresetId;
  readonly shape?: GlassShape;
  readonly borderRadiusPx?: number;
  readonly uniformsOverride?: Partial<GlassShaderUniforms>;
  /** Optional controlled canvas backdrop enabling genuine GLSL texture refraction. */
  readonly backdropCanvas?: HTMLCanvasElement | null;
  readonly backdropKey?: string;
  readonly backdropVersion?: number;
  readonly backdropUvOffset?: readonly [number, number];
  readonly backdropUvScale?: readonly [number, number];
  readonly interactive?: boolean;
  readonly focused?: boolean;
  readonly theme?: 'light' | 'dark';
  readonly children?: ReactNode;
}

/**
 * Reusable Glass Surface primitive enforcing automatic degradation:
 * `GLSL Liquid Glass` -> `CSS Frosted / Acrylic` -> `Solid Material`.
 * UI children remain clean, sharp, and unobstructed regardless of rendering tier.
 */
export function GlassSurface({
  preset = 'frosted',
  shape,
  borderRadiusPx,
  uniformsOverride,
  backdropCanvas = null,
  backdropKey = 'default-backdrop',
  backdropVersion = 1,
  backdropUvOffset,
  backdropUvScale,
  interactive = true,
  focused = false,
  theme = 'light',
  className,
  style,
  children,
  ...rest
}: GlassSurfaceProps): ReactElement {
  const runtime = useMaterialPreference();
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [shaderActive, setShaderActive] = useState(false);
  const [engineFailureReason, setEngineFailureReason] = useState<MaterialFallbackReason | null>(
    null,
  );

  useEffect(() => {
    return sharedWebGLGlassEngine.subscribeTelemetry((snap) => {
      const next: MaterialFallbackReason | null =
        snap.simulatedFailure || snap.contextLost
          ? 'webgl-context-lost'
          : !snap.webglSupported
            ? 'webgl-unavailable'
            : null;
      setEngineFailureReason((prev) => (prev === next ? prev : next));
    });
  }, []);

  const plan = resolveMaterialSurfacePlan(
    preset,
    {
      ...runtime,
      shaderAllowed: runtime.shaderAllowed && engineFailureReason === null,
      fallbackReason: engineFailureReason ?? runtime.fallbackReason,
    },
    Boolean(backdropCanvas),
  );
  const presetDef = resolveMaterialPreset(plan.resolvedPresetId, theme);
  const resolvedShape = shape ?? presetDef.defaultShape;
  const resolvedRadiusPx = borderRadiusPx ?? presetDef.defaultRadiusPx;

  const mergedUniforms: GlassShaderUniforms = uniformsOverride
    ? { ...presetDef.activeUniforms, ...uniformsOverride }
    : presetDef.activeUniforms;

  const shapeClass =
    resolvedShape === 'circle'
      ? 'rounded-full aspect-square'
      : resolvedShape === 'capsule'
        ? 'rounded-full'
        : resolvedShape === 'rect'
          ? 'rounded-none'
          : 'rounded-xl';

  const radiusStyle: CSSProperties =
    resolvedShape === 'rounded-rect' && borderRadiusPx !== undefined
      ? { borderRadius: `${borderRadiusPx}px`, ...style }
      : { ...style };

  const shouldMountShader = plan.renderPath === 'shader' && Boolean(backdropCanvas);
  const cssFallbackDef = resolveMaterialPreset(presetDef.cssFallbackId, theme);
  const effectiveRenderPath = shouldMountShader
    ? shaderActive
      ? 'shader'
      : cssFallbackDef.surface === 'solid'
        ? 'solid'
        : 'css-glass'
    : plan.renderPath;

  return (
    <div
      className={cn(
        'relative overflow-hidden transition-colors duration-(--dt-duration-fast) ease-(--dt-ease-standard) [&>*:not([data-shader-layer])]:relative [&>*:not([data-shader-layer])]:z-10',
        shapeClass,
        !shouldMountShader || !shaderActive
          ? plan.cssClassName
          : 'border-transparent bg-transparent',
        interactive &&
          runtime.dynamicLightingEnabled &&
          effectiveRenderPath === 'css-glass' &&
          'hover:border-(--dt-glass-highlight)/60',
        className,
      )}
      data-material-fallback={plan.fallbackReason}
      data-material-path={effectiveRenderPath}
      data-material-preset={plan.resolvedPresetId}
      ref={outerRef}
      style={radiusStyle}
      {...rest}
    >
      {shouldMountShader ? (
        <ShaderSurface
          backdropCanvas={backdropCanvas}
          backdropKey={backdropKey}
          backdropUvOffset={backdropUvOffset}
          backdropUvScale={backdropUvScale}
          backdropVersion={backdropVersion}
          borderRadiusPx={resolvedRadiusPx}
          borderWidthPx={presetDef.borderWidthPx}
          edgeSoftnessPx={presetDef.edgeSoftnessPx}
          focused={focused}
          interactive={interactive}
          onShaderActiveChange={setShaderActive}
          shape={resolvedShape}
          targetRef={outerRef}
          uniforms={mergedUniforms}
        />
      ) : null}
      {children}
    </div>
  );
}
