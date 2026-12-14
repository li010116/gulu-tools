import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BRAND_ICON_NAMES,
  BrandIcon,
  DEFAULT_ICON_RUNTIME_CONFIG,
  GlassIcon,
  ICON_STATUS_LIST,
  IconConfigProvider,
  JiggiconAdapter,
  StatusIcon,
  SystemFileIcon,
  resolveSystemFallbackIcon,
  shouldPlayIconAnimation,
  shouldRenderGlassLayers,
  type IconRuntimeConfig,
} from '@/components/icons';
import { ICON_CATALOG } from '@/components/icons/static/iconCatalog';
import { ICON_GLASS_MIN_FULL_SIZE, ICON_SIZES, resolveIconSizePx } from '@/design-system/tokens';
import { i18n } from '@/i18n';
import { DEFAULT_EFFECTS_PREFERENCES, useEffectsStore } from '@/stores';

const ROOT = resolve(import.meta.dirname, '..');

function walkTsFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walkTsFiles(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry)) {
      acc.push(full);
    }
  }
  return acc;
}

function renderWithProviders(
  node: React.ReactElement,
  config: Partial<IconRuntimeConfig> = {},
): string {
  const merged: IconRuntimeConfig = {
    ...DEFAULT_ICON_RUNTIME_CONFIG,
    ...config,
  };
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(IconConfigProvider, { value: merged }, node),
    ),
  );
}

