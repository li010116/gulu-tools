import { AlertCircle, Calendar, Gauge, HardDrive, Hash, Languages } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/components/ui/card';
import { translateDynamicKey, type SupportedLocale } from '@/i18n';
import {
  formatCompactNumber,
  formatCpuUsage,
  formatCurrency,
  formatDuration,
  formatFileSize,
  formatFullDate,
  formatLatencyMs,
  formatMemoryUsage,
  formatNetworkRate,
  formatNumber,
  formatPacketLoss,
  formatPercent,
  formatRelativeTime,
  formatRequestDuration,
  formatShortDate,
  formatTime,
  formatTimestamp,
  formatUptime,
  getCurrentTimeZone,
} from '@/i18n/formatters';
import { APP_ERROR_CODES, AppError, formatAppError } from '@/shared/errors';

export interface LocalePreviewProps {
  readonly resolvedLocale: SupportedLocale;
  readonly formattingLocale: string;
  readonly preferredDateFormat?: 'locale' | 'iso' | 'short' | 'medium' | 'long';
  readonly preferredTimeFormat?: 'locale' | '12h' | '24h';
  readonly preferredFileSizeStandard?: 'binary' | 'decimal';
  readonly preferredNetworkRateUnit?: 'bit' | 'byte';
  readonly numberGrouping?: boolean;
}

const SAMPLE_TIMESTAMP_MS = Date.UTC(2026, 11, 11, 6, 30, 45);
const SAMPLE_FILE_BYTES = 1_572_864_000; // 1.46 GiB / 1.57 GB
const SAMPLE_BYTES_PER_SEC = 12_500_000; // 12.5 MB/s == 100 Mbps
const PLURAL_SAMPLES = [1, 2, 15] as const;

/**
 * Demonstrates live regional formatting, CLDR plurals, error localization,
 * and multi-language text expansion resilience using real i18n and Intl utilities.
 */
