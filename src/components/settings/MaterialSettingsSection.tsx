'use client';

import { Cpu, Gauge, Layers, RotateCcw, ShieldAlert, Sparkles, SunMedium } from 'lucide-react';
import type { KeyboardEvent, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  MATERIAL_QUALITY_MODES,
  useMaterialPreference,
  type MaterialQualityMode,
} from '@/design-system/materials';
import type { EffectsPreferencesDto } from '@/shared/ipc';

export interface MaterialSettingsSectionProps {
  readonly value: Pick<
    EffectsPreferencesDto,
    | 'glassMaterials'
    | 'shaderEffects'
    | 'materialQuality'
    | 'dynamicMaterialLighting'
    | 'lowPerformanceMode'
  >;
  readonly onChange: (patch: Partial<EffectsPreferencesDto>) => void;
  readonly onReset?: () => void;
}

function renderQualityIcon(mode: MaterialQualityMode): ReactElement {
  switch (mode) {
    case 'high':
      return <Sparkles aria-hidden="true" strokeWidth={1.75} />;
    case 'balanced':
      return <Gauge aria-hidden="true" strokeWidth={1.75} />;
    case 'low':
      return <SunMedium aria-hidden="true" strokeWidth={1.75} />;
    case 'off':
      return <Layers aria-hidden="true" strokeWidth={1.75} />;
    case 'auto':
    default:
      return <Cpu aria-hidden="true" strokeWidth={1.75} />;
  }
}

/**
 * Reusable global Material & Shader preference section for Settings & Component Lab.
 * Persists via unified Rust `EffectsPreferencesDto` and obeys theme/contrast/motion accessibility limits.
 */
export function MaterialSettingsSection({
  value,
  onChange,
  onReset,
}: MaterialSettingsSectionProps): ReactElement {
  const { t } = useTranslation(['settings', 'common']);
  const runtime = useMaterialPreference();

  const handleQualityKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ): void => {
    let nextIndex = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % MATERIAL_QUALITY_MODES.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex =
        (currentIndex - 1 + MATERIAL_QUALITY_MODES.length) % MATERIAL_QUALITY_MODES.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = MATERIAL_QUALITY_MODES.length - 1;
    }

    if (nextIndex >= 0) {
      event.preventDefault();
      const target = MATERIAL_QUALITY_MODES[nextIndex];
      if (target) {
        onChange({ materialQuality: target });
      }
    }
  };

  const isDegradedByEnvironment =
    runtime.highContrast ||
    runtime.forcedColors ||
    runtime.environment.prefersReducedTransparency ||
    (!runtime.environment.webglSupported && runtime.effectiveQuality !== 'off');

  return (
    <Panel
      actions={
        onReset ? (
          <Button onClick={onReset} size="xs" variant="ghost">
            <Icon icon={RotateCcw} size="sm" />
            {t('settings:materials.reset')}
          </Button>
        ) : undefined
      }
      title={
        <span className="inline-flex items-center gap-2">
          <Icon icon={Layers} size="sm" tone="primary" />
          <span>{t('settings:materials.title')}</span>
        </span>
      }
    >
      <div className="space-y-(--dt-space-form-gap)">
        <p className="text-(--dt-font-size-caption) text-muted-foreground">
          {t('settings:materials.description')}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <TooltipProvider delay={250}>
            <SegmentedControl
              aria-label={t('settings:materials.qualityLabel')}
              role="radiogroup"
              size="default"
            >
              {MATERIAL_QUALITY_MODES.map((mode, index) => {
                const selected = value.materialQuality === mode;
                const label = t(`settings:materials.qualities.${mode}.label`);
                const desc = t(`settings:materials.qualities.${mode}.description`);

                return (
                  <Tooltip key={mode}>
                    <TooltipTrigger
                      render={
                        <SegmentedControlItem
                          aria-checked={selected}
                          data-checked={selected ? '' : undefined}
                          data-material-quality-option={mode}
                          onClick={() => onChange({ materialQuality: mode })}
                          onKeyDown={(event) => handleQualityKeyDown(event, index)}
                          role="radio"
                          tabIndex={selected ? 0 : -1}
                        >
                          {renderQualityIcon(mode)}
                          <span>{label}</span>
                        </SegmentedControlItem>
                      }
                    />
                    <TooltipPopup>{desc}</TooltipPopup>
                  </Tooltip>
                );
              })}
            </SegmentedControl>
          </TooltipProvider>

          <div className="flex flex-wrap items-center gap-2 text-(--dt-font-size-caption)">
            <span className="text-muted-foreground">{t('settings:materials.effectiveLabel')}:</span>
            <Badge variant={runtime.shaderAllowed ? 'info' : 'secondary'}>
              {t(`settings:materials.qualities.${runtime.effectiveQuality}.label`)}
            </Badge>
          </div>
        </div>

        {isDegradedByEnvironment ? (
          <div
            className="flex items-start gap-2 rounded-md border border-(--dt-status-warning)/30 bg-(--dt-status-warning-soft) px-(--dt-space-panel) py-2 text-(--dt-font-size-caption) text-(--dt-status-warning)"
            role="status"
          >
            <Icon className="mt-0.5 shrink-0" icon={ShieldAlert} size="sm" tone="warning" />
            <span>{t('settings:materials.accessibilityNotice')}</span>
          </div>
        ) : null}

        <div className="divide-y divide-border/70 rounded-md border border-border/80">
          <label className="flex cursor-pointer items-center justify-between gap-4 px-(--dt-space-panel) py-2.5">
            <div className="min-w-0">
              <div className="font-medium text-(--dt-font-size-body) text-foreground">
                {t('settings:materials.enableGlass')}
              </div>
              <div className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('settings:materials.enableGlassDesc')}
              </div>
            </div>
            <Switch
              checked={value.glassMaterials}
              onCheckedChange={(checked) => onChange({ glassMaterials: Boolean(checked) })}
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-4 px-(--dt-space-panel) py-2.5">
            <div className="min-w-0">
              <div className="font-medium text-(--dt-font-size-body) text-foreground">
                {t('settings:materials.enableShader')}
              </div>
              <div className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('settings:materials.enableShaderDesc')}
              </div>
            </div>
            <Switch
              checked={value.shaderEffects}
              disabled={!value.glassMaterials}
              onCheckedChange={(checked) => onChange({ shaderEffects: Boolean(checked) })}
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-4 px-(--dt-space-panel) py-2.5">
            <div className="min-w-0">
              <div className="font-medium text-(--dt-font-size-body) text-foreground">
                {t('settings:materials.dynamicLighting')}
              </div>
              <div className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('settings:materials.dynamicLightingDesc')}
              </div>
            </div>
            <Switch
              checked={value.dynamicMaterialLighting}
              disabled={!value.glassMaterials}
              onCheckedChange={(checked) => onChange({ dynamicMaterialLighting: Boolean(checked) })}
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-4 px-(--dt-space-panel) py-2.5">
            <div className="min-w-0">
              <div className="font-medium text-(--dt-font-size-body) text-foreground">
                {t('settings:icons.lowPerformance')}
              </div>
              <div className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('settings:icons.lowPerformanceDesc')}
              </div>
            </div>
            <Switch
              checked={value.lowPerformanceMode}
              onCheckedChange={(checked) => onChange({ lowPerformanceMode: Boolean(checked) })}
            />
          </label>
        </div>
      </div>
    </Panel>
  );
}
