import type { IconTone } from '../types';

export const ICON_TONE_CLASSES: Record<IconTone, string> = {
  default: 'text-current',
  muted: 'text-muted-foreground',
  primary: 'text-primary',
  accent: 'text-(--dt-brand-accent)',
  success: 'text-success-foreground',
  warning: 'text-warning-foreground',
  error: 'text-destructive-foreground',
  info: 'text-info-foreground',
};
