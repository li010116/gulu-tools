import { Globe } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/components/ui/card';
import type { LanguageMode, SupportedLocale } from '@/i18n';
import type { AppError } from '@/shared/errors';
import { LanguageSelector } from './LanguageSelector';
import { LanguageToggle } from './LanguageToggle';

export interface LocaleSettingsSectionProps {
  readonly mode: LanguageMode;
  readonly resolvedLocale: SupportedLocale;
  readonly formattingLocale: string;
  readonly loading?: boolean;
  readonly error?: AppError | null;
  readonly onSelectMode: (mode: LanguageMode) => void;
  readonly portalContainer?: HTMLElement | null;
  readonly showCompactToggle?: boolean;
}

/**
 * Reusable Language & Region settings block ready to drop into the future Global Settings Center.
 */
export function LocaleSettingsSection({
  mode,
  resolvedLocale,
  formattingLocale,
  loading = false,
  error = null,
  onSelectMode,
  portalContainer,
  showCompactToggle = false,
}: LocaleSettingsSectionProps): ReactElement {
  const { t } = useTranslation('settings');

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
              <Globe className="size-4 text-primary" aria-hidden="true" />
              {t('language.title')}
            </CardTitle>
            <CardDescription>{t('language.description')}</CardDescription>
          </div>
          {showCompactToggle && (
            <LanguageToggle
              mode={mode}
              resolvedLocale={resolvedLocale}
              loading={loading}
              portalContainer={portalContainer}
              onSelectMode={onSelectMode}
            />
          )}
        </div>
      </CardHeader>
      <CardPanel className="space-y-3">
        <div className="flex flex-col gap-1.5">
          <span className="text-(--dt-font-size-caption) font-medium text-foreground">
            {t('language.selectorLabel')}
          </span>
          <LanguageSelector
            mode={mode}
            resolvedLocale={resolvedLocale}
            loading={loading}
            error={error}
            portalContainer={portalContainer}
            onSelectMode={onSelectMode}
          />
        </div>
        <p className="text-(--dt-font-size-caption) text-muted-foreground">
          {t('language.formattingBoundaryNote')} (<code>{resolvedLocale}</code> /{' '}
          <code>{formattingLocale}</code>)
        </p>
      </CardPanel>
    </Card>
  );
}