export function LocalePreview({
  resolvedLocale,
  formattingLocale,
  preferredDateFormat = 'locale',
  preferredTimeFormat = 'locale',
  preferredFileSizeStandard = 'binary',
  preferredNetworkRateUnit = 'bit',
  numberGrouping = true,
}: LocalePreviewProps): ReactElement {
  const { t } = useTranslation('settings');
  const [pluralCount, setPluralCount] = useState<number>(1);

  const sampleCurrency =
    resolvedLocale === 'zh-CN' ? 'CNY' : resolvedLocale === 'zh-TW' ? 'TWD' : 'USD';
  const currentTimeZone = getCurrentTimeZone();
  const sampleNow = SAMPLE_TIMESTAMP_MS;
  const samplePast = sampleNow - 18 * 60 * 1000; // 18 minutes ago
  const sampleFuture = sampleNow + 3 * 3600 * 1000; // in 3 hours

  const permissionDeniedSample = formatAppError(
    new AppError({ code: APP_ERROR_CODES.PERMISSION_DENIED }),
    translateDynamicKey,
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
            <Languages className="size-4 text-primary" aria-hidden="true" />
            {t('language.preview.title')}
          </CardTitle>
          <CardDescription>{t('language.preview.description')}</CardDescription>
        </CardHeader>
        <CardPanel className="space-y-4">
          {/* Plural & interpolation */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 p-3">
            <div className="space-y-0.5">
              <p className="text-(--dt-font-size-caption) font-medium text-muted-foreground">
                {t('language.preview.sampleCopyTitle')}
              </p>
              <p className="text-(--dt-font-size-body) font-medium text-foreground">
                {t('language.preview.selectedItems', { count: pluralCount })}
              </p>
            </div>
            <div
              className="flex items-center gap-1.5"
              role="group"
              aria-label={t('language.preview.pluralCountLabel')}
            >
              {PLURAL_SAMPLES.map((n) => (
                <Button
                  key={n}
                  size="xs"
                  variant={pluralCount === n ? 'default' : 'outline'}
                  aria-pressed={pluralCount === n}
                  onClick={() => setPluralCount(n)}
                >
                  {n}
                </Button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Date & Time */}
            <div className="space-y-2 rounded-lg border bg-card p-3.5">
              <p className="flex items-center gap-1.5 text-(--dt-font-size-caption) font-semibold text-foreground">
                <Calendar className="size-3.5 text-primary" aria-hidden="true" />
                {t('language.preview.dateTimeTitle')}
              </p>
              <dl className="dt-tabular grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-(--dt-font-size-caption)">
                <dt className="text-muted-foreground">{t('language.preview.fullDate')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatFullDate(SAMPLE_TIMESTAMP_MS, formattingLocale)}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.shortDate')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatShortDate(SAMPLE_TIMESTAMP_MS, formattingLocale)}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.time24h')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatTime(SAMPLE_TIMESTAMP_MS, formattingLocale, {
                    hour12: false,
                    showSeconds: true,
                  })}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.time12h')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatTime(SAMPLE_TIMESTAMP_MS, formattingLocale, {
                    hour12: true,
                    showSeconds: false,
                  })}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.timestamp')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {preferredDateFormat === 'iso'
                    ? new Date(SAMPLE_TIMESTAMP_MS).toISOString()
                    : formatTimestamp(SAMPLE_TIMESTAMP_MS, formattingLocale, {
                        hour12:
                          preferredTimeFormat === 'locale'
                            ? undefined
                            : preferredTimeFormat === '12h',
                      })}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.timeZone')}</dt>
                <dd className="text-right font-mono text-foreground">{currentTimeZone}</dd>

                <dt className="text-muted-foreground">{t('language.preview.relativePast')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatRelativeTime(samplePast, formattingLocale, sampleNow)}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.relativeFuture')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatRelativeTime(sampleFuture, formattingLocale, sampleNow)}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.duration')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatDuration(8_142_000, formattingLocale)}
                </dd>
              </dl>
            </div>

            {/* Numbers & Engineering Metrics */}
            <div className="space-y-2 rounded-lg border bg-card p-3.5">
              <p className="flex items-center gap-1.5 text-(--dt-font-size-caption) font-semibold text-foreground">
                <Hash className="size-3.5 text-primary" aria-hidden="true" />
                {t('language.preview.numbersTitle')}
              </p>
              <dl className="dt-tabular grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-(--dt-font-size-caption)">
                <dt className="text-muted-foreground">{t('language.preview.plainNumber')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatNumber(1_284_950.45, formattingLocale, {
                    maximumFractionDigits: 2,
                    useGrouping: numberGrouping,
                  })}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.percent')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatPercent(0.8742, formattingLocale, { maximumFractionDigits: 2 })}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.compactNumber')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatCompactNumber(2_450_000, formattingLocale)}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.currency')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatCurrency(1299.5, formattingLocale, sampleCurrency)}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.cpuUsage')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatCpuUsage(34.8, formattingLocale)}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.memoryUsage')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatMemoryUsage(68.2, formattingLocale)}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.latency')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatLatencyMs(14.6, formattingLocale)}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.packetLoss')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatPacketLoss(0.25, formattingLocale)}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.requestDuration')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatRequestDuration(1420, formattingLocale)}
                </dd>

                <dt className="text-muted-foreground">{t('language.preview.uptime')}</dt>
                <dd className="text-right font-mono text-foreground">
                  {formatUptime(185_420, formattingLocale)}
                </dd>
              </dl>
            </div>
          </div>

          {/* File Sizes & Network Rates */}
          <div className="space-y-2 rounded-lg border bg-card p-3.5">
            <p className="flex items-center gap-1.5 text-(--dt-font-size-caption) font-semibold text-foreground">
              <HardDrive className="size-3.5 text-primary" aria-hidden="true" />
              {t('language.preview.unitsTitle')}
            </p>
            <div className="dt-tabular grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div
                className={
                  preferredFileSizeStandard === 'binary'
                    ? 'rounded-md border border-primary/40 bg-(--dt-brand-primary-soft) p-2.5'
                    : 'rounded-md border bg-muted/40 p-2.5'
                }
              >
                <p className="text-[11px] text-muted-foreground">
                  {t('language.preview.fileSizeBinary')}
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-foreground">
                  {formatFileSize(SAMPLE_FILE_BYTES, formattingLocale, { standard: 'binary' })}
                </p>
              </div>
              <div
                className={
                  preferredFileSizeStandard === 'decimal'
                    ? 'rounded-md border border-primary/40 bg-(--dt-brand-primary-soft) p-2.5'
                    : 'rounded-md border bg-muted/40 p-2.5'
                }
              >
                <p className="text-[11px] text-muted-foreground">
                  {t('language.preview.fileSizeDecimal')}
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-foreground">
                  {formatFileSize(SAMPLE_FILE_BYTES, formattingLocale, { standard: 'decimal' })}
                </p>
              </div>
              <div
                className={
                  preferredNetworkRateUnit === 'byte'
                    ? 'rounded-md border border-primary/40 bg-(--dt-brand-primary-soft) p-2.5'
                    : 'rounded-md border bg-muted/40 p-2.5'
                }
              >
                <p className="text-[11px] text-muted-foreground">
                  {t('language.preview.netRateBytes')}
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-foreground">
                  {formatNetworkRate(SAMPLE_BYTES_PER_SEC, formattingLocale, { unit: 'byte' })}
                </p>
              </div>
              <div
                className={
                  preferredNetworkRateUnit === 'bit'
                    ? 'rounded-md border border-primary/40 bg-(--dt-brand-primary-soft) p-2.5'
                    : 'rounded-md border bg-muted/40 p-2.5'
                }
              >
                <p className="text-[11px] text-muted-foreground">
                  {t('language.preview.netRateBits')}
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-foreground">
                  {formatNetworkRate(SAMPLE_BYTES_PER_SEC, formattingLocale, { unit: 'bit' })}
                </p>
              </div>
            </div>
          </div>

          {/* Error Localization & Flexible Layout */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-2 rounded-lg border bg-card p-3.5">
              <p className="text-(--dt-font-size-caption) font-semibold text-foreground">
                {t('language.preview.errorSampleTitle')}
              </p>
              <Alert variant="error">
                <AlertCircle aria-hidden="true" />
                <AlertTitle className="flex items-center gap-2">
                  <Badge variant="error" size="sm" className="font-mono">
                    {permissionDeniedSample.code}
                  </Badge>
                  <span>{permissionDeniedSample.message}</span>
                </AlertTitle>
                {permissionDeniedSample.hint && (
                  <AlertDescription>{permissionDeniedSample.hint}</AlertDescription>
                )}
              </Alert>
            </div>

            <div className="space-y-2.5 rounded-lg border bg-card p-3.5">
              <p className="flex items-center gap-1.5 text-(--dt-font-size-caption) font-semibold text-foreground">
                <Gauge className="size-3.5 text-primary" aria-hidden="true" />
                {t('language.preview.layoutStressTitle')}
              </p>
              <p className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('language.preview.layoutStressDesc')}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm">{t('language.preview.layoutActionSave')}</Button>
                <Button size="sm" variant="outline">
                  {t('language.preview.layoutActionInspect')}
                </Button>
                <Button size="sm" variant="secondary">
                  {t('language.preview.layoutActionConfirm')}
                </Button>
              </div>
            </div>
          </div>
        </CardPanel>
      </Card>
    </div>
  );
}
