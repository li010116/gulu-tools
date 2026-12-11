import { CheckCircle2, Contrast, Layers, Sparkles } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/components/ui/card';
import {
  DENSITY_MODES,
  DENSITY_SPECS,
  GLASS_SHADER_PRESETS,
  MATERIAL_QUALITY_BUDGETS,
  type DensityMode,
  type MaterialQualityTier,
  type ResolvedTheme,
} from '@/design-system';

interface MaterialsSectionProps {
  readonly resolvedTheme: ResolvedTheme;
  readonly density: DensityMode;
  readonly materialQuality: MaterialQualityTier;
}

export function MaterialsSection({
  resolvedTheme,
  density,
  materialQuality,
}: MaterialsSectionProps): ReactElement {
  const { t } = useTranslation('designSystem');
  const activeShaderPreset = GLASS_SHADER_PRESETS[resolvedTheme];
  const activeBudget = MATERIAL_QUALITY_BUDGETS[materialQuality];

  return (
    <div className="space-y-(--dt-space-section)">
      {/* Three Density Comparison */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
            <Layers className="size-4 text-primary" aria-hidden="true" />
            {t('materials.densityComparisonTitle')}
          </CardTitle>
          <CardDescription>{t('materials.densityComparisonDescription')}</CardDescription>
        </CardHeader>
        <CardPanel className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {DENSITY_MODES.map((mode) => {
            const spec = DENSITY_SPECS[mode];
            const isActive = mode === density;
            return (
              <div
                key={mode}
                data-density={mode}
                className={
                  isActive
                    ? 'rounded-lg border border-primary bg-(--dt-brand-primary-soft) p-(--dt-space-panel)'
                    : 'rounded-lg border bg-card p-(--dt-space-panel)'
                }
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="font-semibold capitalize text-foreground">{mode}</span>
                  {isActive && (
                    <Badge variant="info">
                      <CheckCircle2 aria-hidden="true" />
                      Active
                    </Badge>
                  )}
                </div>
                <dl className="dt-tabular space-y-1.5 text-(--dt-font-size-caption)">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">
                      {t('materials.metrics.controlHeight')}
                    </dt>
                    <dd className="font-mono text-foreground">{spec.controlHeightMd}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">
                      {t('materials.metrics.tableRowHeight')}
                    </dt>
                    <dd className="font-mono text-foreground">{spec.tableRowHeight}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">
                      {t('materials.metrics.navItemHeight')}
                    </dt>
                    <dd className="font-mono text-foreground">{spec.navItemHeight}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">
                      {t('materials.metrics.toolbarHeight')}
                    </dt>
                    <dd className="font-mono text-foreground">{spec.toolbarHeight}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">{t('materials.metrics.panelPadding')}</dt>
                    <dd className="font-mono text-foreground">{spec.panelPadding}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">{t('materials.metrics.bodyFontSize')}</dt>
                    <dd className="font-mono text-foreground">{spec.bodyFontSize}</dd>
                  </div>
                </dl>
              </div>
            );
          })}
        </CardPanel>
      </Card>

      {/* Glass & Material Surfaces + Reserved GLSL Uniforms */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
            <Sparkles className="size-4 text-primary" aria-hidden="true" />
            {t('materials.glassTitle')}
          </CardTitle>
          <CardDescription>{t('materials.glassDescription')}</CardDescription>
        </CardHeader>
        <CardPanel className="space-y-4">
          {/* Technical backdrop grid to demonstrate real translucent refraction/blur */}
          <div
            className="relative overflow-hidden rounded-lg border p-5"
            style={{
              backgroundImage:
                'radial-gradient(circle at 18% 24%, color-mix(in oklch, var(--dt-brand-primary) 26%, transparent) 0%, transparent 45%), radial-gradient(circle at 82% 72%, color-mix(in oklch, var(--dt-brand-accent) 24%, transparent) 0%, transparent 42%), linear-gradient(to right, var(--dt-border-subtle) 1px, transparent 1px), linear-gradient(to bottom, var(--dt-border-subtle) 1px, transparent 1px)',
              backgroundSize: '100% 100%, 100% 100%, 24px 24px, 24px 24px',
            }}
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="dt-material-solid rounded-lg p-4">
                <p className="font-semibold text-foreground">
                  {t('materials.surfaces.solidTitle')}
                </p>
                <p className="mt-1 text-(--dt-font-size-caption) text-muted-foreground">
                  {t('materials.surfaces.solidDesc')}
                </p>
              </div>

              <div className="dt-material-mica rounded-lg p-4">
                <p className="font-semibold text-foreground">{t('materials.surfaces.micaTitle')}</p>
                <p className="mt-1 text-(--dt-font-size-caption) text-muted-foreground">
                  {t('materials.surfaces.micaDesc')}
                </p>
              </div>

              <div className="dt-material-acrylic rounded-lg p-4">
                <p className="font-semibold text-foreground">
                  {t('materials.surfaces.acrylicTitle')}
                </p>
                <p className="mt-1 text-(--dt-font-size-caption) text-muted-foreground">
                  {t('materials.surfaces.acrylicDesc')}
                </p>
              </div>

              <div className="dt-material-glass rounded-lg p-4">
                <p className="font-semibold text-foreground">
                  {t('materials.surfaces.glassTitle')}
                </p>
                <p className="mt-1 text-(--dt-font-size-caption) text-muted-foreground">
                  {t('materials.surfaces.glassDesc')}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-lg border bg-muted/40 p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-(--dt-font-size-caption) font-semibold text-foreground">
                {t('materials.shaderSpecTitle', { theme: resolvedTheme })}
              </h3>
              <span className="dt-tabular font-mono text-[11px] text-muted-foreground">
                {t('materials.shaderBudgetLabel', {
                  shader: activeBudget.shaderEnabled
                    ? t('materials.shaderEnabled')
                    : t('materials.shaderDisabled'),
                  blur: activeBudget.cssBackdropBlurPx,
                  scale: activeBudget.renderScale,
                  fps: activeBudget.maxFps,
                })}
              </span>
            </div>
            <div className="dt-tabular grid grid-cols-2 gap-2 font-mono text-xs sm:grid-cols-3 lg:grid-cols-5">
              {Object.entries(activeShaderPreset).map(([key, val]) => (
                <div key={key} className="rounded-sm border bg-card px-2.5 py-1.5">
                  <div className="text-[11px] text-muted-foreground">{key}</div>
                  <div className="text-foreground">
                    {Array.isArray(val) ? `[${val.join(', ')}]` : String(val)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </CardPanel>
      </Card>

      {/* Side-by-side Light & Dark Verification */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
            <Contrast className="size-4 text-primary" aria-hidden="true" />
            {t('materials.themeDualTitle')}
          </CardTitle>
          <CardDescription>{t('materials.themeDualDescription')}</CardDescription>
        </CardHeader>
        <CardPanel className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {(['light', 'dark'] as const).map((mode) => (
            <div
              key={mode}
              data-theme={mode}
              className="rounded-lg border bg-background p-4 text-foreground"
            >
              <div className="mb-3 flex items-center justify-between">
                <span className="font-mono text-xs font-semibold uppercase">{mode}</span>
                <Badge variant="success">
                  <CheckCircle2 aria-hidden="true" />
                  AA+
                </Badge>
              </div>
              <div className="space-y-3 rounded-md border bg-card p-3 shadow-xs">
                <p className="font-medium text-card-foreground">
                  {t('typography.samples.section')}
                </p>
                <p className="text-(--dt-font-size-caption) text-muted-foreground">
                  {t('typography.samples.caption')}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm">{t('components.buttons.primary')}</Button>
                  <Button size="sm" variant="outline">
                    {t('components.buttons.outline')}
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </CardPanel>
      </Card>
    </div>
  );
}
