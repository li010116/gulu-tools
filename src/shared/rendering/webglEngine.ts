import {
  GLASS_SHAPE_INDEX,
  LIQUID_GLASS_FRAGMENT_SHADER,
  LIQUID_GLASS_VERTEX_SHADER,
  type GlassShaderUniforms,
  type GlassShape,
  type MaterialQualityTier,
} from '@/design-system/materials';

export interface ShaderSurfaceRenderJob {
  readonly id: string;
  readonly targetCanvas: HTMLCanvasElement;
  readonly backdropKey: string;
  readonly backdropCanvas: HTMLCanvasElement;
  readonly backdropVersion: number;
  readonly backdropUvOffset?: readonly [number, number];
  readonly backdropUvScale?: readonly [number, number];
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  readonly shape: GlassShape;
  readonly borderRadiusPx: number;
  readonly borderWidthPx: number;
  readonly edgeSoftnessPx: number;
  readonly uniforms: GlassShaderUniforms;
  readonly pointer: readonly [number, number];
  readonly pointerInfluence: number;
  readonly hoverProgress: number;
  readonly pressProgress: number;
  readonly focusProgress: number;
  readonly renderScale: number;
  readonly sampleCount: number;
  readonly maxFps: number;
  readonly visible: boolean;
  readonly qualityTier: MaterialQualityTier;
}

export interface WebGLTelemetrySnapshot {
  readonly webglSupported: boolean;
  readonly contextLost: boolean;
  readonly compileError: string | null;
  readonly simulatedFailure: boolean;
  readonly activeContextCount: number;
  readonly activeShaderCount: number;
  readonly activeTextureCount: number;
  readonly activeSurfaceCount: number;
  readonly lastFrameTimeMs: number;
  readonly fps: number;
  readonly paused: boolean;
  readonly currentQuality: MaterialQualityTier;
  readonly renderScale: number;
  readonly currentResolution: string;
}

interface TextureCacheEntry {
  texture: WebGLTexture;
  version: number;
  refCount: number;
}

interface UniformLocations {
  uBackdropTex: WebGLUniformLocation | null;
  uResolution: WebGLUniformLocation | null;
  uBackdropUvOffset: WebGLUniformLocation | null;
  uBackdropUvScale: WebGLUniformLocation | null;
  uShape: WebGLUniformLocation | null;
  uBorderRadiusPx: WebGLUniformLocation | null;
  uBorderWidthPx: WebGLUniformLocation | null;
  uEdgeSoftnessPx: WebGLUniformLocation | null;
  uGlassDepth: WebGLUniformLocation | null;
  uBlurRadius: WebGLUniformLocation | null;
  uRefractionStrength: WebGLUniformLocation | null;
  uIOR: WebGLUniformLocation | null;
  uDistortionStrength: WebGLUniformLocation | null;
  uFresnelStrength: WebGLUniformLocation | null;
  uChromaticAberration: WebGLUniformLocation | null;
  uEdgeHighlightPx: WebGLUniformLocation | null;
  uSpecularStrength: WebGLUniformLocation | null;
  uRoughness: WebGLUniformLocation | null;
  uTintRgb: WebGLUniformLocation | null;
  uTintOpacity: WebGLUniformLocation | null;
  uSaturation: WebGLUniformLocation | null;
  uBrightness: WebGLUniformLocation | null;
  uContrast: WebGLUniformLocation | null;
  uNoiseGrain: WebGLUniformLocation | null;
  uPointer: WebGLUniformLocation | null;
  uPointerInfluence: WebGLUniformLocation | null;
  uHoverProgress: WebGLUniformLocation | null;
  uPressProgress: WebGLUniformLocation | null;
  uFocusProgress: WebGLUniformLocation | null;
  uSampleCount: WebGLUniformLocation | null;
}

interface SurfaceEntry {
  job: ShaderSurfaceRenderJob;
  dirty: boolean;
  lastRenderedAtMs: number;
}

/**
 * Shared single-context WebGL compositor engine.
 * Allocates at most ONE WebGL context for the entire application window, shares backdrop
 * GPU textures by key, renders strictly on demand, and cleanly tears down GPU handles.
 */
class SharedWebGLGlassEngine {
  private offscreenCanvas: HTMLCanvasElement | null = null;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private vertexShader: WebGLShader | null = null;
  private fragmentShader: WebGLShader | null = null;
  private quadBuffer: WebGLBuffer | null = null;
  private aPositionLoc = -1;
  private uniforms: UniformLocations | null = null;
  private textureCache = new Map<string, TextureCacheEntry>();
  private surfaces = new Map<string, SurfaceEntry>();
  private surfaceBackdropKeys = new Map<string, string>();
  private telemetryListeners = new Set<(snap: WebGLTelemetrySnapshot) => void>();

