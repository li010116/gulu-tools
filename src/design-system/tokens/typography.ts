export interface TypographyTokenSpec {
  readonly id: 'display' | 'title' | 'section' | 'body' | 'caption' | 'micro' | 'mono';
  readonly cssSizeVar: string;
  readonly sampleSizePx: string;
  readonly weight: number;
  readonly lineHeight: string;
  readonly tracking: string;
  readonly monospace?: boolean;
}

export const FONT_FAMILIES = {
  sans: "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', 'Microsoft YaHei UI', system-ui, -apple-system, sans-serif",
  heading:
    "'Segoe UI Variable Display', 'Segoe UI Variable', 'Segoe UI', 'Microsoft YaHei UI', system-ui, -apple-system, sans-serif",
  mono: "'Cascadia Code', 'Cascadia Mono', 'JetBrains Mono', Consolas, ui-monospace, monospace",
} as const;

export const TYPOGRAPHY_SCALE: readonly TypographyTokenSpec[] = [
  {
    id: 'display',
    cssSizeVar: '--dt-font-size-display',
    sampleSizePx: '24px',
    weight: 600,
    lineHeight: '1.33',
    tracking: '-0.02em',
  },
  {
    id: 'title',
    cssSizeVar: '--dt-font-size-title',
    sampleSizePx: '18px',
    weight: 600,
    lineHeight: '1.4',
    tracking: '-0.015em',
  },
  {
    id: 'section',
    cssSizeVar: '--dt-font-size-section',
    sampleSizePx: '15px',
    weight: 600,
    lineHeight: '1.45',
    tracking: '-0.01em',
  },
  {
    id: 'body',
    cssSizeVar: '--dt-font-size-body',
    sampleSizePx: '12.5–14.5px',
    weight: 400,
    lineHeight: '1.5',
    tracking: '0',
  },
  {
    id: 'caption',
    cssSizeVar: '--dt-font-size-caption',
    sampleSizePx: '11.5–13px',
    weight: 400,
    lineHeight: '1.45',
    tracking: '0',
  },
  {
    id: 'micro',
    cssSizeVar: '--dt-font-size-micro',
    sampleSizePx: '11px',
    weight: 500,
    lineHeight: '1.35',
    tracking: '0.02em',
  },
  {
    id: 'mono',
    cssSizeVar: '--dt-font-size-mono',
    sampleSizePx: '12–13px',
    weight: 400,
    lineHeight: '1.5',
    tracking: '0',
    monospace: true,
  },
] as const;
