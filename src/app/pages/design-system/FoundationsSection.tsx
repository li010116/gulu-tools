import { Layers, Palette, Ruler, Type } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/components/ui/card';
import {
  COLOR_GROUPS,
  ELEVATION_LEVELS,
  RADIUS_SCALE,
  SPACING_SCALE,
  TYPOGRAPHY_SCALE,
} from '@/design-system';
import { translateDynamicKey } from '@/i18n';

export function FoundationsSection(): ReactElement {
  const { t } = useTranslation('designSystem');

  return (
    <div className="space-y-(--dt-space-section)">
      {/* Color System */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
            <Palette className="size-4 text-primary" aria-hidden="true" />
            {t('colors.title')}
          </CardTitle>
          <CardDescription>{t('colors.description')}</CardDescription>
        </CardHeader>
        <CardPanel className="space-y-5">
          {COLOR_GROUPS.map((group) => (
            <div key={group.id} className="space-y-2.5">
              <h3 className="text-(--dt-font-size-caption) font-semibold tracking-wide text-muted-foreground uppercase">
                {t(`colors.groups.${group.id}`)}
              </h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {group.swatches.map((swatch) => (
                  <div
                    key={swatch.token}
                    className="flex items-center gap-3 rounded-md border bg-card p-2.5"
                  >
                    <span
                      className="size-9 shrink-0 rounded-sm border border-(--dt-border-strong)"
                      style={{ backgroundColor: `var(${swatch.cssVar})` }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-xs font-medium text-foreground">
                        {swatch.token}
                      </p>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {swatch.cssVar}
                      </p>
                      <p className="truncate text-(--dt-font-size-caption) text-muted-foreground">
                        {translateDynamicKey(`designSystem:${swatch.roleKey}`)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </CardPanel>
      </Card>

      {/* Typography Scale */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
            <Type className="size-4 text-primary" aria-hidden="true" />
            {t('typography.title')}
          </CardTitle>
          <CardDescription>{t('typography.description')}</CardDescription>
        </CardHeader>
        <CardPanel className="divide-y">
          {TYPOGRAPHY_SCALE.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 md:flex-row md:items-baseline md:justify-between"
            >
              <div className="flex flex-wrap items-center gap-2 md:w-56 md:shrink-0">
                <Badge variant="outline" className="font-mono">
                  {item.id}
                </Badge>
                <span className="dt-tabular font-mono text-xs text-muted-foreground">
                  {item.sampleSizePx} / {item.weight}
                </span>
              </div>
              <p
                className={
                  item.monospace
                    ? 'dt-tabular flex-1 font-mono text-foreground'
                    : 'flex-1 text-foreground'
                }
                style={{
                  fontSize: `var(${item.cssSizeVar})`,
                  fontWeight: item.weight,
                  lineHeight: item.lineHeight,
                  letterSpacing: item.tracking,
                }}
              >
                {t(`typography.samples.${item.id}`)}
              </p>
            </div>
          ))}
        </CardPanel>
      </Card>

      {/* Spacing, Radius & Elevation */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
              <Ruler className="size-4 text-primary" aria-hidden="true" />
              {t('spacingRadius.spacingTitle')}
            </CardTitle>
            <CardDescription>{t('spacingRadius.spacingDescription')}</CardDescription>
          </CardHeader>
          <CardPanel className="space-y-2">
            {SPACING_SCALE.map((step) => (
              <div key={step.key} className="flex items-center gap-3 text-xs">
                <span className="dt-tabular w-12 font-mono text-muted-foreground">
                  {step.value}
                </span>
                <span className="w-32 truncate font-mono text-muted-foreground">{step.cssVar}</span>
                <div className="flex-1">
                  <div
                    className="h-2.5 rounded-xs bg-primary/80"
                    style={{ width: `${Math.min(step.px * 3, 180)}px` }}
                  />
                </div>
              </div>
            ))}
          </CardPanel>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
              <Layers className="size-4 text-primary" aria-hidden="true" />
              {t('spacingRadius.radiusTitle')}
            </CardTitle>
            <CardDescription>{t('spacingRadius.radiusDescription')}</CardDescription>
          </CardHeader>
          <CardPanel className="space-y-5">
            <div className="grid grid-cols-3 gap-2.5">
              {RADIUS_SCALE.map((rad) => (
                <div
                  key={rad.key}
                  className="flex flex-col items-center justify-center gap-1.5 border bg-muted/60 p-3 text-center"
                  style={{ borderRadius: `var(${rad.cssVar})` }}
                >
                  <span className="font-mono text-xs font-medium text-foreground">{rad.key}</span>
                  <span className="dt-tabular font-mono text-[11px] text-muted-foreground">
                    {rad.value}
                  </span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ELEVATION_LEVELS.map((elev) => (
                <div
                  key={elev.id}
                  className="flex items-center justify-between rounded-md border px-3 py-2.5 text-xs"
                  style={{
                    backgroundColor: `var(${elev.surfaceVar})`,
                    borderColor: `var(${elev.borderVar})`,
                    boxShadow: `var(${elev.shadowVar})`,
                  }}
                >
                  <span className="font-medium text-foreground">
                    {t(`spacingRadius.elevationLabels.${elev.id}`)}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {elev.shadowVar.replace('--dt-', '')}
                  </span>
                </div>
              ))}
            </div>
          </CardPanel>
        </Card>
      </div>
    </div>
  );
}