describe('TASK-008 Static & Animated Icon System', () => {
  beforeEach(() => {
    useEffectsStore.setState({
      ...DEFAULT_EFFECTS_PREFERENCES,
      windowVisible: true,
      revision: 0,
      initialized: false,
      lastError: null,
    });
  });

  it('prevents full-library barrel imports that break tree shaking', () => {
    const srcFiles = walkTsFiles(resolve(ROOT, 'src'));
    for (const file of srcFiles) {
      const content = readFileSync(file, 'utf8');
      expect(content).not.toMatch(/import\s+\*\s+as\s+\w+\s+from\s+['"]lucide-react['"]/);
      expect(content).not.toMatch(/import\s+\*\s+as\s+\w+\s+from\s+['"]jiggicons-react['"]/);
      expect(content).not.toMatch(/^import\s+(?!type\b).*from\s+['"]jiggicons-react['"]/m);
    }

    const iconsIndex = readFileSync(resolve(ROOT, 'src/components/icons/index.ts'), 'utf8');
    expect(iconsIndex).not.toContain('ICON_CATALOG');
  });

  it('covers all 6 semantic catalog categories and standard token sizes', () => {
    const categories = new Set(ICON_CATALOG.map((item) => item.category));
    expect(categories).toEqual(
      new Set(['navigation', 'actions', 'desktop', 'system-network', 'devtools', 'capture']),
    );
    expect(ICON_CATALOG.filter((item) => item.category === 'navigation').length).toBe(10);
    expect(resolveIconSizePx('xs')).toBe(ICON_SIZES.xs);
    expect(resolveIconSizePx('3xl')).toBe(ICON_SIZES['3xl']);
    expect(resolveIconSizePx(28)).toBe(28);
  });

  it('enforces animation and glass material degradation rules accurately', () => {
    const base = DEFAULT_ICON_RUNTIME_CONFIG;

    expect(shouldPlayIconAnimation(base, { trigger: 'hover', essential: false })).toBe(true);
    expect(
      shouldPlayIconAnimation(
        { ...base, reducedMotion: true },
        { trigger: 'hover', essential: true },
      ),
    ).toBe(false);
    expect(
      shouldPlayIconAnimation(
        { ...base, windowVisible: false },
        { trigger: 'loop', essential: true },
      ),
    ).toBe(false);
    expect(
      shouldPlayIconAnimation(
        { ...base, pauseNonEssentialAnimations: true },
        { trigger: 'hover', essential: false },
      ),
    ).toBe(false);
    expect(
      shouldPlayIconAnimation(
        { ...base, pauseNonEssentialAnimations: true },
        { trigger: 'loop', essential: true, inView: true },
      ),
    ).toBe(true);
    expect(shouldPlayIconAnimation(base, { trigger: 'loop', essential: true, inView: false })).toBe(
      false,
    );
    expect(
      shouldPlayIconAnimation(
        { ...base, lowPerformanceMode: true },
        { trigger: 'loop', inView: true },
      ),
    ).toBe(false);

    expect(shouldRenderGlassLayers(base, ICON_GLASS_MIN_FULL_SIZE)).toBe(true);
    expect(shouldRenderGlassLayers(base, 16)).toBe(false);
    expect(shouldRenderGlassLayers({ ...base, highContrast: true }, 24)).toBe(false);
    expect(shouldRenderGlassLayers({ ...base, forcedColors: true }, 24)).toBe(false);
    expect(shouldRenderGlassLayers({ ...base, lowPerformanceMode: true }, 24)).toBe(false);
    expect(shouldRenderGlassLayers({ ...base, glassIcons: false }, 24)).toBe(false);
  });

  it('isolates SVG <defs> IDs across repeated GlassIcon instances and degrades cleanly', () => {
    const multiGlassHtml = renderWithProviders(
      createElement(
        'div',
        null,
        createElement(GlassIcon, { name: 'process', size: 'xl' }),
        createElement(GlassIcon, { name: 'process', size: 'xl' }),
      ),
    );

    const matches = Array.from(multiGlassHtml.matchAll(/id="(dt-glass-plate-[^"]+)"/g)).map(
      (m) => m[1],
    );
    expect(matches.length).toBe(2);
    expect(matches[0]).not.toBe(matches[1]);

    const degradedHtml = renderWithProviders(
      createElement(GlassIcon, { name: 'process', size: 'xl' }),
      { highContrast: true },
    );
    expect(degradedHtml).not.toContain('data-slot="glass-icon"');
    expect(degradedHtml).toContain('data-slot="icon"');
  });

  it('renders all 17 statuses, 13 brand marks, JiggiconAdapter fallbacks, and native file fallbacks', () => {
    expect(ICON_STATUS_LIST.length).toBe(17);
    for (const status of ICON_STATUS_LIST) {
      const html = renderWithProviders(createElement(StatusIcon, { status, showLabel: true }));
      expect(html).toContain(`data-status="${status}"`);
      expect(html).toContain('role="status"');
    }

    expect(BRAND_ICON_NAMES.length).toBe(13);
    for (const brand of BRAND_ICON_NAMES) {
      const html = renderWithProviders(
        createElement(BrandIcon, { brand, preserveColor: true, label: brand }),
      );
      expect(html).toContain(`data-brand="${brand}"`);
      expect(html).toContain('role="img"');
    }

    const forcedBrandHtml = renderWithProviders(
      createElement(BrandIcon, { brand: 'docker', preserveColor: true }),
      { forcedColors: true },
    );
    expect(forcedBrandHtml).toContain('fill="currentColor"');

    const jiggGlassHtml = renderWithProviders(
      createElement(JiggiconAdapter, { name: 'folder', variant: 'glass', size: 'xl' }),
    );
    expect(jiggGlassHtml).toContain('data-variant="glass"');

    const jiggHcHtml = renderWithProviders(
      createElement(JiggiconAdapter, { name: 'folder', variant: 'glass', size: 'xl' }),
      { highContrast: true },
    );
    expect(jiggHcHtml).toContain('data-variant="outline"');

    const exeHtml = renderWithProviders(
      createElement(SystemFileIcon, { descriptor: { kind: 'exe', extension: 'exe' } }),
    );
    expect(exeHtml).toContain('data-native-kind="exe"');
    expect(resolveSystemFallbackIcon({ kind: 'file', extension: '.json' })).toBeDefined();
  });

  it('updates and resets useEffectsStore preferences monotonically', async () => {
    await useEffectsStore.getState().updateEffects({
      animatedIcons: false,
      lowPerformanceMode: true,
    });
    expect(useEffectsStore.getState().animatedIcons).toBe(false);
    expect(useEffectsStore.getState().lowPerformanceMode).toBe(true);
    expect(useEffectsStore.getState().revision).toBe(1);

    await useEffectsStore.getState().resetEffects();
    expect(useEffectsStore.getState().animatedIcons).toBe(true);
    expect(useEffectsStore.getState().lowPerformanceMode).toBe(false);
    expect(useEffectsStore.getState().revision).toBe(2);
  });
});
