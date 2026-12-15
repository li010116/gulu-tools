import { Globe2, Languages } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { InternationalizationSection } from '@/app/pages/design-system/InternationalizationSection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { I18N_NAMESPACES, i18n as globalI18n, type SupportedLocale } from '@/i18n';
import {
  formatDateTime,
  formatFileSize,
  formatNetworkRate,
  formatNumber,
  formatRelativeTime,
} from '@/i18n/formatters';
import { toPseudoLocalizedText } from '../preview/pseudoLocalization';
import type { SandboxLocaleMode } from '../registry/labTypes';
import { useComponentLabStore } from '../stores/useComponentLabStore';

interface LocalizationLabStudioProps {
  readonly portalContainer: HTMLElement | null;
}

const LOCALE_MODES: readonly SandboxLocaleMode[] = ['inherit', 'en-US', 'zh-CN', 'zh-TW', 'pseudo'];

const STRESS_SAMPLES = [
  'Action.SaveConfigurationAndRestartBackgroundAgentService',
  'Connected to local daemon on 127.0.0.1:7443 (TLS 1.3)',
  'Confirmation required: terminating {{count}} active processes will drop unsaved sockets.',
] as const;

export function LocalizationLabStudio({
  portalContainer,
}: LocalizationLabStudioProps): ReactElement {
  const { t, i18n } = useTranslation(['componentLab', 'common']);
  const sandboxLocale = useComponentLabStore((s) => s.sandboxLocale);
  const setSandboxLocale = useComponentLabStore((s) => s.setSandboxLocale);
  const [sampleBytes, setSampleBytes] = useState<number>(15_728_640);
  const [sampleRateBps, setSampleRateBps] = useState<number>(12_500_000);

  const activeLocale = (
    sandboxLocale === 'pseudo' || sandboxLocale === 'inherit'
      ? (i18n.language as SupportedLocale)
      : sandboxLocale
  ) as SupportedLocale;

  const namespaceStats = useMemo(() => {
    const storeData = globalI18n.store?.data as
      Record<string, Record<string, Record<string, unknown>>> | undefined;

    return I18N_NAMESPACES.map((ns) => {
      const enCount = countLeafKeys(storeData?.['en-US']?.[ns]);
      const zhCnCount = countLeafKeys(storeData?.['zh-CN']?.[ns]);
      const zhTwCount = countLeafKeys(storeData?.['zh-TW']?.[ns]);
      return {
        namespace: ns,
        enCount,
        zhCnCount,
        zhTwCount,
        loaded: enCount > 0,
      };
    });
  }, []);

  const [{ now, past }] = useState(() => {
    const current = new Date();
    return { now: current, past: new Date(current.getTime() - 4 * 60 * 1000) };
  });

  return (
    <div className="space-y-(--dt-space-section)">
      <Panel className="space-y-4 p-(--dt-space-panel)">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Languages className="size-4 text-primary" aria-hidden="true" />
              <h3 className="font-semibold text-(--dt-font-size-section) text-foreground">
                {t('componentLab:localization.sandboxTitle')}
              </h3>
              <Badge variant="outline">{sandboxLocale}</Badge>
            </div>
            <p className="text-muted-foreground text-(--dt-font-size-secondary)">
              {t('componentLab:localization.sandboxDescription')}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {LOCALE_MODES.map((mode) => (
              <Button
                key={mode}
                size="xs"
                variant={sandboxLocale === mode ? 'default' : 'outline'}
                onClick={() => setSandboxLocale(mode)}
              >
                {t(`componentLab:toolbar.locales.${mode}`)}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2 rounded-(--dt-radius-md) border border-border bg-card p-3">
            <div className="font-medium text-xs text-foreground">
              {t('componentLab:localization.formatterBench')}
            </div>
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">
                  {t('componentLab:localization.dateLabel')}
                </dt>
                <dd className="font-mono text-foreground tabular-nums">
                  {formatDateTime(now, activeLocale)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">
                  {t('componentLab:localization.relativeLabel')}
                </dt>
                <dd className="font-mono text-foreground">
                  {formatRelativeTime(past, activeLocale, now)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">
                  {t('componentLab:localization.numberLabel')}
                </dt>
                <dd className="font-mono text-foreground tabular-nums">
                  {formatNumber(1234567.89, activeLocale)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">
                  {t('componentLab:localization.iecSiLabel')}
                </dt>
                <dd className="font-mono text-foreground tabular-nums">
                  {`${formatFileSize(sampleBytes, activeLocale, { standard: 'binary' })} / ${formatFileSize(sampleBytes, activeLocale, { standard: 'decimal' })}`}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">
                  {t('componentLab:localization.rateLabel')}
                </dt>
                <dd className="font-mono text-foreground tabular-nums">
                  {`${formatNetworkRate(sampleRateBps, activeLocale, { unit: 'byte' })} · ${formatNetworkRate(sampleRateBps, activeLocale, { unit: 'bit' })}`}
                </dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Button
                size="xs"
                variant="outline"
                onClick={() =>
                  setSampleBytes((prev) => (prev === 15_728_640 ? 1_073_741_824 : 15_728_640))
                }
              >
                {t('componentLab:localization.cyclePayload')}
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() =>
                  setSampleRateBps((prev) => (prev === 12_500_000 ? 125_000_000 : 12_500_000))
                }
              >
                {t('componentLab:localization.cycleRate')}
              </Button>
            </div>
          </div>

          <div className="space-y-2 rounded-(--dt-radius-md) border border-border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-xs text-foreground">
                {t('componentLab:localization.pseudoPreviewTitle')}
              </span>
              <Badge variant="outline">{sandboxLocale === 'pseudo' ? 'ACTIVE' : 'SAMPLE'}</Badge>
            </div>
            <div className="space-y-1.5 text-xs">
              {STRESS_SAMPLES.map((sample) => (
                <div
                  key={sample}
                  className="rounded border border-border/70 bg-muted/30 px-2 py-1 font-mono text-[11px] text-foreground break-all"
                >
                  {toPseudoLocalizedText(sample)}
                </div>
              ))}
            </div>
          </div>
        </div>
      </Panel>

      <Panel className="space-y-3 p-(--dt-space-panel)">
        <div className="flex items-center gap-2">
          <Globe2 className="size-4 text-primary" aria-hidden="true" />
          <h4 className="font-semibold text-sm text-foreground">
            {t('componentLab:localization.namespaceInventory')}
          </h4>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('componentLab:localization.colNamespace')}</TableHead>
              <TableHead>en-US</TableHead>
              <TableHead>zh-CN</TableHead>
              <TableHead>zh-TW</TableHead>
              <TableHead>{t('componentLab:localization.colStatus')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {namespaceStats.map((row) => (
              <TableRow key={row.namespace}>
                <TableCell className="font-mono text-xs">{row.namespace}</TableCell>
                <TableCell className="font-mono text-xs tabular-nums">{row.enCount}</TableCell>
                <TableCell className="font-mono text-xs tabular-nums">{row.zhCnCount}</TableCell>
                <TableCell className="font-mono text-xs tabular-nums">{row.zhTwCount}</TableCell>
                <TableCell>
                  <Badge variant={row.loaded ? 'success' : 'outline'}>
                    {row.loaded
                      ? t('componentLab:localization.loaded')
                      : t('componentLab:localization.lazyPending')}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>

      <InternationalizationSection portalContainer={portalContainer} />
    </div>
  );
}

function countLeafKeys(node: unknown): number {
  if (!node || typeof node !== 'object') {
    return 0;
  }
  let count = 0;
  for (const value of Object.values(node as Record<string, unknown>)) {
    if (typeof value === 'string') {
      count += 1;
    } else if (value && typeof value === 'object') {
      count += countLeafKeys(value);
    }
  }
  return count;
}
