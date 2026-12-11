import { AlertCircle, Globe } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  LANGUAGE_MODES,
  LOCALE_REGISTRY,
  isLanguageMode,
  translateDynamicKey,
  type LanguageMode,
  type SupportedLocale,
} from '@/i18n';
import { formatAppError, type AppError } from '@/shared/errors';
import { cn } from '@/shared/utils/cn';

export interface LanguageSelectorProps {
  readonly mode: LanguageMode;
  readonly resolvedLocale: SupportedLocale;
  readonly onSelectMode: (mode: LanguageMode) => void;
  readonly loading?: boolean;
  readonly error?: AppError | null;
  readonly size?: 'sm' | 'default' | 'lg';
  readonly portalContainer?: HTMLElement | null;
  readonly className?: string;
}

/**
 * Full-featured language selector built on official coss ui Select & Tooltip.
 * Supports Follow System + all enabled locales, keyboard navigation, loading state, and error feedback.
 */
export function LanguageSelector({
  mode,
  resolvedLocale,
  onSelectMode,
  loading = false,
  error = null,
  size = 'default',
  portalContainer,
  className,
}: LanguageSelectorProps): ReactElement {
  const { t } = useTranslation('settings');

  const resolvedNativeName = LOCALE_REGISTRY[resolvedLocale].nativeName;
  const currentModeLabel =
    mode === 'system'
      ? t('language.followSystemWithResolved', { resolved: resolvedNativeName })
      : LOCALE_REGISTRY[mode].nativeName;

  const tooltipContent = t('language.selectorTooltip', {
    mode: mode === 'system' ? t('language.followSystem') : LOCALE_REGISTRY[mode].nativeName,
    resolved: resolvedNativeName,
  });

  const portalProps = portalContainer ? { container: portalContainer } : undefined;
  const formattedError = error ? formatAppError(error, translateDynamicKey) : null;

  return (
    <div className={cn('space-y-2', className)}>
      <TooltipProvider delay={220}>
        <Tooltip>
          <TooltipTrigger
            render={
              <div className="inline-flex w-full max-w-xs items-center gap-2">
                <Select
                  value={mode}
                  disabled={loading}
                  onValueChange={(value) => {
                    if (isLanguageMode(value)) {
                      onSelectMode(value);
                    }
                  }}
                >
                  <SelectTrigger
                    size={size}
                    aria-label={t('language.selectorLabel')}
                    className="min-w-48"
                  >
                    <span className="inline-flex min-w-0 flex-1 items-center gap-2">
                      {loading ? (
                        <Spinner className="size-3.5 shrink-0 text-muted-foreground" />
                      ) : (
                        <Globe
                          className="size-3.5 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                          strokeWidth={1.75}
                        />
                      )}
                      <SelectValue placeholder={t('language.selectorPlaceholder')}>
                        {loading ? t('language.loading') : currentModeLabel}
                      </SelectValue>
                    </span>
                  </SelectTrigger>
                  <SelectPopup portalProps={portalProps}>
                    {LANGUAGE_MODES.map((option) => (
                      <SelectItem key={option} value={option}>
                        {option === 'system'
                          ? t('language.followSystemWithResolved', {
                              resolved: resolvedNativeName,
                            })
                          : LOCALE_REGISTRY[option].nativeName}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
              </div>
            }
          />
          <TooltipPopup portalProps={portalProps}>{tooltipContent}</TooltipPopup>
        </Tooltip>
      </TooltipProvider>

      {formattedError && (
        <Alert variant="error">
          <AlertCircle aria-hidden="true" />
          <AlertTitle>{t('language.loadError')}</AlertTitle>
          <AlertDescription>{formattedError.message}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
