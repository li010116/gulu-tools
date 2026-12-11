export interface ColorSwatch {
  readonly id: string;
  readonly token: string;
  readonly cssVar: string;
  readonly roleKey: string;
}

export interface ColorGroup {
  readonly id: 'brand' | 'surfaces' | 'text' | 'semantic' | 'borders';
  readonly swatches: readonly ColorSwatch[];
}

export const COLOR_GROUPS: readonly ColorGroup[] = [
  {
    id: 'brand',
    swatches: [
      {
        id: 'primary',
        token: 'brand.primary',
        cssVar: '--dt-brand-primary',
        roleKey: 'colors.roles.primary',
      },
      {
        id: 'primaryHover',
        token: 'brand.primaryHover',
        cssVar: '--dt-brand-primary-hover',
        roleKey: 'colors.roles.primaryHover',
      },
      {
        id: 'primarySoft',
        token: 'brand.primarySoft',
        cssVar: '--dt-brand-primary-soft',
        roleKey: 'colors.roles.primarySoft',
      },
      {
        id: 'accent',
        token: 'brand.accent',
        cssVar: '--dt-brand-accent',
        roleKey: 'colors.roles.accent',
      },
      {
        id: 'accentSoft',
        token: 'brand.accentSoft',
        cssVar: '--dt-brand-accent-soft',
        roleKey: 'colors.roles.accentSoft',
      },
    ],
  },
  {
    id: 'surfaces',
    swatches: [
      {
        id: 'canvas',
        token: 'surface.canvas',
        cssVar: '--dt-surface-canvas',
        roleKey: 'colors.roles.canvas',
      },
      {
        id: 'subtle',
        token: 'surface.subtle',
        cssVar: '--dt-surface-subtle',
        roleKey: 'colors.roles.subtle',
      },
      {
        id: 'base',
        token: 'surface.base',
        cssVar: '--dt-surface-base',
        roleKey: 'colors.roles.base',
      },
      {
        id: 'elevated',
        token: 'surface.elevated',
        cssVar: '--dt-surface-elevated',
        roleKey: 'colors.roles.elevated',
      },
    ],
  },
  {
    id: 'text',
    swatches: [
      {
        id: 'primary',
        token: 'text.primary',
        cssVar: '--dt-text-primary',
        roleKey: 'colors.roles.textPrimary',
      },
      {
        id: 'secondary',
        token: 'text.secondary',
        cssVar: '--dt-text-secondary',
        roleKey: 'colors.roles.textSecondary',
      },
      {
        id: 'muted',
        token: 'text.muted',
        cssVar: '--dt-text-muted',
        roleKey: 'colors.roles.textMuted',
      },
      {
        id: 'onBrand',
        token: 'text.onBrand',
        cssVar: '--dt-text-on-brand',
        roleKey: 'colors.roles.textOnBrand',
      },
    ],
  },
  {
    id: 'semantic',
    swatches: [
      {
        id: 'success',
        token: 'semantic.success',
        cssVar: '--dt-status-success',
        roleKey: 'colors.roles.success',
      },
      {
        id: 'warning',
        token: 'semantic.warning',
        cssVar: '--dt-status-warning',
        roleKey: 'colors.roles.warning',
      },
      {
        id: 'danger',
        token: 'semantic.danger',
        cssVar: '--dt-status-danger',
        roleKey: 'colors.roles.danger',
      },
      {
        id: 'info',
        token: 'semantic.info',
        cssVar: '--dt-status-info',
        roleKey: 'colors.roles.info',
      },
    ],
  },
  {
    id: 'borders',
    swatches: [
      {
        id: 'subtle',
        token: 'border.subtle',
        cssVar: '--dt-border-subtle',
        roleKey: 'colors.roles.borderSubtle',
      },
      {
        id: 'default',
        token: 'border.default',
        cssVar: '--dt-border-default',
        roleKey: 'colors.roles.borderDefault',
      },
      {
        id: 'strong',
        token: 'border.strong',
        cssVar: '--dt-border-strong',
        roleKey: 'colors.roles.borderStrong',
      },
      {
        id: 'focus',
        token: 'border.focus',
        cssVar: '--dt-focus-ring',
        roleKey: 'colors.roles.borderFocus',
      },
    ],
  },
] as const;
