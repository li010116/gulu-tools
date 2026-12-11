import {
  CheckCircle2,
  Copy,
  Eye,
  FolderKanban,
  Layers,
  MoreHorizontal,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '@/components/ui/menu';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DENSITY_MODES,
  DENSITY_SPECS,
  getScopedDensityAttributes,
  type DensityMode,
} from '@/design-system/density';
import { cn } from '@/shared/utils/cn';

export interface DensityPreviewProps {
  readonly activeMode: DensityMode;
  readonly onSelectMode?: (mode: DensityMode) => void;
  readonly modes?: readonly DensityMode[];
  readonly className?: string;
}

interface DensityWorkbenchCardProps {
  readonly mode: DensityMode;
  readonly isActive: boolean;
  readonly onSelect?: () => void;
}

function DensityWorkbenchCard({
  mode,
  isActive,
  onSelect,
}: DensityWorkbenchCardProps): ReactElement {
  const { t } = useTranslation('settings');
  const [scopeElement, setScopeElement] = useState<HTMLDivElement | null>(null);
  const [checked, setChecked] = useState(true);
  const [switched, setSwitched] = useState(mode !== 'compact');
  const spec = DENSITY_SPECS[mode];
  const portalProps = scopeElement ? { container: scopeElement } : undefined;

  return (
    <div
      ref={setScopeElement}
      {...getScopedDensityAttributes(mode)}
      className={cn(
        'flex flex-col rounded-lg border bg-card text-card-foreground transition-[border-color,box-shadow] duration-(--dt-duration-fast)',
        isActive ? 'border-primary ring-1 ring-primary' : 'border-border',
      )}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-(--dt-space-inline) border-b p-(--dt-space-panel)">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-heading text-(--dt-font-size-body) font-semibold text-foreground">
              {t(`density.modes.${mode}`)}
            </span>
            {isActive && (
              <Badge variant="info" size="sm">
                <CheckCircle2 aria-hidden="true" />
                {t('density.preview.activeBadge')}
              </Badge>
            )}
          </div>
          <p className="dt-tabular font-mono text-(--dt-font-size-label) text-muted-foreground">
            Ctrl {spec.controlHeightMd} · Row {spec.tableRowHeight} · Pad {spec.panelPadding}
          </p>
        </div>

        {onSelect && !isActive && (
          <Button size="xs" variant="outline" onClick={onSelect}>
            {t('density.preview.applyAction')}
          </Button>
        )}
      </div>

      {/* Realistic live density workbench consuming real Density Tokens */}
      <div className="flex flex-1 flex-col gap-(--dt-space-form-gap) p-(--dt-space-panel)">
        {/* Simulated navigation rail + toolbar */}
        <div className="grid grid-cols-[minmax(0,0.42fr)_minmax(0,1fr)] gap-(--dt-space-inline)">
          <div className="flex flex-col gap-(--dt-nav-item-gap) rounded-md border bg-muted/40 p-1">
            {[
              { key: 'overview', label: t('density.preview.navOverview'), active: true },
              { key: 'nodes', label: t('density.preview.navNodes'), active: false },
              { key: 'rules', label: t('density.preview.navRules'), active: false },
            ].map((item) => (
              <div
                key={item.key}
                className={cn(
                  'flex h-(--dt-nav-item-h) items-center gap-1.5 rounded-sm px-2 text-(--dt-font-size-secondary)',
                  item.active
                    ? 'bg-(--dt-surface-selected) font-medium text-foreground'
                    : 'text-muted-foreground',
                )}
              >
                <FolderKanban className="size-(--dt-nav-icon-size) shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </div>
            ))}
          </div>

          <div className="flex min-w-0 flex-col gap-(--dt-space-form-gap)">
            {/* Toolbar */}
            <div className="flex min-h-(--dt-toolbar-h) flex-wrap items-center gap-(--dt-space-toolbar-gap) rounded-md border bg-muted/30 px-2 py-1">
              <Input
                className="min-w-24 flex-1"
                size="sm"
                aria-label={t('density.preview.filterPlaceholder')}
                placeholder={t('density.preview.filterPlaceholder')}
              />
              <Button size="sm">
                <Play aria-hidden="true" />
                {t('density.preview.primaryAction')}
              </Button>
              <Menu>
                <MenuTrigger
                  render={
                    <Button
                      size="icon-sm"
                      variant="outline"
                      aria-label={t('density.preview.menuTrigger')}
                    />
                  }
                >
                  <MoreHorizontal aria-hidden="true" />
                </MenuTrigger>
                <MenuPopup align="end" portalProps={portalProps}>
                  <MenuItem>
                    <Eye aria-hidden="true" />
                    {t('density.preview.menuInspect')}
                  </MenuItem>
                  <MenuItem>
                    <Copy aria-hidden="true" />
                    {t('density.preview.menuCopyId')}
                  </MenuItem>
                </MenuPopup>
              </Menu>
            </div>

            {/* Form controls row (Checkbox + Switch) */}
            <div className="flex flex-wrap items-center justify-between gap-(--dt-space-inline) rounded-md border bg-background/60 px-(--dt-control-px-sm) py-(--dt-control-py-sm)">
              <label className="inline-flex cursor-pointer items-center gap-2 text-(--dt-font-size-secondary) text-foreground">
                <Checkbox
                  checked={checked}
                  onCheckedChange={(value) => setChecked(Boolean(value))}
                />
                <span>{t('density.preview.checkboxLabel')}</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-(--dt-font-size-secondary) text-foreground">
                <span>{t('density.preview.switchLabel')}</span>
                <Switch
                  checked={switched}
                  onCheckedChange={(value) => setSwitched(Boolean(value))}
                />
              </label>
            </div>
          </div>
        </div>

        {/* Live Data Table consuming --dt-table-* */}
        <div className="overflow-hidden rounded-md border bg-card">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead>{t('density.preview.colKey')}</TableHead>
                <TableHead>{t('density.preview.colMetric')}</TableHead>
                <TableHead>{t('density.preview.colState')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow data-state="selected">
                <TableCell className="font-mono text-(--dt-font-size-mono) font-medium">
                  sample-alpha
                </TableCell>
                <TableCell className="dt-tabular font-mono text-(--dt-font-size-mono) text-muted-foreground">
                  {spec.tableRowHeight}
                </TableCell>
                <TableCell>
                  <Badge variant="success">{t('density.preview.stateActive')}</Badge>
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="font-mono text-(--dt-font-size-mono) font-medium">
                  sample-beta
                </TableCell>
                <TableCell className="dt-tabular font-mono text-(--dt-font-size-mono) text-muted-foreground">
                  {spec.controlHeightMd}
                </TableCell>
                <TableCell>
                  <Badge variant="outline">
                    <SlidersHorizontal aria-hidden="true" />
                    {t('density.preview.stateStandby')}
                  </Badge>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Explicit test-data note */}
      <div className="flex items-center justify-between border-t bg-muted/30 px-(--dt-space-panel) py-1.5 text-(--dt-font-size-label) text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <Layers className="size-3" aria-hidden="true" />
          data-density=&quot;{mode}&quot;
        </span>
        <span>{t('density.preview.testDataBadge')}</span>
      </div>
    </div>
  );
}

/**
 * Side-by-side live density comparison showcase powered strictly by real Design Tokens
 * and real coss ui components (navigation items, toolbar, inputs, form controls, menu, table, badges).
 */
export function DensityPreview({
  activeMode,
  onSelectMode,
  modes = DENSITY_MODES,
  className,
}: DensityPreviewProps): ReactElement {
  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-(--dt-space-card-gap)',
        modes.length >= 3 && 'xl:grid-cols-3',
        modes.length === 2 && 'lg:grid-cols-2',
        className,
      )}
    >
      {modes.map((mode) => (
        <DensityWorkbenchCard
          key={mode}
          mode={mode}
          isActive={mode === activeMode}
          onSelect={onSelectMode ? () => onSelectMode(mode) : undefined}
        />
      ))}
    </div>
  );
}
