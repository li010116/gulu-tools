'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  useMaterialPreference,
  type GlassShaderUniforms,
  type GlassShape,
} from '@/design-system/materials';
import { sharedWebGLGlassEngine } from '@/shared/rendering';
import { cn } from '@/shared/utils/cn';

export interface ShaderSurfaceProps {
  /** Authoritative pixel canvas source sampled by the GLSL fragment shader. */
  readonly backdropCanvas: HTMLCanvasElement | null;
  /** Cache key identifying the shared GPU texture backing `backdropCanvas`. */
  readonly backdropKey: string;
  /** Monotonic version incremented whenever `backdropCanvas` pixels are redrawn. */
  readonly backdropVersion: number;
  readonly backdropUvOffset?: readonly [number, number];
  readonly backdropUvScale?: readonly [number, number];
  readonly uniforms: GlassShaderUniforms;
  readonly shape?: GlassShape;
  readonly borderRadiusPx?: number;
  readonly borderWidthPx?: number;
  readonly edgeSoftnessPx?: number;
  /** Enable pointer-driven specular/rim lighting without React per-frame state churn. */
  readonly interactive?: boolean;
  /** Optional external element ref to observe size, viewport visibility, and pointer events. */
  readonly targetRef?: React.RefObject<HTMLElement | null>;
  readonly focused?: boolean;
  /** Called when WebGL shader state becomes active or degrades to CSS fallback. */
  readonly onShaderActiveChange?: (active: boolean) => void;
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly children?: ReactNode;
}

const DEFAULT_UV_OFFSET: readonly [number, number] = [0, 0];
const DEFAULT_UV_SCALE: readonly [number, number] = [1, 1];

/**
 * Low-level WebGL GLSL surface container bound to `sharedWebGLGlassEngine`.
 * - Reuses ONE shared WebGL context across the entire window.
 * - Keeps the rendering canvas `pointer-events-none` so UI controls remain unobstructed.
 * - Automatically suspends rendering when offscreen or window-hidden and cleans up GPU textures on unmount.
 */
