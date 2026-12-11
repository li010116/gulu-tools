import { CheckCircle2, Layers, Sparkles } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { DensityToggle, ThemeSelector, ThemeToggle } from '@/components/settings';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/components/ui/card';
import { DENSITY_SPECS } from '@/design-system/density';
import { useDensityStore, useThemeStore } from '@/stores';

/**
 * Independent secondary window view (`/theme-window`) used to verify real-time
 * cross-window theme and interface density synchronization, native title bar sync, and ordered revisions.
 */
export function ThemeSyncWindowPage(): ReactElement {
  const { t } = useTranslation(['theme', 'settings']);
  const mode = useThemeStore((state) => state.mode);
  const systemTheme = useThemeStore((state) => state.systemTheme);
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const revision = useThemeStore((state) => state.revision);
  const resolvedReducedMotion = useThemeStore((state) => state.resolvedReducedMotion);
  const setThemeMode = useThemeStore((state) => state.setThemeMode);

  const densityMode = useDensityStore((state) => state.mode);
  const densityRevision = useDensityStore((state) => state.revision);
  const setDensityMode = useDensityStore((state) => state.setDensityMode);
  const resetDensityMode = useDensityStore((state) => state.resetDensityMode);

  return (
    <div className="min-h-screen bg-background p-(--dt-space-page) text-foreground">
      <div className="mx-auto max-w-lg space-y-(--dt-space-section)">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <Badge variant="info">
              <Layers aria-hidden="true" />
              {t('theme:syncWindow.windowBadge')}
            </Badge>
            <h1 className="font-heading text-(--dt-font-size-title) font-semibold">
              {t('theme:syncWindow.title')}
            </h1>
            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('theme:syncWindow.subtitle')}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <DensityToggle
              mode={densityMode}
              onSelectMode={(next) => void setDensityMode(next)}
              onResetDefault={() => void resetDensityMode()}
            />
            <ThemeToggle
              mode={mode}
              resolvedTheme={resolvedTheme}
              reducedMotion={resolvedReducedMotion}
              onSelectMode={(next, origin) => void setThemeMode(next, { origin })}
            />
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-(--dt-font-size-section)">
              {t('theme:syncWindow.switchPrompt')}
            </CardTitle>
            <CardDescription className="dt-tabular font-mono">
              {t('theme:section.fields.revision')}: #{revision} · {t('settings:density.title')}: #
              {densityRevision}
            </CardDescription>
          </CardHeader>
          <CardPanel className="space-y-(--dt-space-form-gap)">
            <ThemeSelector
              mode={mode}
              size="sm"
              onSelectMode={(next, origin) => void setThemeMode(next, { origin })}
            />

            <dl className="dt-tabular grid grid-cols-[1fr_auto] gap-y-1.5 rounded-md border bg-muted/40 p-(--dt-space-panel) text-(--dt-font-size-caption)">
              <dt className="text-muted-foreground">{t('theme:section.fields.mode')}</dt>
              <dd className="font-mono font-medium text-foreground">
                {t(`theme:modes.${mode}`)} ({mode})
              </dd>
              <dt className="text-muted-foreground">{t('theme:section.fields.systemTheme')}</dt>
              <dd className="font-mono text-foreground">
                {t(`theme:modes.${systemTheme}`)} ({systemTheme})
              </dd>
              <dt className="text-muted-foreground">{t('theme:section.fields.resolvedTheme')}</dt>
              <dd>
                <Badge variant="success" size="sm" className="font-mono">
                  <CheckCircle2 aria-hidden="true" />
                  {t(`theme:modes.${resolvedTheme}`)}
                </Badge>
              </dd>
              <dt className="text-muted-foreground">{t('settings:density.status.mode')}</dt>
              <dd className="font-mono text-foreground">
                {t(`settings:density.modes.${densityMode}`)} (
                {DENSITY_SPECS[densityMode].controlHeightMd})
              </dd>
            </dl>
          </CardPanel>
        </Card>

        <div
          className="rounded-lg border p-(--dt-space-panel)"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 25%, color-mix(in oklch, var(--dt-brand-primary) 28%, transparent) 0%, transparent 50%), radial-gradient(circle at 80% 75%, color-mix(in oklch, var(--dt-brand-accent) 26%, transparent) 0%, transparent 46%)',
          }}
        >
          <div className="dt-material-glass rounded-lg p-(--dt-space-panel)">
            <p className="flex items-center gap-1.5 text-(--dt-font-size-body) font-medium text-foreground">
              <Sparkles className="size-4 text-primary" aria-hidden="true" />
              {t('theme:syncWindow.glassPreviewTitle')}
            </p>
            <p className="mt-1 text-(--dt-font-size-caption) text-muted-foreground">
              {t('theme:syncWindow.glassPreviewDesc')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
