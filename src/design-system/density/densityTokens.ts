/**
 * Global Interface Density token specifications for Compact, Standard, and Comfortable presets.
 * Non-linear desktop ergonomics calibrated for data-dense tooling, WCAG 2.2 AA touch/click targets,
 * Windows high-DPI rendering, and multi-language CJK/Latin typography.
 */

export const DENSITY_MODES = ['compact', 'standard', 'comfortable'] as const;
export type DensityMode = (typeof DENSITY_MODES)[number];

export const DEFAULT_DENSITY_MODE: DensityMode = 'standard';

export type DensitySyncSource = 'init' | 'local' | 'reset' | 'cross-window';

export interface DensitySpec {
  readonly mode: DensityMode;
  /* Typography */
  readonly bodyFontSize: string;
  readonly secondaryFontSize: string;
  readonly tableFontSize: string;
  readonly captionFontSize: string;
  readonly labelFontSize: string;
  readonly monoFontSize: string;
  readonly bodyLineHeight: number;
  readonly tightLineHeight: number;
  /* Controls */
  readonly controlHeightXs: string;
  readonly controlHeightSm: string;
  readonly controlHeightMd: string;
  readonly controlHeightLg: string;
  readonly controlHeightXl: string;
  readonly controlPaddingXMd: string;
  readonly checkboxSize: string;
  readonly radioSize: string;
  readonly switchWidth: string;
  readonly switchHeight: string;
  /* Layout */
  readonly pagePadding: string;
  readonly panelPadding: string;
  readonly sectionGap: string;
  readonly formGap: string;
  readonly cardGap: string;
  readonly toolbarGap: string;
  readonly groupGap: string;
  readonly inlineGap: string;
  /* Navigation */
  readonly navItemHeight: string;
  readonly navItemGap: string;
  readonly tabsHeight: string;
  readonly menuItemHeight: string;
  readonly navIconSize: string;
  readonly breadcrumbGap: string;
  readonly toolbarHeight: string;
  /* Data Display */
  readonly tableHeaderHeight: string;
  readonly tableRowHeight: string;
  readonly tableCellPaddingX: string;
  readonly tableCellPaddingY: string;
  readonly listItemHeight: string;
  readonly treeNodeHeight: string;
  readonly inspectorRowHeight: string;
  readonly badgeHeight: string;
  /* Floating UI */
  readonly tooltipPaddingX: string;
  readonly tooltipPaddingY: string;
  readonly popoverPadding: string;
  readonly dialogPadding: string;
  readonly floatingToolbarHeight: string;
  readonly quickPanelGap: string;
  /* Numeric measurements (px) for virtualizers, canvas charts, and editors */
  readonly metricsPx: {
    readonly controlHeightXs: number;
    readonly controlHeightSm: number;
    readonly controlHeightMd: number;
    readonly controlHeightLg: number;
    readonly tableHeaderHeight: number;
    readonly tableRowHeight: number;
    readonly listItemHeight: number;
    readonly treeNodeHeight: number;
    readonly inspectorRowHeight: number;
    readonly navItemHeight: number;
    readonly toolbarHeight: number;
    readonly virtualRowHeight: number;
    readonly editorFontSize: number;
    readonly editorLineHeight: number;
    readonly logLineHeight: number;
    readonly chartPadding: number;
    readonly chartLegendGap: number;
    readonly kpiCardPadding: number;
  };
}

