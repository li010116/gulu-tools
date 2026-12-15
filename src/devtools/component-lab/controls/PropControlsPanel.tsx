import { Check, Copy, Download, RotateCcw } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import type { ComponentRegistryEntry, LabPropControl } from '../registry/labTypes';

export interface PropControlsPanelProps {
  readonly component: ComponentRegistryEntry;
  readonly values: Readonly<Record<string, unknown>>;
  readonly onChangeProp: (name: string, value: unknown) => void;
  readonly onReset: () => void;
}

function renderControlInput(
  control: LabPropControl,
  value: unknown,
  onChange: (next: unknown) => void,
): ReactElement {
  switch (control.type) {
    case 'boolean':
      return <Switch checked={Boolean(value)} onCheckedChange={(checked) => onChange(checked)} />;
    case 'slider': {
      const num = typeof value === 'number' ? value : Number(control.defaultValue ?? 0);
      return (
        <div className="flex w-40 min-w-0 items-center gap-2">
          <Slider
            className="min-w-0 flex-1 [&_[data-slot=slider-control]]:!min-w-0"
            getAriaLabel={() => control.label}
            max={control.max ?? 100}
            min={control.min ?? 0}
            step={control.step ?? 1}
            value={num}
            onValueChange={(val) => onChange(Array.isArray(val) ? val[0] : val)}
          />
          <span className="w-9 text-right font-mono text-[11px] tabular-nums text-muted-foreground">
            {num}
          </span>
        </div>
      );
    }
    case 'number':
      return (
        <Input
          className="w-28 font-mono tabular-nums"
          max={control.max}
          min={control.min}
          step={control.step ?? 1}
          type="number"
          value={String(value ?? control.defaultValue ?? 0)}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (Number.isFinite(parsed)) onChange(parsed);
          }}
        />
      );
    case 'color':
      return (
        <div className="flex items-center gap-1.5">
          <input
            aria-label={control.label}
            className="size-7 cursor-pointer rounded border border-(--dt-border-default) bg-transparent p-0.5"
            type="color"
            value={typeof value === 'string' && value.startsWith('#') ? value : '#2563EB'}
            onChange={(e) => onChange(e.target.value)}
          />
          <Input
            className="w-24 font-mono text-xs"
            value={String(value ?? control.defaultValue ?? '')}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      );
    case 'enum':
    case 'select':
    case 'size':
    case 'icon': {
      const options = control.options ?? [];
      const activeStr = String(value ?? control.defaultValue ?? '');
      const activeLabel = options.find((o) => o.value === activeStr)?.label ?? activeStr;
      return (
        <Select
          value={activeStr}
          onValueChange={(next) => {
            if (next !== null) onChange(next);
          }}
        >
          <SelectTrigger className="w-40" size="sm">
            <SelectValue>{activeLabel}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {options.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      );
    }
    case 'object':
    case 'array': {
      const serialized = JSON.stringify(value ?? control.defaultValue ?? {});
      return (
        <Input
          className="w-44 font-mono text-xs"
          value={serialized}
          onChange={(e) => {
            try {
              onChange(JSON.parse(e.target.value));
            } catch {
              // Keep last valid structured object until JSON parses cleanly.
            }
          }}
        />
      );
    }
    default:
      return (
        <Input
          className="w-44"
          value={String(value ?? control.defaultValue ?? '')}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}

export function PropControlsPanel({
  component,
  values,
  onChangeProp,
  onReset,
}: PropControlsPanelProps): ReactElement {
  const { t } = useTranslation('componentLab');
  const [copied, setCopied] = useState(false);

  const exportableConfig = JSON.stringify(
    {
      componentId: component.id,
      props: values,
    },
    null,
    2,
  );

  const handleCopyConfig = async () => {
    try {
      await navigator.clipboard.writeText(exportableConfig);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Ignore clipboard write failure in restricted environments.
    }
  };

  const handleExportJson = () => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') return;
    const blob = new Blob([exportableConfig], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${component.id}-props.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <Badge size="sm" variant="outline">
          {t('controlsPanel.count', { count: component.controls.length })}
        </Badge>
        <div className="flex flex-wrap items-center gap-1">
          <Button size="xs" variant="ghost" onClick={handleCopyConfig}>
            {copied ? (
              <Check aria-hidden="true" className="size-3.5 text-(--dt-status-success)" />
            ) : (
              <Copy aria-hidden="true" className="size-3.5" />
            )}
            {t('controlsPanel.copyProps')}
          </Button>
          <Button size="xs" variant="ghost" onClick={handleExportJson}>
            <Download aria-hidden="true" className="size-3.5" />
            {t('controlsPanel.exportProps')}
          </Button>
          <Button size="xs" variant="outline" onClick={onReset}>
            <RotateCcw aria-hidden="true" className="size-3.5" />
            {t('controlsPanel.resetProps')}
          </Button>
        </div>
      </div>

      {component.controls.length === 0 ? (
        <p className="text-(--dt-font-size-caption) text-muted-foreground">
          {t('controlsPanel.noControls')}
        </p>
      ) : (
        <div className="divide-y divide-(--dt-border-subtle) rounded-lg border border-(--dt-border-subtle) bg-(--dt-surface-base)">
          {component.controls.map((control) => (
            <div
              key={control.name}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-medium text-(--dt-font-size-caption)">{control.label}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {control.type}
                  </span>
                </div>
                {control.description ? (
                  <p className="text-[11px] text-muted-foreground">{control.description}</p>
                ) : null}
              </div>

              {renderControlInput(control, values[control.name], (next) =>
                onChangeProp(control.name, next),
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
