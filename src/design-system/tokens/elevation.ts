export interface ElevationLevelSpec {
  readonly level: 0 | 1 | 2 | 3 | 4;
  readonly id: 'base' | 'surface' | 'raised' | 'overlay' | 'modal';
  readonly shadowVar: string;
  readonly surfaceVar: string;
  readonly borderVar: string;
}

export const ELEVATION_LEVELS: readonly ElevationLevelSpec[] = [
  {
    level: 0,
    id: 'base',
    shadowVar: '--dt-shadow-none',
    surfaceVar: '--dt-surface-canvas',
    borderVar: '--dt-border-subtle',
  },
  {
    level: 1,
    id: 'surface',
    shadowVar: '--dt-shadow-xs',
    surfaceVar: '--dt-surface-base',
    borderVar: '--dt-border-default',
  },
  {
    level: 2,
    id: 'raised',
    shadowVar: '--dt-shadow-sm',
    surfaceVar: '--dt-surface-base',
    borderVar: '--dt-border-strong',
  },
  {
    level: 3,
    id: 'overlay',
    shadowVar: '--dt-shadow-md',
    surfaceVar: '--dt-surface-elevated',
    borderVar: '--dt-border-strong',
  },
  {
    level: 4,
    id: 'modal',
    shadowVar: '--dt-shadow-lg',
    surfaceVar: '--dt-surface-elevated',
    borderVar: '--dt-border-strong',
  },
] as const;
