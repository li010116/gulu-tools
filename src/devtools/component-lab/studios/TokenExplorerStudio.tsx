import { Check, Copy } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input-extras';
import { useThemeStore } from '@/stores';

type TokenCategory =
  | 'all'
  | 'color'
  | 'typography'
  | 'spacing'
  | 'radius-border'
  | 'shadow-z'
  | 'density'
  | 'icon-motion-material';

interface TokenDescriptor {
  readonly name: string;
  readonly category: Exclude<TokenCategory, 'all'>;
  readonly referenceHint: string;
  readonly isColor?: boolean;
}

const REAL_DESIGN_TOKENS: readonly TokenDescriptor[] = [
  {
    name: '--dt-brand-primary',
    category: 'color',
    referenceHint: 'Primary Cobalt Steel brand',
    isColor: true,
  },
  {
    name: '--dt-brand-accent',
    category: 'color',
    referenceHint: 'Signal Teal secondary accent',
    isColor: true,
  },
  {
    name: '--dt-surface-canvas',
    category: 'color',
    referenceHint: 'Layer 0 app shell canvas',
    isColor: true,
  },
  {
    name: '--dt-surface-subtle',
    category: 'color',
    referenceHint: 'Layer 1 subtle region',
    isColor: true,
  },
  {
    name: '--dt-surface-base',
    category: 'color',
    referenceHint: 'Layer 2 workspace surface',
    isColor: true,
  },
  {
    name: '--dt-surface-elevated',
    category: 'color',
    referenceHint: 'Layer 3 popover / overlay',
    isColor: true,
  },
  {
    name: '--dt-text-primary',
    category: 'color',
    referenceHint: 'Primary text ink',
    isColor: true,
  },
  {
    name: '--dt-text-secondary',
    category: 'color',
    referenceHint: 'Secondary descriptive ink',
    isColor: true,
  },
  {
    name: '--dt-status-success',
    category: 'color',
    referenceHint: 'Semantic success',
    isColor: true,
  },
  {
    name: '--dt-status-warning',
    category: 'color',
    referenceHint: 'Semantic warning',
    isColor: true,
  },
  {
    name: '--dt-status-danger',
    category: 'color',
    referenceHint: 'Semantic destructive/error',
    isColor: true,
  },
  {
    name: '--dt-status-info',
    category: 'color',
    referenceHint: 'Semantic informational',
    isColor: true,
  },
  {
    name: '--dt-glass-bg',
    category: 'color',
    referenceHint: 'CSS Glass background tint',
    isColor: true,
  },
  {
    name: '--dt-acrylic-bg',
    category: 'color',
    referenceHint: 'CSS Acrylic background tint',
    isColor: true,
  },

  { name: '--dt-font-sans', category: 'typography', referenceHint: 'Primary UI sans font stack' },
  { name: '--dt-font-mono', category: 'typography', referenceHint: 'Monospace technical stack' },
  {
    name: '--dt-font-size-display',
    category: 'typography',
    referenceHint: 'Hero / display heading',
  },
  { name: '--dt-font-size-title', category: 'typography', referenceHint: 'Page / dialog title' },
  { name: '--dt-font-size-body', category: 'typography', referenceHint: 'Scaled body text' },
  {
    name: '--dt-font-size-caption',
    category: 'typography',
    referenceHint: 'Caption & helper copy',
  },
  {
    name: '--dt-line-height-body',
    category: 'typography',
    referenceHint: 'Default readable line height',
  },

  { name: '--dt-space-page', category: 'spacing', referenceHint: 'Density-aware page padding' },
  { name: '--dt-space-panel', category: 'spacing', referenceHint: 'Density-aware panel padding' },
  { name: '--dt-space-section', category: 'spacing', referenceHint: 'Vertical section rhythm' },
  { name: '--dt-space-form-gap', category: 'spacing', referenceHint: 'Form row vertical gap' },

  { name: '--dt-radius-sm', category: 'radius-border', referenceHint: 'Small control corner' },
  {
    name: '--dt-radius-md',
    category: 'radius-border',
    referenceHint: 'Default input/button radius',
  },
  {
    name: '--dt-radius-xl',
    category: 'radius-border',
    referenceHint: 'Shell card / dialog radius',
  },
  {
    name: '--dt-border-default',
    category: 'radius-border',
    referenceHint: 'Fluent structural 1px stroke',
    isColor: true,
  },
  {
    name: '--dt-focus-ring-width',
    category: 'radius-border',
    referenceHint: 'Keyboard focus outline width',
  },

  { name: '--dt-shadow-sm', category: 'shadow-z', referenceHint: 'Restrained desktop elevation' },
  { name: '--dt-shadow-lg', category: 'shadow-z', referenceHint: 'Modal / floating shadow' },
  { name: '--dt-z-floating', category: 'shadow-z', referenceHint: 'Floating panel z-index' },
  { name: '--dt-z-modal', category: 'shadow-z', referenceHint: 'Modal / drawer z-index' },
  { name: '--dt-z-toast', category: 'shadow-z', referenceHint: 'Toast queue z-index' },

  { name: '--dt-control-h-sm', category: 'density', referenceHint: 'Small button/input height' },
  { name: '--dt-control-h-md', category: 'density', referenceHint: 'Default control height' },
  { name: '--dt-nav-item-h', category: 'density', referenceHint: 'Sidebar nav item height' },
  { name: '--dt-table-row-h', category: 'density', referenceHint: 'Data table row height' },

  { name: '--dt-icon-md', category: 'icon-motion-material', referenceHint: 'Standard icon size' },
  {
    name: '--dt-icon-stroke',
    category: 'icon-motion-material',
    referenceHint: 'Uniform icon stroke weight',
  },
  {
    name: '--dt-duration-fast',
    category: 'icon-motion-material',
    referenceHint: 'Fast micro-interaction duration',
  },
  {
    name: '--dt-duration-normal',
    category: 'icon-motion-material',
    referenceHint: 'Standard transition duration',
  },
  {
    name: '--dt-ease-standard',
    category: 'icon-motion-material',
    referenceHint: 'Standard desktop easing curve',
  },
];

