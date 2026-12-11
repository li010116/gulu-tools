/**
 * Component-level semantic CSS custom property names backed by core Design Tokens
 * and Density Tokens so coss ui, Devl, and custom desktop controls stay consistent.
 */
export const COMPONENT_TOKENS = {
  button: {
    heightSm: '--dt-control-h-sm',
    heightMd: '--dt-control-h-md',
    heightLg: '--dt-control-h-lg',
    radius: '--dt-radius-md',
  },
  input: {
    heightSm: '--dt-control-h-sm',
    heightMd: '--dt-control-h-md',
    heightLg: '--dt-control-h-lg',
    radius: '--dt-radius-md',
    background: '--dt-surface-input',
    border: '--dt-border-input',
  },
  card: {
    radius: '--dt-radius-lg',
    padding: '--dt-space-panel',
    background: '--dt-surface-base',
    border: '--dt-border-default',
  },
  table: {
    rowHeight: '--dt-table-row-h',
    headerHeight: '--dt-control-h-md',
    cellPaddingX: '--dt-table-cell-px',
  },
  navigation: {
    itemHeight: '--dt-nav-item-h',
    toolbarHeight: '--dt-toolbar-h',
  },
  overlay: {
    radius: '--dt-radius-lg',
    modalRadius: '--dt-radius-xl',
    shadow: '--dt-shadow-md',
    modalShadow: '--dt-shadow-lg',
  },
} as const;
