export type AccentPresetId = 'cobalt' | 'teal' | 'indigo' | 'emerald' | 'amber' | 'rose';

export type AccentColorValue = AccentPresetId | `#${string}`;

export type UiFontPreset = 'system' | 'segoe' | 'yahei';
export type MonoFontPreset = 'cascadia' | 'jetbrains' | 'consolas' | 'system';
export type UiFontScale = 90 | 100 | 110 | 120;

export interface AccentPresetMeta {
  readonly id: AccentPresetId;
  readonly swatchHex: string;
  readonly lightPrimary: string;
  readonly darkPrimary: string;
}

export const ACCENT_PRESETS: readonly AccentPresetMeta[] = [
  {
    id: 'cobalt',
    swatchHex: '#1f6feb',
    lightPrimary: 'oklch(0.5 0.165 248)',
    darkPrimary: 'oklch(0.6 0.16 246)',
  },
  {
    id: 'teal',
    swatchHex: '#0d9488',
    lightPrimary: 'oklch(0.54 0.12 184)',
    darkPrimary: 'oklch(0.67 0.12 184)',
  },
  {
    id: 'indigo',
    swatchHex: '#4f46e5',
    lightPrimary: 'oklch(0.5 0.195 274)',
    darkPrimary: 'oklch(0.64 0.18 274)',
  },
  {
    id: 'emerald',
    swatchHex: '#059669',
    lightPrimary: 'oklch(0.53 0.14 158)',
    darkPrimary: 'oklch(0.66 0.14 158)',
  },
  {
    id: 'amber',
    swatchHex: '#d97706',
    lightPrimary: 'oklch(0.58 0.16 62)',
    darkPrimary: 'oklch(0.72 0.155 72)',
  },
  {
    id: 'rose',
    swatchHex: '#e11d48',
    lightPrimary: 'oklch(0.54 0.2 14)',
    darkPrimary: 'oklch(0.66 0.185 16)',
  },
] as const;

export const UI_FONT_SCALES: readonly UiFontScale[] = [90, 100, 110, 120] as const;

export const UI_FONT_STACKS: Record<UiFontPreset, string> = {
  system:
    "'Segoe UI Variable Text', 'Segoe UI Variable', 'Segoe UI', 'Microsoft YaHei UI', system-ui, -apple-system, sans-serif",
  segoe: "'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei UI', sans-serif",
  yahei: "'Microsoft YaHei UI', 'PingFang SC', 'Segoe UI', sans-serif",
};

export const MONO_FONT_STACKS: Record<MonoFontPreset, string> = {
  cascadia: "'Cascadia Code', 'Cascadia Mono', Consolas, ui-monospace, monospace",
  jetbrains: "'JetBrains Mono', 'Cascadia Code', Consolas, ui-monospace, monospace",
  consolas: "Consolas, 'Cascadia Mono', ui-monospace, monospace",
  system: "ui-monospace, Consolas, 'Cascadia Mono', monospace",
};

export const APPEARANCE_MIRROR_STORAGE_KEY = 'desktop-tools.appearance-prefs.v1';

export function isValidHexAccent(value: string): value is `#${string}` {
  return /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function normalizeAccentColor(raw: unknown): AccentColorValue {
  if (typeof raw !== 'string') {
    return 'cobalt';
  }
  const trimmed = raw.trim();
  if (ACCENT_PRESETS.some((p) => p.id === trimmed)) {
    return trimmed as AccentPresetId;
  }
  if (isValidHexAccent(trimmed)) {
    return trimmed.toUpperCase() as `#${string}`;
  }
  return 'cobalt';
}

function computeReadableOnBrandColor(hex: string): string {
  const r = Number.parseInt(hex.slice(1, 3), 16) / 255;
  const g = Number.parseInt(hex.slice(3, 5), 16) / 255;
  const b = Number.parseInt(hex.slice(5, 7), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return luminance > 0.44 ? 'oklch(0.18 0.015 255)' : 'oklch(0.99 0.002 250)';
}

export interface DocumentAppearanceInput {
  readonly accentColor: AccentColorValue;
  readonly uiFontPreset: UiFontPreset;
  readonly uiFontScale: UiFontScale;
  readonly monoFontPreset: MonoFontPreset;
  readonly editorFontSize: number;
  readonly enhancedFocusRing: boolean;
}

const CUSTOM_ACCENT_CSS_PROPS = [
  '--dt-brand-primary',
  '--dt-brand-primary-hover',
  '--dt-brand-primary-active',
  '--dt-brand-primary-soft',
  '--dt-surface-selected',
  '--dt-focus-ring',
  '--dt-text-on-brand',
] as const;

export function applyAppearanceToDocument(input: DocumentAppearanceInput): void {
  if (typeof document === 'undefined' || !document.documentElement) {
    return;
  }
  const root = document.documentElement;
  const accent = normalizeAccentColor(input.accentColor);
  root.dataset.accent = accent.startsWith('#') ? 'custom' : accent;
  root.dataset.enhancedFocus = input.enhancedFocusRing ? 'true' : 'false';

  if (root.style && typeof root.style.setProperty === 'function') {
    if (accent.startsWith('#')) {
      root.style.setProperty('--dt-brand-primary', accent);
      root.style.setProperty(
        '--dt-brand-primary-hover',
        `color-mix(in oklch, ${accent} 88%, black 12%)`,
      );
      root.style.setProperty(
        '--dt-brand-primary-active',
        `color-mix(in oklch, ${accent} 78%, black 22%)`,
      );
      root.style.setProperty(
        '--dt-brand-primary-soft',
        `color-mix(in oklch, ${accent} 13%, transparent)`,
      );
      root.style.setProperty(
        '--dt-surface-selected',
        `color-mix(in oklch, ${accent} 14%, transparent)`,
      );
      root.style.setProperty('--dt-focus-ring', accent);
      root.style.setProperty('--dt-text-on-brand', computeReadableOnBrandColor(accent));
    } else {
      for (const prop of CUSTOM_ACCENT_CSS_PROPS) {
        root.style.removeProperty(prop);
      }
    }

    root.style.setProperty(
      '--dt-font-sans',
      UI_FONT_STACKS[input.uiFontPreset] ?? UI_FONT_STACKS.system,
    );
    root.style.setProperty(
      '--dt-font-mono',
      MONO_FONT_STACKS[input.monoFontPreset] ?? MONO_FONT_STACKS.cascadia,
    );
    root.style.setProperty('--dt-user-font-scale', String((input.uiFontScale || 100) / 100));
    root.style.setProperty(
      '--dt-editor-font-size',
      `${Math.min(20, Math.max(11, Math.round(input.editorFontSize || 13)))}px`,
    );
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(APPEARANCE_MIRROR_STORAGE_KEY, JSON.stringify(input));
    } catch {
      // Ignore storage quota / privacy mode errors.
    }
  }
}