  private rafId: number | null = null;
  private initialized = false;
  private webglSupported = true;
  private contextLost = false;
  private compileError: string | null = null;
  private simulatedFailure = false;
  private paused = false;
  private lastFrameTimeMs = 0;
  private fps = 0;
  private currentQuality: MaterialQualityTier = 'balanced';
  private lastRenderScale = 0.75;
  private lastResolution = '0x0';
  private frameIntervalTimestamps: number[] = [];

  private handleContextLost = (event: Event) => {
    event.preventDefault();
    this.contextLost = true;
    this.clearGpuHandles();
    this.cancelRaf();
    this.emitTelemetry();
  };

  private handleContextRestored = () => {
    this.contextLost = false;
    this.initialized = false;
    this.initContext();
    for (const entry of this.surfaces.values()) {
      entry.dirty = true;
    }
    this.scheduleRender();
    this.emitTelemetry();
  };

  private ensureOffscreenCanvas(): boolean {
    if (typeof document === 'undefined') {
      return false;
    }
    if (!this.offscreenCanvas) {
      this.offscreenCanvas = document.createElement('canvas');
      this.offscreenCanvas.width = 4;
      this.offscreenCanvas.height = 4;
      this.offscreenCanvas.addEventListener('webglcontextlost', this.handleContextLost);
      this.offscreenCanvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    }
    return true;
  }

