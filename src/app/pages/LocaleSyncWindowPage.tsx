import { CheckCircle2, Globe } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DensityToggle,
  LanguageSelector,
  LanguageToggle,
  ThemeToggle,
} from '@/components/settings';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/components/ui/card';
import { DENSITY_SPECS } from '@/design-system/density';
import { LOCALE_REGISTRY } from '@/i18n';
import { formatFileSize, formatNetworkRate, formatRelativeTime } from '@/i18n/formatters';
import { useDensityStore, useLocaleStore, useThemeStore } from '@/stores';

const SAMPLE_REF_MS = Date.UTC(2026, 11, 11, 6, 30, 0);

/**
 * Independent secondary window view (`/i18n-window`) used to verify real-time
 * cross-window language synchronization, native window title sync, and theme continuity.
 */
export function LocaleSyncWindowPage(): ReactElement {
  const { t } = useTranslation('settings');
  const mode = useLocaleStore((state) => state.mode);
  const systemLocale = useLocaleStore((state) => state.systemLocale);
  const resolvedLocale = useLocaleStore((state) => state.resolvedLocale);
  const formattingLocale = useLocaleStore((state) => state.formattingLocale);
  const loading = useLocaleStore((state) => state.loading);
  const revision = useLocaleStore((state) => state.revision);
  const setLanguageMode = useLocaleStore((state) => state.setLanguageMode);

  const themeMode = useThemeStore((state) => state.mode);
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const reducedMotion = useThemeStore((state) => state.resolvedReducedMotion);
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
              <Globe aria-hidden="true" />
              {t('language.syncWindow.badge')}
            </Badge>
            <h1 className="font-heading text-(--dt-font-size-title) font-semibold">
              {t('language.syncWindow.title')}
            </h1>
            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('language.syncWindow.subtitle')}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <DensityToggle
              mode={densityMode}
              onSelectMode={(next) => void setDensityMode(next)}
              onResetDefault={() => void resetDensityMode()}
            />
            <LanguageToggle
              mode={mode}
              resolvedLocale={resolvedLocale}
              loading={loading}
              onSelectMode={(next) => void setLanguageMode(next)}
            />
            <ThemeToggle
              mode={themeMode}
              resolvedTheme={resolvedTheme}
              reducedMotion={reducedMotion}
              onSelectMode={(next, origin) => void setThemeMode(next, { origin })}
            />
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-(--dt-font-size-section)">
              {t('language.syncWindow.switchPrompt')}
            </CardTitle>
            <CardDescription className="dt-tabular font-mono">
              {t('language.status.revision')}: #{revision} · {t('density.title')}: #
              {densityRevision}
            </CardDescription>
          </CardHeader>
          <CardPanel className="space-y-(--dt-space-form-gap)">
            <LanguageSelector
              mode={mode}
              resolvedLocale={resolvedLocale}
              loading={loading}
              size="sm"
              onSelectMode={(next) => void setLanguageMode(next)}
            />

            <dl className="dt-tabular grid grid-cols-[1fr_auto] gap-y-1.5 rounded-md border bg-muted/40 p-(--dt-space-panel) text-(--dt-font-size-caption)">
              <dt className="text-muted-foreground">{t('language.status.mode')}</dt>
              <dd className="font-mono font-medium text-foreground">{mode}</dd>
              <dt className="text-muted-foreground">{t('language.status.systemLocale')}</dt>
              <dd className="font-mono text-foreground">{systemLocale}</dd>
              <dt className="text-muted-foreground">{t('language.status.resolvedLocale')}</dt>
              <dd>
                <Badge variant="success" size="sm" className="font-mono">
                  <CheckCircle2 aria-hidden="true" />
                  {LOCALE_REGISTRY[resolvedLocale].nativeName}
                </Badge>
              </dd>
              <dt className="text-muted-foreground">{t('language.preview.fileSizeBinary')}</dt>
              <dd className="font-mono text-foreground">
                {formatFileSize(1_572_864_000, formattingLocale, { standard: 'binary' })}
              </dd>
              <dt className="text-muted-foreground">{t('language.preview.netRateBits')}</dt>
              <dd className="font-mono text-foreground">
                {formatNetworkRate(12_500_000, formattingLocale, { unit: 'bit' })}
              </dd>
              <dt className="text-muted-foreground">{t('language.preview.relativePast')}</dt>
              <dd className="font-mono text-foreground">
                {formatRelativeTime(SAMPLE_REF_MS - 12 * 60_000, formattingLocale, SAMPLE_REF_MS)}
              </dd>
              <dt className="text-muted-foreground">{t('density.status.mode')}</dt>
              <dd className="font-mono text-foreground">
                {t(`density.modes.${densityMode}`)} ({DENSITY_SPECS[densityMode].tableRowHeight})
              </dd>
            </dl>
          </CardPanel>
        </Card>
      </div>
    </div>
  );
}