export function ShaderSurface({
  backdropCanvas,
  backdropKey,
  backdropVersion,
  backdropUvOffset = DEFAULT_UV_OFFSET,
  backdropUvScale = DEFAULT_UV_SCALE,
  uniforms,
  shape = 'rounded-rect',
  borderRadiusPx = 12,
  borderWidthPx = 1.25,
  edgeSoftnessPx = 1.25,
  interactive = true,
  targetRef,
  focused = false,
  onShaderActiveChange,
  className,
  style,
  children,
}: ShaderSurfaceProps): ReactElement {
  const surfaceId = useId();
  const runtime = useMaterialPreference();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<{ readonly width: number; readonly height: number }>({
    width: 0,
    height: 0,
  });
  const [inViewport, setInViewport] = useState(true);
  const [engineBroken, setEngineBroken] = useState(false);

  // Store high-frequency pointer/hover/press metrics in refs to avoid React re-render overhead
  const interactionRef = useRef({
    pointer: [0.35, 0.28] as [number, number],
    hover: 0,
    press: 0,
  });

  const canRunShader =
    runtime.shaderAllowed &&
    runtime.windowVisible &&
    inViewport &&
    !engineBroken &&
    Boolean(backdropCanvas) &&
    size.width > 1 &&
    size.height > 1;

  useEffect(() => {
    onShaderActiveChange?.(canRunShader);
  }, [canRunShader, onShaderActiveChange]);

  useEffect(() => {
    return sharedWebGLGlassEngine.subscribeTelemetry((snap) => {
      const broken = snap.contextLost || !snap.webglSupported || snap.simulatedFailure;
      setEngineBroken((prev) => (prev === broken ? prev : broken));
    });
  }, []);

  useEffect(() => {
    const el = targetRef?.current ?? containerRef.current;
    if (!el) {
      return;
    }

    const measure = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };

    measure();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [targetRef]);

  useEffect(() => {
    const el = targetRef?.current ?? containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInViewport(entry.isIntersecting);
        }
      },
      { threshold: 0.02 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [targetRef]);

  const uvOffsetX = backdropUvOffset[0];
  const uvOffsetY = backdropUvOffset[1];
  const uvScaleX = backdropUvScale[0];
  const uvScaleY = backdropUvScale[1];

  const pushRenderJob = useCallback(() => {
    const targetCanvas = canvasRef.current;
    if (!targetCanvas || !backdropCanvas || !canRunShader) {
      return;
    }
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    sharedWebGLGlassEngine.upsertSurface({
      id: surfaceId,
      targetCanvas,
      backdropKey,
      backdropCanvas,
      backdropVersion,
      backdropUvOffset: [uvOffsetX, uvOffsetY],
      backdropUvScale: [uvScaleX, uvScaleY],
      width: size.width,
      height: size.height,
      dpr,
      shape,
      borderRadiusPx,
      borderWidthPx,
      edgeSoftnessPx,
      uniforms,
      pointer: interactionRef.current.pointer,
      pointerInfluence: runtime.dynamicLightingEnabled && interactive ? 0.72 : 0,
      hoverProgress: runtime.dynamicLightingEnabled ? interactionRef.current.hover : 0,
      pressProgress: runtime.dynamicLightingEnabled ? interactionRef.current.press : 0,
      focusProgress: focused ? 1 : 0,
      renderScale: runtime.budget.renderScale,
      sampleCount: runtime.budget.sampleCount,
      maxFps: runtime.budget.maxFps,
      visible: runtime.windowVisible && inViewport,
      qualityTier: runtime.effectiveQuality,
    });
  }, [
    backdropCanvas,
    backdropKey,
    uvOffsetX,
    uvOffsetY,
    uvScaleX,
    uvScaleY,
    backdropVersion,
    borderRadiusPx,
    borderWidthPx,
    canRunShader,
    edgeSoftnessPx,
    focused,
    inViewport,
    interactive,
    runtime.budget.maxFps,
    runtime.budget.renderScale,
    runtime.budget.sampleCount,
    runtime.dynamicLightingEnabled,
    runtime.effectiveQuality,
    runtime.windowVisible,
    shape,
    size.height,
    size.width,
    surfaceId,
    uniforms,
  ]);

  useEffect(() => {
    if (!canRunShader) {
      sharedWebGLGlassEngine.removeSurface(surfaceId);
      return;
    }
    pushRenderJob();
  }, [canRunShader, pushRenderJob, surfaceId]);

  useEffect(() => {
    return () => {
      sharedWebGLGlassEngine.removeSurface(surfaceId);
    };
  }, [surfaceId]);

  useEffect(() => {
    const el = targetRef?.current;
    if (!el || !interactive || !runtime.dynamicLightingEnabled || !canRunShader) {
      return;
    }

    const onMove = (event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const ny = Math.min(1, Math.max(0, 1 - (event.clientY - rect.top) / rect.height));
      interactionRef.current.pointer = [nx, ny];
      interactionRef.current.hover = 1;
      pushRenderJob();
    };
    const onLeave = () => {
      interactionRef.current.hover = 0;
      interactionRef.current.press = 0;
      pushRenderJob();
    };
    const onDown = () => {
      interactionRef.current.press = 1;
      pushRenderJob();
    };
    const onUp = () => {
      interactionRef.current.press = 0;
      pushRenderJob();
    };

    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
    };
  }, [canRunShader, interactive, pushRenderJob, runtime.dynamicLightingEnabled, targetRef]);

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (targetRef || !interactive || !runtime.dynamicLightingEnabled || !canRunShader) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const nx = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const ny = Math.min(1, Math.max(0, 1 - (event.clientY - rect.top) / rect.height));
    interactionRef.current.pointer = [nx, ny];
    interactionRef.current.hover = 1;
    pushRenderJob();
  };

  const handlePointerLeave = () => {
    if (targetRef || !interactive || !runtime.dynamicLightingEnabled) {
      return;
    }
    interactionRef.current.hover = 0;
    interactionRef.current.press = 0;
    pushRenderJob();
  };

  const handlePointerDown = () => {
    if (targetRef || !interactive || !runtime.dynamicLightingEnabled) {
      return;
    }
    interactionRef.current.press = 1;
    pushRenderJob();
  };

  const handlePointerUp = () => {
    if (targetRef || !interactive || !runtime.dynamicLightingEnabled) {
      return;
    }
    interactionRef.current.press = 0;
    pushRenderJob();
  };

  return (
    <div
      className={cn(
        targetRef
          ? 'pointer-events-none absolute inset-0 z-0 overflow-hidden'
          : 'relative overflow-hidden',
        className,
      )}
      data-shader-active={canRunShader ? 'true' : 'false'}
      data-shader-layer="true"
      onPointerDown={handlePointerDown}
      onPointerLeave={handlePointerLeave}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      ref={containerRef}
      style={style}
    >
      {canRunShader ? (
        <canvas
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full"
          ref={canvasRef}
        />
      ) : null}
      {children ? <div className="relative z-10 size-full">{children}</div> : null}
    </div>
  );
}
