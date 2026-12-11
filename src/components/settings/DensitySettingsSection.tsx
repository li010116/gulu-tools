import { AlertCircle, Layers, RotateCcw } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/components/ui/card';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { DEFAULT_DENSITY_MODE, DENSITY_SPECS, type DensityMode } from '@/design-system/density';
import { translateDynamicKey } from '@/i18n';
import { formatAppError, type AppError } from '@/shared/errors';
import { DensitySelector } from './DensitySelector';
import { DensityToggle } from './DensityToggle';

export interface DensitySettingsSectionProps {
  readonly mode: DensityMode;
  readonly onSelectMode: (mode: DensityMode) => void;
  readonly onResetDefault: () => void;
  readonly error?: AppError | null;
  readonly portalContainer?: HTMLElement | null;
  readonly showCompactToggle?: boolean;
}

/**
 * Reusable Interface Density settings block ready to drop into the future Global Settings Center.
 */
export function DensitySettingsSection({
  mode,
  onSelectMode,
  onResetDefault,
  error = null,
  portalContainer,
  showCompactToggle = false,
}: DensitySettingsSectionProps): ReactElement {
  const { t } = useTranslation('settings');
  const spec = DENSITY_SPECS[mode];
  const isDefault = mode === DEFAULT_DENSITY_MODE;
  const portalProps = portalContainer ? { container: portalContainer } : undefined;
  const formattedError = error ? formatAppError(error, translateDynamicKey) : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-(--dt-space-inline)">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
              <Layers className="size-4 text-primary" aria-hidden="true" />
              {t('density.title')}
            </CardTitle>
            <CardDescription>{t('density.description')}</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-(--dt-space-toolbar-gap)">
            {showCompactToggle && (
              <DensityToggle
                mode={mode}
                showLabel
                portalContainer={portalContainer}
                onSelectMode={onSelectMode}
                onResetDefault={onResetDefault}
              />
            )}
            <TooltipProvider delay={220}>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isDefault}
                      onClick={onResetDefault}
                    >
                      <RotateCcw aria-hidden="true" />
                      {t('density.reset.action')}
                    </Button>
                  }
                />
                <TooltipPopup portalProps={portalProps}>
                  {isDefault ? t('density.reset.alreadyDefault') : t('density.reset.tooltip')}
                </TooltipPopup>
              </Tooltip>
            </TooltipProvider>
          </div>
        </div>
      </CardHeader>

      <CardPanel className="space-y-(--dt-space-form-gap)">
        <div className="flex flex-wrap items-center justify-between gap-(--dt-space-inline)">
          <DensitySelector
            mode={mode}
            portalContainer={portalContainer}
            onSelectMode={onSelectMode}
          />
          <Badge variant="outline" className="dt-tabular font-mono">
            {t('density.section.specsSummary', {
              control: spec.controlHeightMd,
              row: spec.tableRowHeight,
              panel: spec.panelPadding,
            })}
          </Badge>
        </div>

        <p className="text-(--dt-font-size-secondary) text-muted-foreground">
          {t(`density.modeDescriptions.${mode}`)}
        </p>

        <p className="text-(--dt-font-size-caption) text-muted-foreground">
          {t('density.section.cssVarsNote')}
        </p>

        {formattedError && (
          <Alert variant="error">
            <AlertCircle aria-hidden="true" />
            <AlertTitle>{t('density.errorTitle')}</AlertTitle>
            <AlertDescription>{formattedError.message}</AlertDescription>
          </Alert>
        )}
      </CardPanel>
    </Card>
  );
}
