import { Activity, CheckCircle2, ExternalLink, Layers, Plug } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { LocalePreview, LocaleSettingsSection } from '@/components/settings';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { LOCALE_REGISTRY, translateDynamicKey, type LocaleSyncSource } from '@/i18n';
import { resolveReservedLocaleAdapters } from '@/i18n/adapters';
import { AppError, formatAppError, normalizeAppError } from '@/shared/errors';
import { invokeLocaleOpenPreviewWindow, isTauriRuntime } from '@/shared/ipc';
import { useLocaleStore } from '@/stores';

interface InternationalizationSectionProps {
  readonly portalContainer: HTMLElement | null;
}

export function InternationalizationSection({
  portalContainer,
}: InternationalizationSectionProps): ReactElement {
  const { t } = useTranslation('settings');
  const mode = useLocaleStore((state) => state.mode);
  const systemLocale = useLocaleStore((state) => state.systemLocale);
  const resolvedLocale = useLocaleStore((state) => state.resolvedLocale);
  const formattingLocale = useLocaleStore((state) => state.formattingLocale);
  const dir = useLocaleStore((state) => state.dir);
  const loading = useLocaleStore((state) => state.loading);
  const loadedNamespaces = useLocaleStore((state) => state.loadedNamespaces);
  const revision = useLocaleStore((state) => state.revision);
  const lastSyncSource = useLocaleStore((state) => state.lastSyncSource);
  const lastError = useLocaleStore((state) => state.lastError);
  const setLanguageMode = useLocaleStore((state) => state.setLanguageMode);

  const [windowOpening, setWindowOpening] = useState(false);
  const [windowError, setWindowError] = useState<AppError | null>(null);

  const inTauri = isTauriRuntime();
  const reservedAdapters = resolveReservedLocaleAdapters(resolvedLocale, formattingLocale);

  const syncSourceLabels: Record<LocaleSyncSource, string> = {
    init: t('language.status.sourceInit'),
    local: t('language.status.sourceLocal'),
    system: t('language.status.sourceSystem'),
    'cross-window': t('language.status.sourceCrossWindow'),
  };

  const handleOpenLocaleWindow = async (): Promise<void> => {
    setWindowError(null);
    if (!inTauri) {
      if (typeof window !== 'undefined') {
        window.open('#/i18n-window', '_blank', 'width=600,height=560');
      }
      return;
    }

    setWindowOpening(true);
    try {
      await invokeLocaleOpenPreviewWindow();
    } catch (error) {
      setWindowError(normalizeAppError(error));
    } finally {
      setWindowOpening(false);
    }
  };

  const adapterRows = [
    {
      target: 'coss ui / Base UI / Devl',
      detail: `${t('language.adapters.strategyLive')} · Dialog / Spinner / Menu ARIA`,
      active: true,
    },
    {
      target: 'Rust Native Window Chrome',
      detail: `${t('language.adapters.strategyLive')} · NativeChromeLabels (${resolvedLocale})`,
      active: true,
    },
    {
      target: 'Intl Regional Formatters',
      detail: `${t('language.adapters.strategyLive')} · formattingLocale=${formattingLocale}`,
      active: true,
    },
    {
      target: 'Monaco Editor',
      detail: `${t('language.adapters.strategyReinit')} · locale="${reservedAdapters.monacoLocale.code}"`,
      active: false,
    },
    {
      target: 'ECharts',
      detail: `${t('language.adapters.strategyLive')} · locale="${reservedAdapters.echartsLocale.code}"`,
      active: false,
    },
    {
      target: 'TanStack Table',
      detail: `${t('language.adapters.strategyLive')} · locale="${reservedAdapters.tanstackTableLocale.code}"`,
      active: false,
    },
    {
      target: 'Jiggicons / xterm.js',
      detail: `${t('language.adapters.strategyLive')} · locale="${reservedAdapters.jiggiconsLocale.code}"`,
      active: false,
    },
    {
      target: 'Date Picker',
      detail: `${t('language.adapters.strategyLive')} · formattingLocale="${reservedAdapters.datePickerLocale.formattingLocale}"`,
      active: false,
    },
  ];

  const formattedWindowError = windowError
    ? formatAppError(windowError, translateDynamicKey)
    : null;

  return (
    <div className="space-y-(--dt-space-section)">
      {/* Reusable Language Settings Block (with LanguageSelector & LanguageToggle) */}
      <LocaleSettingsSection
        mode={mode}
        resolvedLocale={resolvedLocale}
        formattingLocale={formattingLocale}
        loading={loading}
        error={lastError}
        portalContainer={portalContainer}
        showCompactToggle
        onSelectMode={(next) => void setLanguageMode(next)}
      />

      {/* Live Locale Telemetry & Cross-Window Sync */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
              <Activity className="size-4 text-primary" aria-hidden="true" />
              {t('language.status.resourceState')}
            </CardTitle>
            <CardDescription>{t('language.formattingBoundaryNote')}</CardDescription>
          </CardHeader>
          <CardPanel>
            <dl className="dt-tabular grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-(--dt-font-size-caption)">
              <dt className="text-muted-foreground">{t('language.status.mode')}</dt>
              <dd>
                <Badge variant="info" className="font-mono">
                  {mode === 'system'
                    ? t('language.followSystem')
                    : LOCALE_REGISTRY[mode].nativeName}{' '}
                  ({mode})
                </Badge>
              </dd>

              <dt className="text-muted-foreground">{t('language.status.systemLocale')}</dt>
              <dd className="font-mono text-foreground">{systemLocale}</dd>

              <dt className="text-muted-foreground">{t('language.status.resolvedLocale')}</dt>
              <dd>
                <Badge variant="success" className="font-mono">
                  <CheckCircle2 aria-hidden="true" />
                  {LOCALE_REGISTRY[resolvedLocale].nativeName} ({resolvedLocale})
                </Badge>
              </dd>

              <dt className="text-muted-foreground">{t('language.status.formattingLocale')}</dt>
              <dd className="font-mono text-foreground">{formattingLocale}</dd>

              <dt className="text-muted-foreground">{t('language.status.direction')}</dt>
              <dd className="font-mono text-foreground uppercase">{dir}</dd>

              <dt className="text-muted-foreground">{t('language.status.revision')}</dt>
              <dd className="font-mono text-foreground">#{revision}</dd>

              <dt className="text-muted-foreground">{t('language.status.syncSource')}</dt>
              <dd className="font-medium text-foreground">{syncSourceLabels[lastSyncSource]}</dd>

              <dt className="text-muted-foreground">{t('language.status.resourceState')}</dt>
              <dd className="font-medium text-foreground">
                {loading ? t('language.status.stateLoading') : t('language.status.stateReady')}
              </dd>

              <dt className="text-muted-foreground">{t('language.status.loadedNamespaces')}</dt>
              <dd className="text-right font-mono text-xs text-muted-foreground">
                {loadedNamespaces.join(', ')}
              </dd>
            </dl>
          </CardPanel>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
              <Layers className="size-4 text-primary" aria-hidden="true" />
              {t('language.crossWindow.title')}
            </CardTitle>
            <CardDescription>{t('language.crossWindow.description')}</CardDescription>
          </CardHeader>
          <CardPanel className="space-y-3">
            <Button size="sm" loading={windowOpening} onClick={() => void handleOpenLocaleWindow()}>
              <ExternalLink aria-hidden="true" />
              {t('language.crossWindow.openWindowAction')}
            </Button>

            {!inTauri && (
              <p className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('language.crossWindow.browserNote')}
              </p>
            )}

            {formattedWindowError && (
              <Alert variant="error">
                <AlertTitle>{formattedWindowError.code}</AlertTitle>
                <AlertDescription>{formattedWindowError.message}</AlertDescription>
              </Alert>
            )}
          </CardPanel>
        </Card>
      </div>

      {/* Live Regional Formatting, Plurals, Errors & Text Expansion Preview */}
      <LocalePreview resolvedLocale={resolvedLocale} formattingLocale={formattingLocale} />

      {/* Native & Third-Party Localization Adapters */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
            <Plug className="size-4 text-primary" aria-hidden="true" />
            {t('language.adapters.title')}
          </CardTitle>
          <CardDescription>{t('language.adapters.description')}</CardDescription>
        </CardHeader>
        <CardPanel>
          <div className="overflow-hidden rounded-md border">
            <Table>
              <TableHeader className="bg-muted/60">
                <TableRow>
                  <TableHead>{t('language.adapters.colTarget')}</TableHead>
                  <TableHead>{t('language.adapters.colStrategy')}</TableHead>
                  <TableHead>{t('language.adapters.colStatus')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {adapterRows.map((row) => (
                  <TableRow key={row.target}>
                    <TableCell className="font-medium">{row.target}</TableCell>
                    <TableCell className="dt-tabular font-mono text-xs text-muted-foreground">
                      {row.detail}
                    </TableCell>
                    <TableCell>
                      <Badge variant={row.active ? 'success' : 'outline'}>
                        {row.active
                          ? t('language.adapters.statusActive')
                          : t('language.adapters.statusReserved')}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardPanel>
      </Card>
    </div>
  );
}
