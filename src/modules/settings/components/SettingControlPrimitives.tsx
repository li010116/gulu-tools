import { Check, Info, RotateCcw } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/ui/panel';
import { ACCENT_PRESETS, isValidHexAccent, type AccentColorValue } from '@/design-system/themes';
import { cn } from '@/shared/utils/cn';
import type { SettingAvailability } from '../registry/settingsTypes';

export interface SettingSectionProps {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly onResetSection?: () => void;
  readonly resetLabel?: string;
  readonly children: ReactNode;
}

export function SettingSection({
  title,
  description,
  onResetSection,
  resetLabel,
  children,
}: SettingSectionProps): ReactElement {
  return (
    <Panel
      actions={
        onResetSection && resetLabel ? (
          <Button onClick={onResetSection} size="xs" variant="ghost">
            <RotateCcw className="size-3.5" />
            {resetLabel}
          </Button>
        ) : undefined
      }
      title={title}
    >
      {description ? (
        <p className="mb-3 text-(--dt-font-size-caption) text-muted-foreground">{description}</p>
      ) : null}
      <div className="divide-y divide-border/60">{children}</div>
    </Panel>
  );
}

export interface SettingRowProps {
  readonly id?: string;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly modified?: boolean;
  readonly onReset?: () => void;
  readonly applyMode?: 'instant' | 'confirm' | 'restart';
  readonly availability?: SettingAvailability;
  readonly dependencyReason?: string;
  readonly reservedTask?: string;
  readonly highlighted?: boolean;
  readonly children: ReactNode;
}

export function SettingRow({
  id,
  title,
  description,
  modified = false,
  onReset,
  applyMode = 'instant',
  availability = 'available',
  dependencyReason,
  reservedTask,
  highlighted = false,
  children,
}: SettingRowProps): ReactElement {
  const { t } = useTranslation('settingsCenter');

  return (
    <div
      className={cn(
        'flex flex-col gap-3 py-3 first:pt-1 last:pb-1 sm:flex-row sm:items-start sm:justify-between',
        highlighted &&
          '-mx-2 rounded-md bg-(--dt-brand-primary-soft) px-2 ring-1 ring-(--dt-focus-ring)',
        availability !== 'available' && 'opacity-80',
      )}
      data-setting-id={id}
      id={id}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-(--dt-font-size-body) text-foreground">{title}</span>
          {modified ? (
            <Badge className="gap-1" size="sm" variant="info">
              <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
              {t('common.modified')}
            </Badge>
          ) : null}
          {applyMode === 'restart' ? (
            <Badge size="sm" variant="warning">
              {t('common.restartRequired')}
            </Badge>
          ) : null}
          {reservedTask ? (
            <Badge size="sm" variant="outline">
              {t('common.reservedFor', { task: reservedTask })}
            </Badge>
          ) : null}
          {modified && onReset && availability === 'available' ? (
            <Button
              aria-label={t('common.resetItem')}
              onClick={onReset}
              size="icon-xs"
              title={t('common.resetItem')}
              variant="ghost"
            >
              <RotateCcw className="size-3" />
            </Button>
          ) : null}
        </div>
        {description ? (
          <p className="text-(--dt-font-size-caption) text-muted-foreground">{description}</p>
        ) : null}
        {dependencyReason ? (
          <p className="inline-flex items-center gap-1.5 text-(--dt-font-size-caption) text-warning-foreground">
            <Info className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{dependencyReason}</span>
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:pt-0.5">{children}</div>
    </div>
  );
}

export interface AccentColorPickerProps {
  readonly value: AccentColorValue;
  readonly onChange: (next: AccentColorValue) => void;
}

export function AccentColorPicker({ value, onChange }: AccentColorPickerProps): ReactElement {
  const { t } = useTranslation('settingsCenter');
  const [customInput, setCustomInput] = useState<string>(value.startsWith('#') ? value : '#2563EB');

  const handleApplyHex = () => {
    if (isValidHexAccent(customInput)) {
      onChange(customInput.trim().toUpperCase() as `#${string}`);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="radiogroup"
        aria-label={t('items.appearance.accentColor.title')}
      >
        {ACCENT_PRESETS.map((preset) => {
          const active = value === preset.id;
          return (
            <button
              aria-checked={active}
              aria-label={t(`appearance.accents.${preset.id}`)}
              className={cn(
                'relative inline-flex size-7 cursor-pointer items-center justify-center rounded-full border transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'border-foreground ring-2 ring-ring ring-offset-2 ring-offset-background'
                  : 'border-border',
              )}
              key={preset.id}
              onClick={() => onChange(preset.id)}
              role="radio"
              style={{ backgroundColor: preset.swatchHex }}
              title={t(`appearance.accents.${preset.id}`)}
              type="button"
            >
              {active ? (
                <Check className="size-3.5 text-white drop-shadow" aria-hidden="true" />
              ) : null}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-1.5">
        <Input
          aria-label={t('appearance.customHexLabel')}
          className="h-7 w-24 font-mono text-(--dt-font-size-xs)"
          maxLength={7}
          onChange={(e) => setCustomInput(e.target.value)}
          placeholder="#2563EB"
          size="sm"
          value={customInput}
        />
        <Button
          disabled={!isValidHexAccent(customInput)}
          onClick={handleApplyHex}
          size="xs"
          variant={value.startsWith('#') ? 'default' : 'outline'}
        >
          {t('appearance.applyHex')}
        </Button>
      </div>
    </div>
  );
}