export function TokenExplorerStudio(): ReactElement {
  const { t } = useTranslation('componentLab');
  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const [category, setCategory] = useState<TokenCategory>('all');
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const lightProbeRef = useRef<HTMLDivElement | null>(null);
  const darkProbeRef = useRef<HTMLDivElement | null>(null);
  const [tokenValues, setTokenValues] = useState<
    Readonly<
      Record<string, { readonly light: string; readonly dark: string; readonly active: string }>
    >
  >({});

  useEffect(() => {
    if (typeof window === 'undefined' || !lightProbeRef.current || !darkProbeRef.current) return;
    const activeStyle = window.getComputedStyle(document.documentElement);
    const lightStyle = window.getComputedStyle(lightProbeRef.current);
    const darkStyle = window.getComputedStyle(darkProbeRef.current);

    const map: Record<string, { light: string; dark: string; active: string }> = {};
    for (const token of REAL_DESIGN_TOKENS) {
      map[token.name] = {
        active: activeStyle.getPropertyValue(token.name).trim() || '—',
        light: lightStyle.getPropertyValue(token.name).trim() || '—',
        dark: darkStyle.getPropertyValue(token.name).trim() || '—',
      };
    }
    setTokenValues(map);
  }, [resolvedTheme]);

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    return REAL_DESIGN_TOKENS.filter((token) => {
      if (category !== 'all' && token.category !== category) return false;
      if (!trimmed) return true;
      return (
        token.name.toLowerCase().includes(trimmed) ||
        token.referenceHint.toLowerCase().includes(trimmed)
      );
    });
  }, [category, query]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1300);
    } catch {
      // Ignore clipboard error.
    }
  };

  return (
    <div className="space-y-(--dt-space-section)">
      {/* Offscreen CSS reference probes reading live CSS stylesheets directly */}
      <div ref={lightProbeRef} aria-hidden="true" className="hidden" data-theme="light" />
      <div ref={darkProbeRef} aria-hidden="true" className="dark hidden" data-theme="dark" />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {(
            [
              'all',
              'color',
              'typography',
              'spacing',
              'radius-border',
              'shadow-z',
              'density',
              'icon-motion-material',
            ] as const
          ).map((cat) => (
            <Button
              key={cat}
              size="xs"
              variant={category === cat ? 'default' : 'outline'}
              onClick={() => setCategory(cat)}
            >
              {t(`tokens.categories.${cat}`)}
            </Button>
          ))}
        </div>

        <SearchInput
          className="w-60"
          debounceMs={100}
          placeholder={t('tokens.searchPlaceholder')}
          value={query}
          onSearch={setQuery}
          onValueChange={setQuery}
        />
      </div>

      <div className="divide-y divide-(--dt-border-subtle) rounded-lg border border-(--dt-border-subtle) bg-(--dt-surface-base)">
        {filtered.map((token) => {
          const resolved = tokenValues[token.name];
          return (
            <div
              key={token.name}
              className="flex flex-col gap-2 px-3 py-2.5 lg:flex-row lg:items-center lg:justify-between"
            >
              <div className="flex min-w-0 items-center gap-3">
                {token.isColor ? (
                  <span
                    className="size-6 shrink-0 rounded-md border border-(--dt-border-strong)"
                    style={{ backgroundColor: `var(${token.name})` }}
                  />
                ) : (
                  <Badge size="sm" variant="outline">
                    {token.category}
                  </Badge>
                )}

                <div className="min-w-0">
                  <div className="font-mono text-xs font-medium text-foreground">{token.name}</div>
                  <div className="text-[11px] text-muted-foreground">{token.referenceHint}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-muted-foreground">
                  <span className="max-w-44 truncate rounded border border-(--dt-border-subtle) px-1.5 py-0.5">
                    L: {resolved?.light ?? '—'}
                  </span>
                  <span className="max-w-44 truncate rounded border border-(--dt-border-subtle) px-1.5 py-0.5">
                    D: {resolved?.dark ?? '—'}
                  </span>
                </div>

                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => void handleCopy(`${token.name}-var`, `var(${token.name})`)}
                >
                  {copiedId === `${token.name}-var` ? (
                    <Check className="size-3 text-(--dt-status-success)" />
                  ) : (
                    <Copy className="size-3" />
                  )}
                  var()
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() =>
                    void handleCopy(`${token.name}-val`, resolved?.active ?? `var(${token.name})`)
                  }
                >
                  {copiedId === `${token.name}-val` ? (
                    <Check className="size-3 text-(--dt-status-success)" />
                  ) : (
                    <Copy className="size-3" />
                  )}
                  {t('tokens.copyValue')}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