  private compileShader(
    gl: WebGLRenderingContext,
    type: number,
    source: string,
  ): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) {
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader) ?? 'Unknown GLSL compile error';
      gl.deleteShader(shader);
      this.compileError = info;
      return null;
    }
    return shader;
  }

  private initContext(): boolean {
    if (this.simulatedFailure || this.contextLost) {
      return false;
    }
    if (this.initialized && this.gl && this.program) {
      return true;
    }
    if (!this.ensureOffscreenCanvas() || !this.offscreenCanvas) {
      this.webglSupported = false;
      return false;
    }

    const attrs: WebGLContextAttributes = {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
    };

    const gl =
      (this.offscreenCanvas.getContext('webgl2', attrs) as WebGLRenderingContext | null) ??
      (this.offscreenCanvas.getContext('webgl', attrs) as WebGLRenderingContext | null) ??
      (this.offscreenCanvas.getContext(
        'experimental-webgl',
        attrs,
      ) as WebGLRenderingContext | null);

    if (!gl) {
      this.webglSupported = false;
      this.initialized = true;
      return false;
    }

    const vs = this.compileShader(gl, gl.VERTEX_SHADER, LIQUID_GLASS_VERTEX_SHADER);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, LIQUID_GLASS_FRAGMENT_SHADER);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      this.webglSupported = false;
      this.initialized = true;
      return false;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      this.webglSupported = false;
      return false;
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      this.compileError = gl.getProgramInfoLog(program) ?? 'Program link failed';
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      this.webglSupported = false;
      this.initialized = true;
      return false;
    }

    const quadBuffer = gl.createBuffer();
    if (!quadBuffer) {
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      this.webglSupported = false;
      return false;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    this.gl = gl;
    this.vertexShader = vs;
    this.fragmentShader = fs;
    this.program = program;
    this.quadBuffer = quadBuffer;
    this.aPositionLoc = gl.getAttribLocation(program, 'aPosition');
    this.compileError = null;
    this.webglSupported = true;
    this.initialized = true;

    this.uniforms = {
      uBackdropTex: gl.getUniformLocation(program, 'uBackdropTex'),
      uResolution: gl.getUniformLocation(program, 'uResolution'),
      uBackdropUvOffset: gl.getUniformLocation(program, 'uBackdropUvOffset'),
      uBackdropUvScale: gl.getUniformLocation(program, 'uBackdropUvScale'),
      uShape: gl.getUniformLocation(program, 'uShape'),
      uBorderRadiusPx: gl.getUniformLocation(program, 'uBorderRadiusPx'),
      uBorderWidthPx: gl.getUniformLocation(program, 'uBorderWidthPx'),
      uEdgeSoftnessPx: gl.getUniformLocation(program, 'uEdgeSoftnessPx'),
      uGlassDepth: gl.getUniformLocation(program, 'uGlassDepth'),
      uBlurRadius: gl.getUniformLocation(program, 'uBlurRadius'),
      uRefractionStrength: gl.getUniformLocation(program, 'uRefractionStrength'),
      uIOR: gl.getUniformLocation(program, 'uIOR'),
      uDistortionStrength: gl.getUniformLocation(program, 'uDistortionStrength'),
      uFresnelStrength: gl.getUniformLocation(program, 'uFresnelStrength'),
      uChromaticAberration: gl.getUniformLocation(program, 'uChromaticAberration'),
      uEdgeHighlightPx: gl.getUniformLocation(program, 'uEdgeHighlightPx'),
      uSpecularStrength: gl.getUniformLocation(program, 'uSpecularStrength'),
      uRoughness: gl.getUniformLocation(program, 'uRoughness'),
      uTintRgb: gl.getUniformLocation(program, 'uTintRgb'),
      uTintOpacity: gl.getUniformLocation(program, 'uTintOpacity'),
      uSaturation: gl.getUniformLocation(program, 'uSaturation'),
      uBrightness: gl.getUniformLocation(program, 'uBrightness'),
      uContrast: gl.getUniformLocation(program, 'uContrast'),
      uNoiseGrain: gl.getUniformLocation(program, 'uNoiseGrain'),
      uPointer: gl.getUniformLocation(program, 'uPointer'),
      uPointerInfluence: gl.getUniformLocation(program, 'uPointerInfluence'),
      uHoverProgress: gl.getUniformLocation(program, 'uHoverProgress'),
      uPressProgress: gl.getUniformLocation(program, 'uPressProgress'),
      uFocusProgress: gl.getUniformLocation(program, 'uFocusProgress'),
      uSampleCount: gl.getUniformLocation(program, 'uSampleCount'),
    };

    return true;
  }

  private clearGpuHandles(): void {
    const gl = this.gl;
    if (gl) {
      for (const tex of this.textureCache.values()) {
        gl.deleteTexture(tex.texture);
      }
      if (this.quadBuffer) gl.deleteBuffer(this.quadBuffer);
      if (this.program) gl.deleteProgram(this.program);
      if (this.vertexShader) gl.deleteShader(this.vertexShader);
      if (this.fragmentShader) gl.deleteShader(this.fragmentShader);
    }
    this.textureCache.clear();
    this.quadBuffer = null;
    this.program = null;
    this.vertexShader = null;
    this.fragmentShader = null;
    this.uniforms = null;
    this.gl = null;
    this.initialized = false;
  }

  private releaseBackdropRef(surfaceId: string): void {
    const prevKey = this.surfaceBackdropKeys.get(surfaceId);
    if (!prevKey) {
      return;
    }
    this.surfaceBackdropKeys.delete(surfaceId);
    const entry = this.textureCache.get(prevKey);
    if (!entry) {
      return;
    }
    entry.refCount -= 1;
    if (entry.refCount <= 0) {
      this.gl?.deleteTexture(entry.texture);
      this.textureCache.delete(prevKey);
    }
  }

  private ensureBackdropTexture(job: ShaderSurfaceRenderJob): WebGLTexture | null {
    const gl = this.gl;
    if (!gl) {
      return null;
    }

    const existingKey = this.surfaceBackdropKeys.get(job.id);
    if (existingKey && existingKey !== job.backdropKey) {
      this.releaseBackdropRef(job.id);
    }

    let entry = this.textureCache.get(job.backdropKey);
    if (!entry) {
      const texture = gl.createTexture();
      if (!texture) {
        return null;
      }
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, job.backdropCanvas);
      entry = { texture, version: job.backdropVersion, refCount: 0 };
      this.textureCache.set(job.backdropKey, entry);
    } else if (entry.version !== job.backdropVersion) {
      gl.bindTexture(gl.TEXTURE_2D, entry.texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, job.backdropCanvas);
      entry.version = job.backdropVersion;
    }

    if (this.surfaceBackdropKeys.get(job.id) !== job.backdropKey) {
      entry.refCount += 1;
      this.surfaceBackdropKeys.set(job.id, job.backdropKey);
    }

    return entry.texture;
  }

  private renderSurface(entry: SurfaceEntry, now: number): boolean {
    const { job } = entry;
    if (!job.visible || job.width <= 0 || job.height <= 0 || job.renderScale <= 0) {
      return false;
    }

    const minFrameMs = job.maxFps > 0 ? 1000 / job.maxFps : 16.6;
    if (now - entry.lastRenderedAtMs < minFrameMs * 0.85) {
      return false;
    }

    if (
      !this.initContext() ||
      !this.gl ||
      !this.program ||
      !this.uniforms ||
      !this.offscreenCanvas
    ) {
      return false;
    }

    const gl = this.gl;
    const pixelW = Math.max(2, Math.round(job.width * job.dpr * job.renderScale));
    const pixelH = Math.max(2, Math.round(job.height * job.dpr * job.renderScale));

    if (this.offscreenCanvas.width !== pixelW || this.offscreenCanvas.height !== pixelH) {
      this.offscreenCanvas.width = pixelW;
      this.offscreenCanvas.height = pixelH;
    }
    if (job.targetCanvas.width !== pixelW || job.targetCanvas.height !== pixelH) {
      job.targetCanvas.width = pixelW;
      job.targetCanvas.height = pixelH;
    }

    const tex = this.ensureBackdropTexture(job);
    if (!tex) {
      return false;
    }

    const startMs = performance.now();
    gl.viewport(0, 0, pixelW, pixelH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    gl.enableVertexAttribArray(this.aPositionLoc);
    gl.vertexAttribPointer(this.aPositionLoc, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(this.uniforms.uBackdropTex, 0);

    const uvOff = job.backdropUvOffset ?? [0, 0];
    const uvScale = job.backdropUvScale ?? [1, 1];
    gl.uniform2f(this.uniforms.uResolution, job.width, job.height);
    gl.uniform2f(this.uniforms.uBackdropUvOffset, uvOff[0], uvOff[1]);
    gl.uniform2f(this.uniforms.uBackdropUvScale, uvScale[0], uvScale[1]);

    gl.uniform1f(this.uniforms.uShape, GLASS_SHAPE_INDEX[job.shape]);
    gl.uniform1f(this.uniforms.uBorderRadiusPx, job.borderRadiusPx);
    gl.uniform1f(this.uniforms.uBorderWidthPx, job.borderWidthPx);
    gl.uniform1f(this.uniforms.uEdgeSoftnessPx, job.edgeSoftnessPx);

    const u = job.uniforms;
    gl.uniform1f(this.uniforms.uGlassDepth, u.uGlassDepth);
    gl.uniform1f(this.uniforms.uBlurRadius, u.uBlurRadius);
    gl.uniform1f(this.uniforms.uRefractionStrength, u.uRefractionStrength);
    gl.uniform1f(this.uniforms.uIOR, u.uIOR);
    gl.uniform1f(this.uniforms.uDistortionStrength, u.uDistortionStrength);
    gl.uniform1f(this.uniforms.uFresnelStrength, u.uFresnelStrength);
    gl.uniform1f(this.uniforms.uChromaticAberration, u.uChromaticAberration);
    gl.uniform1f(this.uniforms.uEdgeHighlightPx, u.uEdgeHighlightPx);
    gl.uniform1f(this.uniforms.uSpecularStrength, u.uSpecularStrength);
    gl.uniform1f(this.uniforms.uRoughness, u.uRoughness);
    gl.uniform3f(this.uniforms.uTintRgb, u.uTintRgb[0], u.uTintRgb[1], u.uTintRgb[2]);
    gl.uniform1f(this.uniforms.uTintOpacity, u.uTintOpacity);
    gl.uniform1f(this.uniforms.uSaturation, u.uSaturation);
    gl.uniform1f(this.uniforms.uBrightness, u.uBrightness);
    gl.uniform1f(this.uniforms.uContrast, u.uContrast);
    gl.uniform1f(this.uniforms.uNoiseGrain, u.uNoiseGrain);

    gl.uniform2f(this.uniforms.uPointer, job.pointer[0], job.pointer[1]);
    gl.uniform1f(this.uniforms.uPointerInfluence, job.pointerInfluence);
    gl.uniform1f(this.uniforms.uHoverProgress, job.hoverProgress);
    gl.uniform1f(this.uniforms.uPressProgress, job.pressProgress);
    gl.uniform1f(this.uniforms.uFocusProgress, job.focusProgress);
    gl.uniform1i(this.uniforms.uSampleCount, job.sampleCount);

    gl.drawArrays(gl.TRIANGLES, 0, 6);

    const ctx2d = job.targetCanvas.getContext('2d');
    if (ctx2d) {
      ctx2d.clearRect(0, 0, pixelW, pixelH);
      ctx2d.drawImage(this.offscreenCanvas, 0, 0, pixelW, pixelH);
    }

    this.lastFrameTimeMs = Number((performance.now() - startMs).toFixed(2));
    this.currentQuality = job.qualityTier;
    this.lastRenderScale = job.renderScale;
    this.lastResolution = `${pixelW}x${pixelH}`;
    entry.dirty = false;
    entry.lastRenderedAtMs = now;
    return true;
  }

  private cancelRaf(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private scheduleRender(): void {
    if (this.paused || this.simulatedFailure || this.contextLost) {
      return;
    }
    if (this.rafId !== null || typeof requestAnimationFrame !== 'function') {
      return;
    }
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.rafId = null;
    if (this.paused || this.simulatedFailure || this.contextLost) {
      return;
    }

    let renderedAny = false;
    let remainingDirty = false;
    for (const entry of this.surfaces.values()) {
      if (!entry.dirty || !entry.job.visible) {
        continue;
      }
      if (this.renderSurface(entry, now)) {
        renderedAny = true;
      } else if (!this.webglSupported) {
        // Notify mounted surfaces so they can switch to CSS instead of retrying a failed compile.
        this.emitTelemetry();
        return;
      } else {
        remainingDirty = true;
      }
    }

    if (renderedAny) {
      this.frameIntervalTimestamps.push(now);
      while (
        this.frameIntervalTimestamps.length > 0 &&
        now - (this.frameIntervalTimestamps[0] ?? now) > 1000
      ) {
        this.frameIntervalTimestamps.shift();
      }
      this.fps = this.frameIntervalTimestamps.length;
      this.emitTelemetry();
    }

    if (remainingDirty) {
      this.scheduleRender();
    }
  };

  private lastEmittedSignature = '';

  public upsertSurface(job: ShaderSurfaceRenderJob): void {
    const existing = this.surfaces.get(job.id);
    if (existing) {
      existing.job = job;
      existing.dirty = true;
    } else {
      this.surfaces.set(job.id, {
        job,
        dirty: true,
        lastRenderedAtMs: 0,
      });
    }
    this.scheduleRender();
    if (!existing) {
      this.emitTelemetry();
    }
  }

  public removeSurface(surfaceId: string): void {
    this.surfaces.delete(surfaceId);
    this.releaseBackdropRef(surfaceId);
    if (this.surfaces.size === 0) {
      this.cancelRaf();
      this.fps = 0;
    }
    this.emitTelemetry();
  }

  public setGlobalPaused(paused: boolean): void {
    if (this.paused === paused) {
      return;
    }
    this.paused = paused;
    if (paused) {
      this.cancelRaf();
      this.fps = 0;
    } else {
      for (const entry of this.surfaces.values()) {
        if (entry.job.visible) {
          entry.dirty = true;
        }
      }
      this.scheduleRender();
    }
    this.emitTelemetry();
  }

  public setSimulatedFailure(failed: boolean): void {
    if (this.simulatedFailure === failed) {
      return;
    }
    this.simulatedFailure = failed;
    if (failed) {
      this.cancelRaf();
    } else {
      this.initialized = false;
      for (const entry of this.surfaces.values()) {
        entry.dirty = true;
      }
      this.scheduleRender();
    }
    this.emitTelemetry();
  }

  public getTelemetry(): WebGLTelemetrySnapshot {
    const hasGl = Boolean(this.gl) && !this.contextLost && !this.simulatedFailure;
    return {
      webglSupported: this.webglSupported && !this.simulatedFailure,
      contextLost: this.contextLost,
      compileError: this.compileError,
      simulatedFailure: this.simulatedFailure,
      activeContextCount: hasGl ? 1 : 0,
      activeShaderCount: hasGl && this.program ? 1 : 0,
      activeTextureCount: this.textureCache.size,
      activeSurfaceCount: this.surfaces.size,
      lastFrameTimeMs: this.lastFrameTimeMs,
      fps: this.paused || this.surfaces.size === 0 ? 0 : this.fps,
      paused: this.paused,
      currentQuality: this.currentQuality,
      renderScale: this.lastRenderScale,
      currentResolution: this.lastResolution,
    };
  }

  public subscribeTelemetry(listener: (snap: WebGLTelemetrySnapshot) => void): () => void {
    this.telemetryListeners.add(listener);
    listener(this.getTelemetry());
    return () => {
      this.telemetryListeners.delete(listener);
    };
  }

  private emitTelemetry(): void {
    const snap = this.getTelemetry();
    const signature = JSON.stringify(snap);
    if (signature === this.lastEmittedSignature) {
      return;
    }
    this.lastEmittedSignature = signature;
    for (const listener of this.telemetryListeners) {
      listener(snap);
    }
  }

  public dispose(): void {
    this.cancelRaf();
    this.surfaces.clear();
    this.surfaceBackdropKeys.clear();
    this.clearGpuHandles();
    if (this.offscreenCanvas) {
      this.offscreenCanvas.removeEventListener('webglcontextlost', this.handleContextLost);
      this.offscreenCanvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.offscreenCanvas = null;
    }
    this.emitTelemetry();
  }
}

export const sharedWebGLGlassEngine = new SharedWebGLGlassEngine();
