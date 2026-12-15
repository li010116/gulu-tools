import { BarChart, GaugeChart, LineChart } from 'echarts/charts';
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import {
  resolveReservedDensityAdapters,
  registerDensityAdapter,
  type DensityMode,
  type EChartsDensityConfig,
} from '@/design-system/density';
import { registerThemeAdapter } from '@/design-system/themes';

echarts.use([
  LineChart,
  BarChart,
  GaugeChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkLineComponent,
  MarkAreaComponent,
  DataZoomComponent,
  CanvasRenderer,
]);

export { echarts };
export type EChartsInstance = echarts.ECharts;

export interface ChartPaletteTokens {
  readonly brandPrimary: string;
  readonly brandAccent: string;
  readonly success: string;
  readonly warning: string;
  readonly danger: string;
  readonly info: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly borderSubtle: string;
  readonly bgElevated: string;
  readonly bgCanvas: string;
  readonly isDark: boolean;
  readonly density: EChartsDensityConfig;
}

const listeners = new Set<() => void>();
let adaptersAttached = false;

function notifyAll(): void {
  for (const listener of listeners) {
    listener();
  }
}

function ensureGlobalAdapters(): void {
  if (adaptersAttached || typeof document === 'undefined') {
    return;
  }
  adaptersAttached = true;

  registerThemeAdapter({
    id: 'echarts',
    onThemeChange: () => notifyAll(),
  });

  registerDensityAdapter({
    id: 'echarts',
    onDensityChange: () => notifyAll(),
  });

  const observer = new MutationObserver(() => notifyAll());
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-density', 'data-contrast', 'style'],
  });
}

export function subscribeChartThemeChanges(listener: () => void): () => void {
  ensureGlobalAdapters();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const colorResolutionCache = new Map<string, string>();
let scratchColorCtx: CanvasRenderingContext2D | null | undefined;

function getColorScratchContext(): CanvasRenderingContext2D | null {
  if (scratchColorCtx !== undefined) {
    return scratchColorCtx;
  }
  if (typeof document === 'undefined') {
    scratchColorCtx = null;
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    scratchColorCtx = canvas.getContext('2d', { willReadFrequently: true });
  } catch {
    scratchColorCtx = null;
  }
  return scratchColorCtx;
}

/**
 * Normalizes modern CSS colors (such as `oklch(...)` and `color-mix(...)`) into
 * `rgb(...)` / `rgba(...)` / `#hex` strings supported by ECharts ZRender and Canvas 2D.
 */
export function normalizeCanvasColor(color: string, fallback: string): string {
  const trimmed = color.trim();
  if (!trimmed) {
    return fallback;
  }
  if (trimmed === 'transparent') {
    return 'rgba(0, 0, 0, 0)';
  }
  if (/^(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\))$/.test(trimmed)) {
    return trimmed;
  }
  const cached = colorResolutionCache.get(trimmed);
  if (cached) {
    return cached;
  }
  const ctx = getColorScratchContext();
  if (!ctx) {
    return fallback;
  }
  try {
    ctx.fillStyle = '#010203';
    ctx.fillStyle = trimmed;
    if (ctx.fillStyle === '#010203') {
      return fallback;
    }
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillRect(0, 0, 1, 1);
    const data = ctx.getImageData(0, 0, 1, 1).data;
    const r = data[0] ?? 0;
    const g = data[1] ?? 0;
    const b = data[2] ?? 0;
    const a = data[3] ?? 255;
    const resolved =
      a === 255
        ? `rgb(${r}, ${g}, ${b})`
        : `rgba(${r}, ${g}, ${b}, ${Number((a / 255).toFixed(3))})`;
    if (colorResolutionCache.size >= 256) {
      colorResolutionCache.clear();
    }
    colorResolutionCache.set(trimmed, resolved);
    return resolved;
  } catch {
    return fallback;
  }
}

function readCssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined') {
    return fallback;
  }
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return normalizeCanvasColor(value || fallback, fallback);
}

export function resolveChartColor(color: string | undefined, fallback: string): string {
  if (!color) {
    return normalizeCanvasColor(fallback, '#3B82F6');
  }
  const trimmed = color.trim();
  const varMatch = /^var\(\s*(--[a-zA-Z0-9-_]+)\s*(?:,\s*([^)]+))?\)$/.exec(trimmed);
  if (varMatch && varMatch[1]) {
    const fb = varMatch[2]?.trim() || fallback;
    return readCssVar(varMatch[1], normalizeCanvasColor(fb, '#3B82F6'));
  }
  return normalizeCanvasColor(trimmed, normalizeCanvasColor(fallback, '#3B82F6'));
}

export function readChartTokens(): ChartPaletteTokens {
  const isDark =
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute('data-theme') === 'dark';
  const densityAttr =
    (typeof document !== 'undefined'
      ? document.documentElement.getAttribute('data-density')
      : null) ?? 'standard';
  const densityMode: DensityMode =
    densityAttr === 'compact' || densityAttr === 'comfortable' ? densityAttr : 'standard';
  const density = resolveReservedDensityAdapters(densityMode).echarts;

  return {
    brandPrimary: readCssVar('--dt-brand-primary', isDark ? '#3B82F6' : '#2563EB'),
    brandAccent: readCssVar('--dt-brand-accent', isDark ? '#2DD4BF' : '#0D9488'),
    success: readCssVar('--dt-status-success', isDark ? '#22C55E' : '#16A34A'),
    warning: readCssVar('--dt-status-warning', isDark ? '#F59E0B' : '#D97706'),
    danger: readCssVar('--dt-status-danger', isDark ? '#EF4444' : '#DC2626'),
    info: readCssVar('--dt-status-info', isDark ? '#38BDF8' : '#0284C7'),
    textPrimary: readCssVar('--dt-text-primary', isDark ? '#F4F4F5' : '#18181B'),
    textSecondary: readCssVar('--dt-text-secondary', isDark ? '#A1A1AA' : '#52525B'),
    textMuted: readCssVar('--dt-text-muted', isDark ? '#71717A' : '#71717A'),
    borderSubtle: readCssVar(
      '--dt-border-subtle',
      isDark ? 'rgba(255,255,255,0.09)' : 'rgba(24,24,27,0.1)',
    ),
    bgElevated: readCssVar('--dt-bg-elevated', isDark ? '#18181B' : '#FFFFFF'),
    bgCanvas: readCssVar('--dt-bg-canvas', isDark ? '#09090B' : '#F4F4F5'),
    isDark,
    density,
  };
}

export function toRgba(hexOrColor: string, alpha: number): string {
  const normalized = normalizeCanvasColor(hexOrColor, '#3B82F6').trim();
  if (normalized.startsWith('#')) {
    const raw = normalized.slice(1);
    const full =
      raw.length === 3
        ? raw
            .split('')
            .map((c) => c + c)
            .join('')
        : raw.slice(0, 6);
    if (full.length === 6) {
      const r = Number.parseInt(full.slice(0, 2), 16);
      const g = Number.parseInt(full.slice(2, 4), 16);
      const b = Number.parseInt(full.slice(4, 6), 16);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
      }
    }
  }
  const rgbMatch = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/.exec(normalized);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${alpha})`;
  }
  return `rgba(59, 130, 246, ${alpha})`;
}
