'use client';

import { Activity, Monitor, RotateCcw, ShieldAlert, Sparkles, Wind, ZapOff } from 'lucide-react';
import type { KeyboardEvent, ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { MOTION_MODES, useMotionPreference, type MotionMode } from '@/design-system/motion';
import type { EffectsPreferencesDto } from '@/shared/ipc';

export interface MotionSettingsSectionProps {
  readonly value: Pick<
    EffectsPreferencesDto,
    | 'motionMode'
    | 'pageTransitions'
    | 'dataAnimations'
    | 'animatedIcons'
    | 'pauseNonEssentialAnimations'
    | 'lowPerformanceMode'
  >;
  readonly onChange: (patch: Partial<EffectsPreferencesDto>) => void;
  readonly onReset?: () => void;
}

function renderMotionModeIcon(mode: MotionMode): ReactElement {
  switch (mode) {
    case 'full':
      return <Sparkles aria-hidden="true" strokeWidth={1.75} />;
    case 'reduced':
      return <Wind aria-hidden="true" strokeWidth={1.75} />;
    case 'off':
      return <ZapOff aria-hidden="true" strokeWidth={1.75} />;
    case 'system':
    default:
      return <Monitor aria-hidden="true" strokeWidth={1.75} />;
  }
}

/**
 * Reusable global Motion & Effects preferences block for Appearance Settings & Component Lab.
 * Persists via `EffectsPreferencesDto` (shared with Icon & upcoming Shader systems).
 */
export function MotionSettingsSection({
  value,
  onChange,
  onReset,
}: MotionSettingsSectionProps): ReactElement {
  const { t } = useTranslation(['settings', 'common']);
  const { effectiveMode, systemReducedMotion, manualReducedMotion } = useMotionPreference();

  const a11yCapped =
    (systemReducedMotion || manualReducedMotion) &&
    (value.motionMode === 'full' || value.motionMode === 'system');

  const handleModeKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ): void => {
    let nextIndex = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % MOTION_MODES.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + MOTION_MODES.length) % MOTION_MODES.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = MOTION_MODES.length - 1;
    }

    if (nextIndex >= 0) {
      event.preventDefault();
      const targetMode = MOTION_MODES[nextIndex];
      if (targetMode) {
        onChange({ motionMode: targetMode });
      }
    }
  };

  return (
    <Panel
      actions={
        onReset ? (
          <Button onClick={onReset} size="xs" variant="ghost">
            <Icon icon={RotateCcw} size="sm" />
            {t('settings:motion.reset')}
          </Button>
        ) : undefined
      }
      title={
        <span className="inline-flex items-center gap-2">
          <Icon icon={Activity} size="sm" tone="primary" />
          <span>{t('settings:motion.title')}</span>
        </span>
      }
    >
      <div className="space-y-(--dt-space-form-gap)">
        <p className="text-(--dt-font-size-caption) text-muted-foreground">
          {t('settings:motion.description')}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <TooltipProvider delay={250}>
            <SegmentedControl
              aria-label={t('settings:motion.modeLabel')}
              role="radiogroup"
              size="default"
            >
              {MOTION_MODES.map((mode, index) => {
                const selected = value.motionMode === mode;
                const label = t(`settings:motion.modes.${mode}.label`);
                const desc = t(`settings:motion.modes.${mode}.description`);

                return (
                  <Tooltip key={mode}>
                    <TooltipTrigger
                      render={
                        <SegmentedControlItem
                          aria-checked={selected}
                          data-checked={selected ? '' : undefined}
                          data-motion-option={mode}
                          onClick={() => onChange({ motionMode: mode })}
                          onKeyDown={(event) => handleModeKeyDown(event, index)}
                          role="radio"
                          tabIndex={selected ? 0 : -1}
                        >
                          {renderMotionModeIcon(mode)}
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
            <span className="text-muted-foreground">{t('settings:motion.effectiveLabel')}:</span>
            <Badge variant={effectiveMode === 'full' ? 'info' : 'secondary'}>
              {t(`settings:motion.modes.${effectiveMode}.label`)}
            </Badge>
          </div>
        </div>

        {a11yCapped ? (
          <div
            className="flex items-start gap-2 rounded-md border border-(--dt-status-warning)/30 bg-(--dt-status-warning-soft) px-(--dt-space-panel) py-2 text-(--dt-font-size-caption) text-(--dt-status-warning)"
            role="status"
          >
            <Icon className="mt-0.5 shrink-0" icon={ShieldAlert} size="sm" tone="warning" />
            <span>{t('settings:motion.a11yOverrideNotice')}</span>
          </div>
        ) : null}

        <div className="divide-y divide-border/70 rounded-md border border-border/80">
          <label className="flex cursor-pointer items-center justify-between gap-4 px-(--dt-space-panel) py-2.5">
            <div className="min-w-0">
              <div className="font-medium text-(--dt-font-size-body) text-foreground">
                {t('settings:motion.pageTransitions')}
              </div>
              <div className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('settings:motion.pageTransitionsDesc')}
              </div>
            </div>
            <Switch
              checked={value.pageTransitions}
              onCheckedChange={(checked) => onChange({ pageTransitions: Boolean(checked) })}
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-4 px-(--dt-space-panel) py-2.5">
            <div className="min-w-0">
              <div className="font-medium text-(--dt-font-size-body) text-foreground">
                {t('settings:motion.dataAnimations')}
              </div>
              <div className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('settings:motion.dataAnimationsDesc')}
              </div>
            </div>
            <Switch
              checked={value.dataAnimations}
              onCheckedChange={(checked) => onChange({ dataAnimations: Boolean(checked) })}
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-4 px-(--dt-space-panel) py-2.5">
            <div className="min-w-0">
              <div className="font-medium text-(--dt-font-size-body) text-foreground">
                {t('settings:icons.animatedIcons')}
              </div>
              <div className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('settings:icons.animatedIconsDesc')}
              </div>
            </div>
            <Switch
              checked={value.animatedIcons}
              onCheckedChange={(checked) => onChange({ animatedIcons: Boolean(checked) })}
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-4 px-(--dt-space-panel) py-2.5">
            <div className="min-w-0">
              <div className="font-medium text-(--dt-font-size-body) text-foreground">
                {t('settings:icons.pauseNonEssential')}
              </div>
              <div className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('settings:icons.pauseNonEssentialDesc')}
              </div>
            </div>
            <Switch
              checked={value.pauseNonEssentialAnimations}
              onCheckedChange={(checked) =>
                onChange({ pauseNonEssentialAnimations: Boolean(checked) })
              }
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
