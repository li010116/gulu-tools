'use client';

import { RotateCcw, Sparkles } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { Switch } from '@/components/ui/switch';
import type { EffectsPreferencesDto } from '@/shared/ipc';

export interface IconSettingsSectionProps {
  readonly value: Pick<
    EffectsPreferencesDto,
    'animatedIcons' | 'pauseNonEssentialAnimations' | 'glassIcons' | 'lowPerformanceMode'
  >;
  readonly resolvedReducedMotion: boolean;
  readonly onChange: (patch: Partial<EffectsPreferencesDto>) => void;
  readonly onReset?: () => void;
}

/**
 * Reusable Icon & Visual Effects preference section for the future Settings Center.
 * Shares persisted settings with the upcoming Motion System without duplicating reduced-motion config.
 */
export function IconSettingsSection({
  value,
  resolvedReducedMotion,
  onChange,
  onReset,
}: IconSettingsSectionProps): ReactElement {
  const { t } = useTranslation(['settings', 'common']);

  return (
    <Panel
      actions={
        onReset ? (
          <Button onClick={onReset} size="xs" variant="ghost">
            <Icon icon={RotateCcw} size="sm" />
            {t('common:actions.clear')}
          </Button>
        ) : undefined
      }
      title={
        <span className="inline-flex items-center gap-2">
          <Icon icon={Sparkles} size="sm" tone="primary" />
          <span>{t('settings:icons.title')}</span>
        </span>
      }
    >
      <div className="space-y-(--dt-space-form-gap)">
        <p className="text-(--dt-font-size-caption) text-muted-foreground">
          {t('settings:icons.description')}
        </p>

        <div className="divide-y divide-border/70 rounded-md border border-border/80">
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
                {t('settings:icons.glassIcons')}
              </div>
              <div className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('settings:icons.glassIconsDesc')}
              </div>
            </div>
            <Switch
              checked={value.glassIcons}
              onCheckedChange={(checked) => onChange({ glassIcons: Boolean(checked) })}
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

        <p className="text-(--dt-font-size-caption) text-muted-foreground">
          {resolvedReducedMotion
            ? t('settings:icons.reducedMotionActive')
            : t('settings:icons.reducedMotionInactive')}
        </p>
      </div>
    </Panel>
  );
}
