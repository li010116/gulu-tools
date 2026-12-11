import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Contrast,
  ExternalLink,
  Layers,
  Palette,
  Sparkles,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { ThemePreview, ThemeSelector, ThemeToggle } from '@/components/settings';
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
import {
  resolveReservedAdapterThemes,
  supportsViewTransitions,
  type ContrastPreference,
  type ReducedMotionPreference,
  type ThemeSyncSource,
} from '@/design-system/themes';
import { translateDynamicKey } from '@/i18n';
import { AppError, formatAppError, normalizeAppError } from '@/shared/errors';
import { invokeThemeOpenPreviewWindow, isTauriRuntime } from '@/shared/ipc';
import { useThemeStore } from '@/stores';

export function ThemeSystemSection(): ReactElement {
  const { t } = useTranslation('theme');
  const mode = useThemeStore((state) => state.mode);
  const systemTheme = useThemeStore((state) => state.systemTheme);
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const contrastPreference = useThemeStore((state) => state.contrastPreference);
  const resolvedContrast = useThemeStore((state) => state.resolvedContrast);
  const forcedColors = useThemeStore((state) => state.forcedColors);
  const reducedMotionPreference = useThemeStore((state) => state.reducedMotionPreference);
  const resolvedReducedMotion = useThemeStore((state) => state.resolvedReducedMotion);
  const revision = useThemeStore((state) => state.revision);
  const lastSyncSource = useThemeStore((state) => state.lastSyncSource);
  const lastError = useThemeStore((state) => state.lastError);
  const setThemeMode = useThemeStore((state) => state.setThemeMode);
  const setContrastPreference = useThemeStore((state) => state.setContrastPreference);
  const setReducedMotionPreference = useThemeStore((state) => state.setReducedMotionPreference);

  const [windowOpening, setWindowOpening] = useState(false);
  const [windowError, setWindowError] = useState<AppError | null>(null);

  const inTauri = isTauriRuntime();
  const viewTransitionSupported = supportsViewTransitions();
  const adapterThemes = resolveReservedAdapterThemes(resolvedTheme, resolvedContrast);

  const syncSourceLabelMap: Record<ThemeSyncSource, string> = {
    init: t('section.values.sourceInit'),
    local: t('section.values.sourceLocal'),
    system: t('section.values.sourceSystem'),
    'cross-window': t('section.values.sourceCrossWindow'),
  };

  const handleOpenPreviewWindow = async (): Promise<void> => {
    setWindowError(null);
    if (!inTauri) {
      if (typeof window !== 'undefined') {
        window.open('#/theme-window', '_blank', 'width=560,height=520');
      }
      return;
    }

    setWindowOpening(true);
    try {
      await invokeThemeOpenPreviewWindow();
    } catch (error) {
      setWindowError(normalizeAppError(error));
    } finally {
      setWindowOpening(false);
    }
  };

  const adapterRows = [
    {
      target: 'Tailwind CSS 4 / coss ui / Base UI',
      mapping: `data-theme="${resolvedTheme}" · contrast="${resolvedContrast}"`,
      active: true,
    },
    {
      target: 'Lucide / Motion',
      mapping: `currentColor · reducedMotion=${resolvedReducedMotion ? 'always' : 'user'}`,
      active: true,
    },
    {
      target: 'Material Tokens / GLSL Preset',
      mapping: `blur=${adapterThemes.glslGlassUniforms.uBlurRadius}px · IOR=${adapterThemes.glslGlassUniforms.uIOR} · tintOpacity=${adapterThemes.glslGlassUniforms.uTintOpacity}`,
      active: true,
    },
    { target: 'Monaco Editor', mapping: adapterThemes.monacoTheme, active: false },
    { target: 'ECharts', mapping: adapterThemes.echartsTheme, active: false },
    { target: 'Jiggicons', mapping: adapterThemes.jiggiconsTone, active: false },
    { target: 'TanStack Table', mapping: adapterThemes.tanstackTableTheme, active: false },
    { target: 'Konva', mapping: adapterThemes.konvaSurfaceScheme, active: false },
    { target: 'xterm.js', mapping: adapterThemes.xtermColorScheme, active: false },
  ];

  const contrastOptions: readonly { value: ContrastPreference; label: string }[] = [
    { value: 'system', label: t('section.contrastOptions.system') },
    { value: 'normal', label: t('section.contrastOptions.normal') },
    { value: 'high', label: t('section.contrastOptions.high') },
  ];

  const motionOptions: readonly { value: ReducedMotionPreference; label: string }[] = [
    { value: 'system', label: t('section.motionOptions.system') },
    { value: 'no-preference', label: t('section.motionOptions.noPreference') },
    { value: 'reduce', label: t('section.motionOptions.reduce') },
  ];

  const activeError = windowError ?? lastError;
  const formattedError = activeError ? formatAppError(activeError, translateDynamicKey) : null;

  return (
    <div className="space-y-(--dt-space-section)">
      {formattedError && (
        <Alert variant="error">
          <AlertCircle aria-hidden="true" />
          <AlertTitle>{formattedError.code}</AlertTitle>
          <AlertDescription>{formattedError.message}</AlertDescription>
        </Alert>
      )}

      {/* Interactive Theme Controls & Visual Preview */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
            <Palette className="size-4 text-primary" aria-hidden="true" />
            {t('section.controlsCardTitle')}
          </CardTitle>
          <CardDescription>{t('section.controlsCardDescription')}</CardDescription>
        </CardHeader>
        <CardPanel className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
              <p className="text-(--dt-font-size-caption) font-medium text-muted-foreground">
                {t('section.quickToggleLabel')}
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <ThemeToggle
                  mode={mode}
                  resolvedTheme={resolvedTheme}
                  reducedMotion={resolvedReducedMotion}
                  onSelectMode={(next, origin) => void setThemeMode(next, { origin })}
                />
                <ThemeToggle
                  mode={mode}
                  resolvedTheme={resolvedTheme}
                  reducedMotion={resolvedReducedMotion}
                  showLabel
                  variant="secondary"
                  onSelectMode={(next, origin) => void setThemeMode(next, { origin })}
                />
              </div>
            </div>

            <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
              <p className="text-(--dt-font-size-caption) font-medium text-muted-foreground">
                {t('section.selectorLabel')}
              </p>
              <ThemeSelector
                mode={mode}
                size="sm"
                onSelectMode={(next, origin) => void setThemeMode(next, { origin })}
              />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-(--dt-font-size-caption) font-medium text-muted-foreground">
              {t('section.previewLabel')}
            </p>
            <ThemePreview
              mode={mode}
              resolvedTheme={resolvedTheme}
              onSelectMode={(next, origin) => void setThemeMode(next, { origin })}
            />
          </div>
        </CardPanel>
      </Card>

      {/* Live Telemetry & Accessibility / Cross-Window Sync */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
              <Activity className="size-4 text-primary" aria-hidden="true" />
              {t('section.telemetryTitle')}
            </CardTitle>
            <CardDescription>{t('section.telemetryDescription')}</CardDescription>
          </CardHeader>
          <CardPanel>
            <dl className="dt-tabular grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-(--dt-font-size-caption)">
              <dt className="text-muted-foreground">{t('section.fields.mode')}</dt>
              <dd>
                <Badge variant="info" className="font-mono">
                  {t(`modes.${mode}`)} ({mode})
                </Badge>
              </dd>

              <dt className="text-muted-foreground">{t('section.fields.systemTheme')}</dt>
              <dd className="font-mono text-foreground">
                {t(`modes.${systemTheme}`)} ({systemTheme})
              </dd>

              <dt className="text-muted-foreground">{t('section.fields.resolvedTheme')}</dt>
              <dd>
                <Badge variant="success" className="font-mono">
                  <CheckCircle2 aria-hidden="true" />
                  {t(`modes.${resolvedTheme}`)} ({resolvedTheme})
                </Badge>
              </dd>

              <dt className="text-muted-foreground">{t('section.fields.revision')}</dt>
              <dd className="font-mono text-foreground">#{revision}</dd>

              <dt className="text-muted-foreground">{t('section.fields.syncSource')}</dt>
              <dd className="font-medium text-foreground">{syncSourceLabelMap[lastSyncSource]}</dd>

              <dt className="text-muted-foreground">{t('section.fields.viewTransition')}</dt>
              <dd className="text-right text-foreground">
                {viewTransitionSupported
                  ? t('section.values.supported')
                  : t('section.values.fallback')}
              </dd>

              <dt className="text-muted-foreground">{t('section.fields.contrast')}</dt>
              <dd className="font-mono text-foreground">
                {resolvedContrast === 'high'
                  ? t('section.values.high')
                  : t('section.values.normal')}
              </dd>

              <dt className="text-muted-foreground">{t('section.fields.forcedColors')}</dt>
              <dd className="font-mono text-foreground">
                {forcedColors ? t('section.values.active') : t('section.values.inactive')}
              </dd>

              <dt className="text-muted-foreground">{t('section.fields.reducedMotion')}</dt>
              <dd className="font-mono text-foreground">
                {resolvedReducedMotion ? t('section.values.active') : t('section.values.inactive')}
              </dd>
            </dl>
          </CardPanel>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
                <Contrast className="size-4 text-primary" aria-hidden="true" />
                {t('section.a11yTitle')}
              </CardTitle>
              <CardDescription>{t('section.a11yDescription')}</CardDescription>
            </CardHeader>
            <CardPanel className="space-y-3">
              <div className="space-y-1.5">
                <p className="text-(--dt-font-size-caption) font-medium text-muted-foreground">
                  {t('section.contrastPreferenceLabel')}
                </p>
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label={t('section.contrastPreferenceLabel')}
                >
                  {contrastOptions.map((opt) => (
                    <Button
                      key={opt.value}
                      size="xs"
                      variant={contrastPreference === opt.value ? 'default' : 'outline'}
                      aria-pressed={contrastPreference === opt.value}
                      onClick={() => setContrastPreference(opt.value)}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-(--dt-font-size-caption) font-medium text-muted-foreground">
                  {t('section.motionPreferenceLabel')}
                </p>
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label={t('section.motionPreferenceLabel')}
                >
                  {motionOptions.map((opt) => (
                    <Button
                      key={opt.value}
                      size="xs"
                      variant={reducedMotionPreference === opt.value ? 'default' : 'outline'}
                      aria-pressed={reducedMotionPreference === opt.value}
                      onClick={() => setReducedMotionPreference(opt.value)}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>
            </CardPanel>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
                <Layers className="size-4 text-primary" aria-hidden="true" />
                {t('section.crossWindowTitle')}
              </CardTitle>
              <CardDescription>{t('section.crossWindowDescription')}</CardDescription>
            </CardHeader>
            <CardPanel className="space-y-2.5">
              <Button
                size="sm"
                loading={windowOpening}
                onClick={() => void handleOpenPreviewWindow()}
              >
                <ExternalLink aria-hidden="true" />
                {t('section.openWindowAction')}
              </Button>
              {!inTauri && (
                <p className="text-(--dt-font-size-caption) text-muted-foreground">
                  {t('section.openWindowBrowserNote')}
                </p>
              )}
            </CardPanel>
          </Card>
        </div>
      </div>

      {/* Live Glass & Third-Party Adapter Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
            <Sparkles className="size-4 text-primary" aria-hidden="true" />
            {t('section.adaptersTitle')}
          </CardTitle>
          <CardDescription>{t('section.adaptersDescription')}</CardDescription>
        </CardHeader>
        <CardPanel className="space-y-4">
          <div
            className="rounded-lg border p-4"
            style={{
              backgroundImage:
                'radial-gradient(circle at 15% 30%, color-mix(in oklch, var(--dt-brand-primary) 26%, transparent) 0%, transparent 48%), radial-gradient(circle at 86% 70%, color-mix(in oklch, var(--dt-brand-accent) 24%, transparent) 0%, transparent 45%)',
            }}
          >
            <div className="dt-material-glass rounded-lg p-3.5">
              <p className="text-(--dt-font-size-body) font-medium text-foreground">
                {t('syncWindow.glassPreviewTitle')}
              </p>
              <p className="mt-0.5 text-(--dt-font-size-caption) text-muted-foreground">
                {t('syncWindow.glassPreviewDesc')}
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-md border">
            <Table>
              <TableHeader className="bg-muted/60">
                <TableRow>
                  <TableHead>{t('section.adapterColumnTarget')}</TableHead>
                  <TableHead>{t('section.adapterColumnMapping')}</TableHead>
                  <TableHead>{t('section.adapterColumnStatus')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {adapterRows.map((row) => (
                  <TableRow key={row.target}>
                    <TableCell className="font-medium">{row.target}</TableCell>
                    <TableCell className="dt-tabular font-mono text-xs text-muted-foreground">
                      {row.mapping}
                    </TableCell>
                    <TableCell>
                      <Badge variant={row.active ? 'success' : 'outline'}>
                        {row.active
                          ? t('section.adapterStatusActive')
                          : t('section.adapterStatusReserved')}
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
