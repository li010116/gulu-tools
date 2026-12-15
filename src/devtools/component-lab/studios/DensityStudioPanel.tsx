import { RotateCcw } from 'lucide-react';
import { useState, type CSSProperties, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/ui/panel';
import { Slider } from '@/components/ui/slider';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { DensityMode } from '@/design-system/density';

export function DensityStudioPanel(): ReactElement {
  const { t } = useTranslation('componentLab');
  const [customControlHeight, setCustomControlHeight] = useState(32);
  const [customPanelPadding, setCustomPanelPadding] = useState(16);
  const [customRowHeight, setCustomRowHeight] = useState(34);

  const customVars: CSSProperties = {
    ['--dt-control-h-md' as string]: `${customControlHeight}px`,
    ['--dt-space-panel' as string]: `${customPanelPadding}px`,
    ['--dt-table-row-h' as string]: `${customRowHeight}px`,
  };

  const modes: readonly DensityMode[] = ['compact', 'standard', 'comfortable'];

  return (
    <div className="space-y-(--dt-space-section)">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {modes.map((mode) => (
          <div
            key={mode}
            className="space-y-3 rounded-xl border border-(--dt-border-default) bg-(--dt-surface-base) p-(--dt-space-panel)"
            data-density={mode}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-(--dt-font-size-body) capitalize">{mode}</span>
              <Badge size="sm" variant="outline">
                data-density={mode}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="default">
                Primary
              </Button>
              <Button size="sm" variant="outline">
                Cancel
              </Button>
              <Badge size="sm" variant="info">
                Active
              </Badge>
            </div>

            <Input defaultValue={`Sample ${mode} input`} />

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Service</TableHead>
                  <TableHead>Port</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>api-gateway</TableCell>
                  <TableCell className="font-mono dt-tabular">8080</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>metrics-agent</TableCell>
                  <TableCell className="font-mono dt-tabular">9090</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        ))}
      </div>

      <Panel className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-(--dt-font-size-body)">
              {t('densityStudio.localTunerTitle')}
            </h3>
            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('densityStudio.localTunerDesc')}
            </p>
          </div>
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              setCustomControlHeight(32);
              setCustomPanelPadding(16);
              setCustomRowHeight(34);
            }}
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            {t('densityStudio.resetTuner')}
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span>--dt-control-h-md</span>
              <span className="font-mono tabular-nums">{customControlHeight}px</span>
            </div>
            <Slider
              getAriaLabel={() => 'Control height'}
              max={46}
              min={24}
              value={customControlHeight}
              onValueChange={(v) => setCustomControlHeight(Array.isArray(v) ? (v[0] ?? 32) : v)}
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span>--dt-space-panel</span>
              <span className="font-mono tabular-nums">{customPanelPadding}px</span>
            </div>
            <Slider
              getAriaLabel={() => 'Panel padding'}
              max={28}
              min={8}
              value={customPanelPadding}
              onValueChange={(v) => setCustomPanelPadding(Array.isArray(v) ? (v[0] ?? 16) : v)}
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span>--dt-table-row-h</span>
              <span className="font-mono tabular-nums">{customRowHeight}px</span>
            </div>
            <Slider
              getAriaLabel={() => 'Table row height'}
              max={48}
              min={24}
              value={customRowHeight}
              onValueChange={(v) => setCustomRowHeight(Array.isArray(v) ? (v[0] ?? 34) : v)}
            />
          </div>
        </div>

        <div
          className="rounded-lg border border-dashed border-(--dt-border-strong) bg-(--dt-surface-subtle) p-(--dt-space-panel)"
          style={customVars}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button>Tuned Button</Button>
            <Input className="max-w-xs" defaultValue="Tuned Control Height" />
          </div>
        </div>
      </Panel>
    </div>
  );
}
