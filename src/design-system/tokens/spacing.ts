export interface SpacingTokenSpec {
  readonly key: string;
  readonly cssVar: string;
  readonly value: string;
  readonly px: number;
}

export const SPACING_SCALE: readonly SpacingTokenSpec[] = [
  { key: '0.5', cssVar: '--dt-space-0-5', value: '2px', px: 2 },
  { key: '1', cssVar: '--dt-space-1', value: '4px', px: 4 },
  { key: '1.5', cssVar: '--dt-space-1-5', value: '6px', px: 6 },
  { key: '2', cssVar: '--dt-space-2', value: '8px', px: 8 },
  { key: '2.5', cssVar: '--dt-space-2-5', value: '10px', px: 10 },
  { key: '3', cssVar: '--dt-space-3', value: '12px', px: 12 },
  { key: '4', cssVar: '--dt-space-4', value: '16px', px: 16 },
  { key: '5', cssVar: '--dt-space-5', value: '20px', px: 20 },
  { key: '6', cssVar: '--dt-space-6', value: '24px', px: 24 },
  { key: '8', cssVar: '--dt-space-8', value: '32px', px: 32 },
  { key: '10', cssVar: '--dt-space-10', value: '40px', px: 40 },
  { key: '12', cssVar: '--dt-space-12', value: '48px', px: 48 },
] as const;

export interface RadiusTokenSpec {
  readonly key: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'full';
  readonly cssVar: string;
  readonly value: string;
}

export const RADIUS_SCALE: readonly RadiusTokenSpec[] = [
  { key: 'xs', cssVar: '--dt-radius-xs', value: '4px' },
  { key: 'sm', cssVar: '--dt-radius-sm', value: '6px' },
  { key: 'md', cssVar: '--dt-radius-md', value: '8px' },
  { key: 'lg', cssVar: '--dt-radius-lg', value: '10px' },
  { key: 'xl', cssVar: '--dt-radius-xl', value: '12px' },
  { key: 'full', cssVar: '--dt-radius-full', value: '9999px' },
] as const;

export const BORDER_WIDTHS = {
  hairline: '1px',
  focus: '2px',
  highContrastFocus: '3px',
} as const;

export const Z_INDEX_SCALE = {
  base: 0,
  sticky: 10,
  header: 20,
  floating: 30,
  popover: 40,
  modal: 50,
  toast: 60,
  tooltip: 70,
} as const;

export type ZIndexLayer = keyof typeof Z_INDEX_SCALE;
