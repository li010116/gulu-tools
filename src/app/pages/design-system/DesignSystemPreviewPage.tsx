import { Contrast, Layers, Sparkles } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { DensitySelector, ThemeSelector } from '@/components/settings';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import {
  MATERIAL_QUALITY_MODES,
  useEffectiveMaterialQuality,
  type MaterialQualityMode,
} from '@/design-system';
import { MaterialStudio } from '@/devtools/material-studio';
import { useDensityStore, useEffectsStore, useThemeStore } from '@/stores';
import { ComponentsSection } from './ComponentsSection';
import { DensitySystemSection } from './DensitySystemSection';
import { FoundationsSection } from './FoundationsSection';
import { IconSystemSection } from './IconSystemSection';
import { InternationalizationSection } from './InternationalizationSection';
import { MaterialsSection } from './MaterialsSection';
import { MotionSystemSection } from './MotionSystemSection';
import { ThemeSystemSection } from './ThemeSystemSection';
import { UiComponentsSection } from './UiComponentsSection';

export function DesignSystemPreviewPage(): ReactElement {
  const { t } = useTranslation('designSystem');
  const mode = useThemeStore((state) => state.mode);
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const resolvedContrast = useThemeStore((state) => state.resolvedContrast);
  const setThemeMode = useThemeStore((state) => state.setThemeMode);
  const setContrastPreference = useThemeStore((state) => state.setContrastPreference);

  const density = useDensityStore((state) => state.mode);
  const setDensityMode = useDensityStore((state) => state.setDensityMode);

  const materialQuality = useEffectsStore((state) => state.materialQuality);
  const updateEffects = useEffectsStore((state) => state.updateEffects);
  const effectiveMaterialQuality = useEffectiveMaterialQuality();
  const [previewRoot, setPreviewRoot] = useState<HTMLDivElement | null>(null);

  const materialLabelMap: Record<MaterialQualityMode, string> = {
    auto: t('controls.materialAuto'),
    off: t('controls.materialOff'),
    low: t('controls.materialLow'),
    balanced: t('controls.materialBalanced'),
    high: t('controls.materialHigh'),
  };

  return (
    <div
      ref={setPreviewRoot}
      className="space-y-(--dt-space-section) rounded-xl border bg-background p-(--dt-space-panel) text-foreground transition-colors duration-(--dt-duration-normal)"
    >
      {/* Header & Controls */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <Badge variant="info" className="font-mono">
              {t('header.eyebrow')}
            </Badge>
            <h2 className="font-heading text-(--dt-font-size-display) font-semibold tracking-tight text-foreground">
              {t('header.title')}
            </h2>
            <p className="max-w-3xl text-(--dt-font-size-body) text-muted-foreground">
              {t('header.subtitle')}
            </p>
          </div>
        </div>

        {/* Global Theme + Scoped Density/Material Controls */}
        <div className="dt-material-mica space-y-3 rounded-lg p-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
            {/* Global Theme Mode */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-(--dt-font-size-caption) font-medium text-muted-foreground">
                {t('controls.themeLabel')}
              </span>
              <ThemeSelector
                mode={mode}
                size="sm"
                onSelectMode={(next, origin) => void setThemeMode(next, { origin })}
              />
            </div>

            {/* Global Density */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-(--dt-font-size-caption) font-medium text-muted-foreground">
                <Layers className="size-3.5" aria-hidden="true" />
                {t('controls.densityLabel')}
              </span>
              <DensitySelector
                mode={density}
                size="sm"
                onSelectMode={(next) => void setDensityMode(next)}
              />
            </div>

            {/* Global Contrast */}
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label={t('controls.contrastLabel')}
            >
              <span className="inline-flex items-center gap-1 text-(--dt-font-size-caption) font-medium text-muted-foreground">
                <Contrast className="size-3.5" aria-hidden="true" />
                {t('controls.contrastLabel')}
              </span>
              <Button
                size="xs"
                variant={resolvedContrast === 'normal' ? 'default' : 'outline'}
                aria-pressed={resolvedContrast === 'normal'}
                onClick={() => setContrastPreference('normal')}
              >
                {t('controls.contrastNormal')}
              </Button>
              <Button
                size="xs"
                variant={resolvedContrast === 'high' ? 'default' : 'outline'}
                aria-pressed={resolvedContrast === 'high'}
                onClick={() => setContrastPreference('high')}
              >
                {t('controls.contrastHigh')}
              </Button>
            </div>

            {/* Global Material Quality */}
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label={t('controls.materialLabel')}
            >
              <span className="inline-flex items-center gap-1 text-(--dt-font-size-caption) font-medium text-muted-foreground">
                <Sparkles className="size-3.5" aria-hidden="true" />
                {t('controls.materialLabel')}
              </span>
              {MATERIAL_QUALITY_MODES.map((tier) => (
                <Button
                  key={tier}
                  size="xs"
                  variant={materialQuality === tier ? 'default' : 'outline'}
                  aria-pressed={materialQuality === tier}
                  onClick={() => void updateEffects({ materialQuality: tier })}
                >
                  {materialLabelMap[tier]}
                </Button>
              ))}
            </div>
          </div>

          <p className="text-(--dt-font-size-caption) text-muted-foreground">
            {t('controls.scopeNote')}
          </p>
        </div>
      </div>

      {/* Main Showcase Tabs */}
      <Tabs defaultValue="materialStudio" className="gap-(--dt-space-form-gap)">
        <TabsList className="flex-wrap">
          <TabsTab value="materialStudio">{t('tabs.materialStudio')}</TabsTab>
          <TabsTab value="motion">{t('tabs.motion')}</TabsTab>
          <TabsTab value="icons">{t('tabs.icons')}</TabsTab>
          <TabsTab value="uiComponents">{t('tabs.uiComponents')}</TabsTab>
          <TabsTab value="density">{t('tabs.density')}</TabsTab>
          <TabsTab value="i18n">{t('tabs.i18n')}</TabsTab>
          <TabsTab value="theme">{t('tabs.theme')}</TabsTab>
          <TabsTab value="foundations">{t('tabs.foundations')}</TabsTab>
          <TabsTab value="components">{t('tabs.components')}</TabsTab>
          <TabsTab value="materials">{t('tabs.materials')}</TabsTab>
        </TabsList>

        <TabsPanel value="materialStudio">
          <MaterialStudio portalContainer={previewRoot} />
        </TabsPanel>

        <TabsPanel value="motion">
          <MotionSystemSection portalContainer={previewRoot} />
        </TabsPanel>

        <TabsPanel value="icons">
          <IconSystemSection portalContainer={previewRoot} />
        </TabsPanel>

        <TabsPanel value="uiComponents">
          <UiComponentsSection portalContainer={previewRoot} />
        </TabsPanel>

        <TabsPanel value="density">
          <DensitySystemSection />
        </TabsPanel>

        <TabsPanel value="i18n">
          <InternationalizationSection portalContainer={previewRoot} />
        </TabsPanel>

        <TabsPanel value="theme">
          <ThemeSystemSection />
        </TabsPanel>

        <TabsPanel value="foundations">
          <FoundationsSection />
        </TabsPanel>

        <TabsPanel value="components">
          <ComponentsSection density={density} portalContainer={previewRoot} />
        </TabsPanel>

        <TabsPanel value="materials">
          <MaterialsSection
            resolvedTheme={resolvedTheme}
            density={density}
            materialQuality={effectiveMaterialQuality}
          />
        </TabsPanel>
      </Tabs>
    </div>
  );
}
