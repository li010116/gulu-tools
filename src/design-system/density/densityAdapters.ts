import { DENSITY_SPECS, type DensityMode, type DensitySpec } from './densityTokens';

export const RESERVED_DENSITY_ADAPTER_TARGETS = [
  'data-table',
  'echarts',
  'monaco-editor',
  'log-viewer',
] as const;

export type ReservedDensityAdapterTarget = (typeof RESERVED_DENSITY_ADAPTER_TARGETS)[number];

export interface DensitySnapshot {
  readonly mode: DensityMode;
  readonly revision: number;
  readonly spec: DensitySpec;
}

export interface ThirdPartyDensityAdapter {
  readonly id: string;
  readonly onDensityChange: (snapshot: DensitySnapshot) => void;
}

export interface DataTableDensityConfig {
  readonly rowHeightPx: number;
  readonly headerHeightPx: number;
  readonly cellPaddingX: string;
  readonly cellPaddingY: string;
  readonly virtualOverscan: number;
  readonly remeasureRequired: true;
}

export interface EChartsDensityConfig {
  readonly containerPaddingPx: number;
  readonly legendItemGapPx: number;
  readonly titleMarginBottomPx: number;
  readonly kpiCardPaddingPx: number;
  readonly tooltipPaddingPx: readonly [number, number];
  readonly preservePlotAreaReadability: true;
}

export interface MonacoEditorDensityConfig {
  readonly fontSizePx: number;
  readonly lineHeightPx: number;
  readonly toolbarHeightPx: number;
  readonly tabBarHeightPx: number;
  readonly respectsUserFontOverride: boolean;
}

export interface LogViewerDensityConfig {
  readonly lineHeightPx: number;
  readonly fontSize: string;
  readonly virtualItemHeightPx: number;
  readonly badgeHeight: string;
}

export interface ReservedDensityAdapterMap {
  readonly dataTable: DataTableDensityConfig;
  readonly echarts: EChartsDensityConfig;
  readonly monacoEditor: MonacoEditorDensityConfig;
  readonly logViewer: LogViewerDensityConfig;
}

export interface ResolveDensityAdapterOptions {
  /**
   * Optional user-specific Monaco editor font size override.
   * Global density MUST NOT forcibly overwrite an explicit user editor font preference.
   */
  readonly monacoUserFontSizePx?: number;
}

const registeredAdapters = new Map<string, ThirdPartyDensityAdapter>();

/**
 * Registers a specialized component adapter (e.g., TanStack Virtual row re-measurer,
 * ECharts layout updater, Monaco Editor Chrome/font adapter, or Log Viewer) to respond to
 * global density changes without forcing full React subtree subscriptions.
 */
export function registerDensityAdapter(adapter: ThirdPartyDensityAdapter): () => void {
  registeredAdapters.set(adapter.id, adapter);
  return () => {
    const existing = registeredAdapters.get(adapter.id);
    if (existing === adapter) {
      registeredAdapters.delete(adapter.id);
    }
  };
}

export function notifyDensityAdapters(snapshot: DensitySnapshot): void {
  for (const adapter of registeredAdapters.values()) {
    try {
      adapter.onDensityChange(snapshot);
    } catch {
      // Isolate third-party adapter failures so density switching remains resilient.
    }
  }
}

export function getRegisteredDensityAdapterIds(): readonly string[] {
  return Array.from(registeredAdapters.keys());
}

/**
 * Resolves numeric and structural density contracts for future heavy components
 * (TanStack Table/Virtual, ECharts, Monaco Editor, Log Viewer) without prematurely installing them.
 */
export function resolveReservedDensityAdapters(
  mode: DensityMode,
  options: ResolveDensityAdapterOptions = {},
): ReservedDensityAdapterMap {
  const spec = DENSITY_SPECS[mode];
  const m = spec.metricsPx;

  const customEditorFont =
    typeof options.monacoUserFontSizePx === 'number' &&
    Number.isFinite(options.monacoUserFontSizePx) &&
    options.monacoUserFontSizePx >= 10 &&
    options.monacoUserFontSizePx <= 28
      ? Math.round(options.monacoUserFontSizePx)
      : null;

  const editorFontSizePx = customEditorFont ?? m.editorFontSize;
  const editorLineHeightPx =
    customEditorFont !== null
      ? Math.round(
          customEditorFont * (mode === 'compact' ? 1.45 : mode === 'comfortable' ? 1.62 : 1.54),
        )
      : m.editorLineHeight;

  return {
    dataTable: {
      rowHeightPx: m.tableRowHeight,
      headerHeightPx: m.tableHeaderHeight,
      cellPaddingX: spec.tableCellPaddingX,
      cellPaddingY: spec.tableCellPaddingY,
      virtualOverscan: mode === 'compact' ? 10 : mode === 'comfortable' ? 5 : 8,
      remeasureRequired: true,
    },
    echarts: {
      containerPaddingPx: m.chartPadding,
      legendItemGapPx: m.chartLegendGap,
      titleMarginBottomPx: mode === 'compact' ? 6 : mode === 'comfortable' ? 14 : 10,
      kpiCardPaddingPx: m.kpiCardPadding,
      tooltipPaddingPx: mode === 'compact' ? [4, 8] : mode === 'comfortable' ? [8, 12] : [6, 10],
      preservePlotAreaReadability: true,
    },
    monacoEditor: {
      fontSizePx: editorFontSizePx,
      lineHeightPx: editorLineHeightPx,
      toolbarHeightPx: m.toolbarHeight,
      tabBarHeightPx: mode === 'compact' ? 28 : mode === 'comfortable' ? 38 : 32,
      respectsUserFontOverride: customEditorFont !== null,
    },
    logViewer: {
      lineHeightPx: m.logLineHeight,
      fontSize: spec.monoFontSize,
      virtualItemHeightPx: m.logLineHeight,
      badgeHeight: spec.badgeHeight,
    },
  };
}