export const DENSITY_SPECS: Record<DensityMode, DensitySpec> = {
  compact: {
    mode: 'compact',
    bodyFontSize: '12.5px',
    secondaryFontSize: '12px',
    tableFontSize: '12px',
    captionFontSize: '11.5px',
    labelFontSize: '11px',
    monoFontSize: '11.5px',
    bodyLineHeight: 1.4,
    tightLineHeight: 1.25,
    controlHeightXs: '24px',
    controlHeightSm: '26px',
    controlHeightMd: '28px',
    controlHeightLg: '34px',
    controlHeightXl: '38px',
    controlPaddingXMd: '10px',
    checkboxSize: '14px',
    radioSize: '14px',
    switchWidth: '28px',
    switchHeight: '16px',
    pagePadding: '14px',
    panelPadding: '12px',
    sectionGap: '12px',
    formGap: '8px',
    cardGap: '10px',
    toolbarGap: '6px',
    groupGap: '14px',
    inlineGap: '6px',
    navItemHeight: '28px',
    navItemGap: '2px',
    tabsHeight: '26px',
    menuItemHeight: '26px',
    navIconSize: '14px',
    breadcrumbGap: '4px',
    toolbarHeight: '36px',
    tableHeaderHeight: '28px',
    tableRowHeight: '30px',
    tableCellPaddingX: '10px',
    tableCellPaddingY: '4px',
    listItemHeight: '28px',
    treeNodeHeight: '24px',
    inspectorRowHeight: '26px',
    badgeHeight: '18px',
    tooltipPaddingX: '6px',
    tooltipPaddingY: '3px',
    popoverPadding: '10px',
    dialogPadding: '14px',
    floatingToolbarHeight: '32px',
    quickPanelGap: '6px',
    metricsPx: {
      controlHeightXs: 24,
      controlHeightSm: 26,
      controlHeightMd: 28,
      controlHeightLg: 34,
      tableHeaderHeight: 28,
      tableRowHeight: 30,
      listItemHeight: 28,
      treeNodeHeight: 24,
      inspectorRowHeight: 26,
      navItemHeight: 28,
      toolbarHeight: 36,
      virtualRowHeight: 30,
      editorFontSize: 12,
      editorLineHeight: 18,
      logLineHeight: 18,
      chartPadding: 10,
      chartLegendGap: 8,
      kpiCardPadding: 10,
    },
  },
  standard: {
    mode: 'standard',
    bodyFontSize: '13.5px',
    secondaryFontSize: '13px',
    tableFontSize: '13px',
    captionFontSize: '12px',
    labelFontSize: '12px',
    monoFontSize: '12.5px',
    bodyLineHeight: 1.5,
    tightLineHeight: 1.32,
    controlHeightXs: '26px',
    controlHeightSm: '28px',
    controlHeightMd: '32px',
    controlHeightLg: '38px',
    controlHeightXl: '42px',
    controlPaddingXMd: '12px',
    checkboxSize: '16px',
    radioSize: '16px',
    switchWidth: '32px',
    switchHeight: '18px',
    pagePadding: '20px',
    panelPadding: '16px',
    sectionGap: '18px',
    formGap: '12px',
    cardGap: '14px',
    toolbarGap: '8px',
    groupGap: '20px',
    inlineGap: '10px',
    navItemHeight: '34px',
    navItemGap: '4px',
    tabsHeight: '30px',
    menuItemHeight: '30px',
    navIconSize: '16px',
    breadcrumbGap: '6px',
    toolbarHeight: '44px',
    tableHeaderHeight: '34px',
    tableRowHeight: '38px',
    tableCellPaddingX: '12px',
    tableCellPaddingY: '6px',
    listItemHeight: '36px',
    treeNodeHeight: '30px',
    inspectorRowHeight: '32px',
    badgeHeight: '20px',
    tooltipPaddingX: '8px',
    tooltipPaddingY: '4px',
    popoverPadding: '14px',
    dialogPadding: '20px',
    floatingToolbarHeight: '38px',
    quickPanelGap: '10px',
    metricsPx: {
      controlHeightXs: 26,
      controlHeightSm: 28,
      controlHeightMd: 32,
      controlHeightLg: 38,
      tableHeaderHeight: 34,
      tableRowHeight: 38,
      listItemHeight: 36,
      treeNodeHeight: 30,
      inspectorRowHeight: 32,
      navItemHeight: 34,
      toolbarHeight: 44,
      virtualRowHeight: 38,
      editorFontSize: 13,
      editorLineHeight: 20,
      logLineHeight: 21,
      chartPadding: 14,
      chartLegendGap: 12,
      kpiCardPadding: 14,
    },
  },
  comfortable: {
    mode: 'comfortable',
    bodyFontSize: '14.5px',
    secondaryFontSize: '14px',
    tableFontSize: '14px',
    captionFontSize: '13px',
    labelFontSize: '12.5px',
    monoFontSize: '13.5px',
    bodyLineHeight: 1.58,
    tightLineHeight: 1.38,
    controlHeightXs: '30px',
    controlHeightSm: '34px',
    controlHeightMd: '38px',
    controlHeightLg: '44px',
    controlHeightXl: '48px',
    controlPaddingXMd: '16px',
    checkboxSize: '18px',
    radioSize: '18px',
    switchWidth: '38px',
    switchHeight: '22px',
    pagePadding: '28px',
    panelPadding: '22px',
    sectionGap: '26px',
    formGap: '16px',
    cardGap: '20px',
    toolbarGap: '12px',
    groupGap: '28px',
    inlineGap: '12px',
    navItemHeight: '40px',
    navItemGap: '6px',
    tabsHeight: '36px',
    menuItemHeight: '36px',
    navIconSize: '18px',
    breadcrumbGap: '8px',
    toolbarHeight: '52px',
    tableHeaderHeight: '40px',
    tableRowHeight: '46px',
    tableCellPaddingX: '16px',
    tableCellPaddingY: '10px',
    listItemHeight: '44px',
    treeNodeHeight: '36px',
    inspectorRowHeight: '38px',
    badgeHeight: '24px',
    tooltipPaddingX: '10px',
    tooltipPaddingY: '6px',
    popoverPadding: '18px',
    dialogPadding: '26px',
    floatingToolbarHeight: '44px',
    quickPanelGap: '14px',
    metricsPx: {
      controlHeightXs: 30,
      controlHeightSm: 34,
      controlHeightMd: 38,
      controlHeightLg: 44,
      tableHeaderHeight: 40,
      tableRowHeight: 46,
      listItemHeight: 44,
      treeNodeHeight: 36,
      inspectorRowHeight: 38,
      navItemHeight: 40,
      toolbarHeight: 52,
      virtualRowHeight: 46,
      editorFontSize: 14,
      editorLineHeight: 22,
      logLineHeight: 25,
      chartPadding: 20,
      chartLegendGap: 16,
      kpiCardPadding: 20,
    },
  },
} as const;
