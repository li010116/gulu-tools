import {
  CheckCircle2,
  Contrast,
  Copy,
  ExternalLink,
  FolderKanban,
  Info,
  Layers,
  Lock,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { DensityPreview, DensitySettingsSection } from '@/components/settings';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '@/components/ui/menu';
import { Radio, RadioGroup } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  DENSITY_SPECS,
  getScopedDensityAttributes,
  resolveReservedDensityAdapters,
  type DensitySyncSource,
} from '@/design-system/density';
import {
  invokeLocaleOpenPreviewWindow,
  invokeThemeOpenPreviewWindow,
  isTauriRuntime,
} from '@/shared/ipc';
import { useDensityStore } from '@/stores';

export function DensitySystemSection(): ReactElement {
  const { t } = useTranslation('settings');
  const mode = useDensityStore((state) => state.mode);
  const revision = useDensityStore((state) => state.revision);
  const lastSyncSource = useDensityStore((state) => state.lastSyncSource);
  const lastError = useDensityStore((state) => state.lastError);
  const setDensityMode = useDensityStore((state) => state.setDensityMode);
  const resetDensityMode = useDensityStore((state) => state.resetDensityMode);

  const [stateCheckInput, setStateCheckInput] = useState('');
  const [formCheckbox, setFormCheckbox] = useState(true);
  const [formSwitch, setFormSwitch] = useState(true);
  const [formRadio, setFormRadio] = useState('global');
  const [monacoUserOverride, setMonacoUserOverride] = useState(false);

  const spec = DENSITY_SPECS[mode];
  const adapters = resolveReservedDensityAdapters(mode, {
    monacoUserFontSizePx: monacoUserOverride ? 15 : undefined,
  });
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio.toFixed(2) : '1.00';

  const syncSourceLabelMap: Record<DensitySyncSource, string> = {
    init: t('density.status.sourceInit'),
    local: t('density.status.sourceLocal'),
    reset: t('density.status.sourceReset'),
    'cross-window': t('density.status.sourceCrossWindow'),
  };

  return (
    <TooltipProvider delay={200}>
      <div className="space-y-(--dt-space-section)">
        {/* 1. Reusable Settings Block + Live Status Snapshot */}
        <div className="grid grid-cols-1 gap-(--dt-space-card-gap) lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <DensitySettingsSection
            mode={mode}
            error={lastError}
            showCompactToggle
            onSelectMode={(next) => void setDensityMode(next)}
            onResetDefault={() => void resetDensityMode()}
          />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
                <SlidersHorizontal className="size-4 text-primary" aria-hidden="true" />
                {t('density.status.mode')}
              </CardTitle>
              <CardDescription>{t('density.status.dpiNote', { dpr })}</CardDescription>
            </CardHeader>
            <CardPanel>
              <dl className="dt-tabular grid grid-cols-[1fr_auto] gap-y-1.5 rounded-md border bg-muted/40 p-(--dt-space-panel) text-(--dt-font-size-caption)">
                <dt className="text-muted-foreground">{t('density.status.mode')}</dt>
                <dd>
                  <Badge variant="info" className="font-mono">
                    {t(`density.modes.${mode}`)} ({mode})
                  </Badge>
                </dd>
                <dt className="text-muted-foreground">{t('density.status.revision')}</dt>
                <dd className="font-mono font-medium text-foreground">#{revision}</dd>
                <dt className="text-muted-foreground">{t('density.status.syncSource')}</dt>
                <dd className="text-foreground">{syncSourceLabelMap[lastSyncSource]}</dd>
                <dt className="text-muted-foreground">{t('density.status.controlHeight')}</dt>
                <dd className="font-mono text-foreground">
                  {spec.controlHeightSm} / {spec.controlHeightMd} / {spec.controlHeightLg}
                </dd>
                <dt className="text-muted-foreground">{t('density.status.tableRowHeight')}</dt>
                <dd className="font-mono text-foreground">
                  H:{spec.tableHeaderHeight} · R:{spec.tableRowHeight}
                </dd>
                <dt className="text-muted-foreground">{t('density.status.panelPadding')}</dt>
                <dd className="font-mono text-foreground">{spec.panelPadding}</dd>
                <dt className="text-muted-foreground">{t('density.status.bodyFontSize')}</dt>
                <dd className="font-mono text-foreground">
                  {spec.bodyFontSize} / {spec.bodyLineHeight}
                </dd>
              </dl>
            </CardPanel>
          </Card>
        </div>

        {/* 2. Side-by-Side 3-Density Live Comparison */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
              <Layers className="size-4 text-primary" aria-hidden="true" />
              {t('density.preview.title')}
            </CardTitle>
            <CardDescription>{t('density.preview.description')}</CardDescription>
          </CardHeader>
          <CardPanel>
            <DensityPreview activeMode={mode} onSelectMode={(next) => void setDensityMode(next)} />
          </CardPanel>
        </Card>

        {/* 3. Live Global Component Matrix (Forms, Nav, Toolbar, List, Portals, Long Copy) */}
        <Card>
          <CardHeader>
            <CardTitle className="text-(--dt-font-size-section)">
              {t('density.section.liveMatrixTitle')}
            </CardTitle>
            <CardDescription>{t('density.section.liveMatrixDesc')}</CardDescription>
          </CardHeader>
          <CardPanel className="grid grid-cols-1 gap-(--dt-space-card-gap) lg:grid-cols-2">
            {/* Toolbar + State Preservation Input + Multi-Language Long Labels */}
            <div className="space-y-(--dt-space-form-gap) rounded-lg border bg-muted/25 p-(--dt-space-panel)">
              <h3 className="text-(--dt-font-size-caption) font-semibold text-foreground">
                {t('density.section.toolbarSampleTitle')}
              </h3>
              <div className="space-y-1.5">
                <label
                  htmlFor="density-state-check-input"
                  className="block text-(--dt-font-size-caption) font-medium text-foreground"
                >
                  {t('density.section.longCopyLabel')}
                </label>
                <Input
                  id="density-state-check-input"
                  value={stateCheckInput}
                  onChange={(event) => setStateCheckInput(event.target.value)}
                  placeholder={t('density.section.longCopyPlaceholder')}
                />
              </div>
              <div className="flex min-h-(--dt-toolbar-h) flex-wrap items-center gap-(--dt-space-toolbar-gap) rounded-md border bg-card px-(--dt-control-px-sm) py-1">
                <Button>
                  <Play aria-hidden="true" />
                  {t('density.section.longCopyAction')}
                </Button>
                <Button variant="outline">{t('density.section.longCopySecondary')}</Button>
              </div>
            </div>

            {/* Form Controls & WCAG 2.2 AA Hit Targets */}
            <div className="space-y-(--dt-space-form-gap) rounded-lg border bg-muted/25 p-(--dt-space-panel)">
              <h3 className="text-(--dt-font-size-caption) font-semibold text-foreground">
                {t('density.section.formSampleTitle')}
              </h3>
              <div className="flex flex-wrap items-center gap-(--dt-space-group-gap)">
                <label className="inline-flex cursor-pointer items-center gap-2 text-(--dt-font-size-body)">
                  <Checkbox
                    checked={formCheckbox}
                    onCheckedChange={(value) => setFormCheckbox(Boolean(value))}
                  />
                  <span>{t('density.preview.checkboxLabel')}</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-(--dt-font-size-body)">
                  <Switch
                    checked={formSwitch}
                    onCheckedChange={(value) => setFormSwitch(Boolean(value))}
                  />
                  <span>{t('density.preview.switchLabel')}</span>
                </label>
              </div>
              <RadioGroup value={formRadio} onValueChange={(value) => setFormRadio(String(value))}>
                <label className="inline-flex cursor-pointer items-center gap-2 text-(--dt-font-size-body)">
                  <Radio value="global" />
                  <span>{t('density.section.radioOptionA')}</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-(--dt-font-size-body)">
                  <Radio value="ops" />
                  <span>{t('density.section.radioOptionB')}</span>
                </label>
              </RadioGroup>
            </div>

            {/* Navigation + Tabs + Inspector Property List */}
            <div className="space-y-(--dt-space-form-gap) rounded-lg border bg-muted/25 p-(--dt-space-panel)">
              <h3 className="text-(--dt-font-size-caption) font-semibold text-foreground">
                {t('density.section.navSampleTitle')}
              </h3>
              <Tabs defaultValue="nav">
                <TabsList>
                  <TabsTab value="nav">{t('density.preview.navOverview')}</TabsTab>
                  <TabsTab value="list">{t('density.section.listSampleTitle')}</TabsTab>
                </TabsList>
                <TabsPanel value="nav" className="pt-2">
                  <div className="flex flex-col gap-(--dt-nav-item-gap)">
                    {[
                      t('density.preview.navOverview'),
                      t('density.preview.navNodes'),
                      t('density.preview.navRules'),
                    ].map((label, idx) => (
                      <div
                        key={label}
                        className={
                          idx === 0
                            ? 'flex h-(--dt-nav-item-h) items-center justify-between rounded-md bg-(--dt-surface-selected) px-(--dt-control-px-sm) text-(--dt-font-size-body) font-medium text-foreground'
                            : 'flex h-(--dt-nav-item-h) items-center justify-between rounded-md px-(--dt-control-px-sm) text-(--dt-font-size-body) text-muted-foreground hover:bg-accent'
                        }
                      >
                        <span className="inline-flex items-center gap-2">
                          <FolderKanban
                            className="size-(--dt-nav-icon-size) shrink-0"
                            aria-hidden="true"
                          />
                          <span>{label}</span>
                        </span>
                        <Badge variant={idx === 0 ? 'info' : 'outline'} size="sm">
                          {idx === 0
                            ? t('density.preview.stateActive')
                            : t('density.preview.stateStandby')}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </TabsPanel>
                <TabsPanel value="list" className="pt-2">
                  <div className="divide-y rounded-md border bg-card">
                    {[
                      { k: '--dt-list-item-h', v: spec.listItemHeight },
                      { k: '--dt-tree-node-h', v: spec.treeNodeHeight },
                      { k: '--dt-inspector-row-h', v: spec.inspectorRowHeight },
                    ].map((row) => (
                      <div
                        key={row.k}
                        className="flex h-(--dt-inspector-row-h) items-center justify-between px-(--dt-table-cell-px) text-(--dt-font-size-secondary)"
                      >
                        <span className="font-mono text-muted-foreground">{row.k}</span>
                        <span className="dt-tabular font-mono font-medium text-foreground">
                          {row.v}
                        </span>
                      </div>
                    ))}
                  </div>
                </TabsPanel>
              </Tabs>
            </div>

            {/* Portal Overlays (Dialog, Menu, Tooltip) */}
            <div className="space-y-(--dt-space-form-gap) rounded-lg border bg-muted/25 p-(--dt-space-panel)">
              <h3 className="text-(--dt-font-size-caption) font-semibold text-foreground">
                {t('density.section.overlaySampleTitle')}
              </h3>
              <div className="flex flex-wrap items-center gap-(--dt-space-toolbar-gap)">
                <Dialog>
                  <DialogTrigger render={<Button />}>
                    {t('density.section.dialogTrigger')}
                  </DialogTrigger>
                  <DialogPopup>
                    <DialogHeader>
                      <DialogTitle>{t('density.section.dialogTitle')}</DialogTitle>
                      <DialogDescription>{t('density.section.dialogDesc')}</DialogDescription>
                    </DialogHeader>
                    <DialogPanel>
                      <p className="text-(--dt-font-size-body) text-foreground">
                        {t('density.section.dialogBody')}
                      </p>
                    </DialogPanel>
                    <DialogFooter>
                      <DialogClose render={<Button variant="outline" />}>
                        {t('density.section.dialogClose')}
                      </DialogClose>
                    </DialogFooter>
                  </DialogPopup>
                </Dialog>

                <Menu>
                  <MenuTrigger render={<Button variant="outline" />}>
                    {t('density.preview.menuTrigger')}
                  </MenuTrigger>
                  <MenuPopup align="start">
                    <MenuItem>
                      <Info aria-hidden="true" />
                      {t('density.preview.menuInspect')}
                    </MenuItem>
                    <MenuItem>
                      <Copy aria-hidden="true" />
                      {t('density.preview.menuCopyId')}
                    </MenuItem>
                  </MenuPopup>
                </Menu>

                <Tooltip>
                  <TooltipTrigger render={<Button variant="secondary" />}>
                    <Info aria-hidden="true" />
                    Tooltip
                  </TooltipTrigger>
                  <TooltipPopup>
                    {t('density.selector.tooltip', {
                      mode: t(`density.modes.${mode}`),
                      controlHeight: spec.controlHeightMd,
                      rowHeight: spec.tableRowHeight,
                    })}
                  </TooltipPopup>
                </Tooltip>
              </div>
              <p className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('density.section.dialogDesc')}
              </p>
            </div>
          </CardPanel>
        </Card>

        {/* 4. Scoped Density Override & Light/Dark Combination */}
        <div className="grid grid-cols-1 gap-(--dt-space-card-gap) lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
                <Lock className="size-4 text-primary" aria-hidden="true" />
                {t('density.section.scopedOverrideTitle')}
              </CardTitle>
              <CardDescription>{t('density.section.scopedOverrideDesc')}</CardDescription>
            </CardHeader>
            <CardPanel className="space-y-(--dt-space-form-gap)">
              <div
                {...getScopedDensityAttributes('compact', true)}
                className="space-y-2 rounded-lg border border-dashed border-(--dt-border-strong) bg-muted/30 p-(--dt-space-panel)"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="warning">
                    <Lock aria-hidden="true" />
                    {t('density.section.scopedFixedBadge')}
                  </Badge>
                  <Button size="sm" variant="outline">
                    {t('density.preview.primaryAction')}
                  </Button>
                </div>
                <p className="text-(--dt-font-size-caption) text-muted-foreground">
                  {t('density.section.scopedFixedDesc')}
                </p>
              </div>

              <div className="space-y-2 rounded-lg border bg-card p-(--dt-space-panel)">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="success">
                    <CheckCircle2 aria-hidden="true" />
                    {t('density.section.scopedInheritBadge', {
                      mode: t(`density.modes.${mode}`),
                    })}
                  </Badge>
                  <Button size="sm">{t('density.preview.primaryAction')}</Button>
                </div>
                <p className="text-(--dt-font-size-caption) text-muted-foreground">
                  {t('density.section.scopedInheritDesc')}
                </p>
              </div>
            </CardPanel>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
                <Contrast className="size-4 text-primary" aria-hidden="true" />
                {t('density.section.themeComboTitle')}
              </CardTitle>
              <CardDescription>{t('density.section.themeComboDesc')}</CardDescription>
            </CardHeader>
            <CardPanel className="grid grid-cols-1 gap-(--dt-space-inline) sm:grid-cols-2">
              {(['light', 'dark'] as const).map((polarity) => (
                <div
                  key={polarity}
                  data-theme={polarity}
                  className={
                    polarity === 'dark'
                      ? 'dark space-y-(--dt-space-form-gap) rounded-lg border bg-background p-(--dt-space-panel) text-foreground'
                      : 'space-y-(--dt-space-form-gap) rounded-lg border bg-background p-(--dt-space-panel) text-foreground'
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-(--dt-font-size-label) font-semibold uppercase">
                      {polarity} × {mode}
                    </span>
                    <Badge variant="success" size="sm">
                      {spec.controlHeightMd}
                    </Badge>
                  </div>
                  <Input size="sm" readOnly value={`${polarity} / ${spec.tableRowHeight}`} />
                  <div className="flex flex-wrap gap-(--dt-space-toolbar-gap)">
                    <Button size="sm">{t('density.preview.primaryAction')}</Button>
                    <Button size="sm" variant="outline">
                      {t('density.preview.menuTrigger')}
                    </Button>
                  </div>
                </div>
              ))}
            </CardPanel>
          </Card>
        </div>

        {/* 5. Specialized Component Density Contracts (Reserved) */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-(--dt-space-inline)">
              <div className="space-y-1">
                <CardTitle className="text-(--dt-font-size-section)">
                  {t('density.section.adaptersTitle')}
                </CardTitle>
                <CardDescription>{t('density.section.adaptersDesc')}</CardDescription>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-(--dt-font-size-caption) text-foreground">
                <Switch
                  checked={monacoUserOverride}
                  onCheckedChange={(value) => setMonacoUserOverride(Boolean(value))}
                />
                <span>{t('density.section.monacoOverrideLabel')}</span>
              </label>
            </div>
          </CardHeader>
          <CardPanel>
            <div className="overflow-hidden rounded-md border">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead>{t('density.section.adapterColTarget')}</TableHead>
                    <TableHead>{t('density.section.adapterColMetrics')}</TableHead>
                    <TableHead>{t('density.section.adapterColRule')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="font-mono font-medium">
                      TanStack Table / Virtual
                    </TableCell>
                    <TableCell className="dt-tabular font-mono text-(--dt-font-size-mono)">
                      row={adapters.dataTable.rowHeightPx}px · head=
                      {adapters.dataTable.headerHeightPx}
                      px · overscan={adapters.dataTable.virtualOverscan}
                    </TableCell>
                    <TableCell className="whitespace-normal text-(--dt-font-size-secondary) text-muted-foreground">
                      {t('density.section.adapterTableRule')}
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-mono font-medium">ECharts</TableCell>
                    <TableCell className="dt-tabular font-mono text-(--dt-font-size-mono)">
                      pad={adapters.echarts.containerPaddingPx}px · legendGap=
                      {adapters.echarts.legendItemGapPx}px · kpi={adapters.echarts.kpiCardPaddingPx}
                      px
                    </TableCell>
                    <TableCell className="whitespace-normal text-(--dt-font-size-secondary) text-muted-foreground">
                      {t('density.section.adapterChartRule')}
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-mono font-medium">Monaco Editor</TableCell>
                    <TableCell className="dt-tabular font-mono text-(--dt-font-size-mono)">
                      font={adapters.monacoEditor.fontSizePx}px · line=
                      {adapters.monacoEditor.lineHeightPx}px · bar=
                      {adapters.monacoEditor.toolbarHeightPx}px
                      {adapters.monacoEditor.respectsUserFontOverride ? ' (user)' : ''}
                    </TableCell>
                    <TableCell className="whitespace-normal text-(--dt-font-size-secondary) text-muted-foreground">
                      {t('density.section.adapterMonacoRule')}
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-mono font-medium">Log Viewer</TableCell>
                    <TableCell className="dt-tabular font-mono text-(--dt-font-size-mono)">
                      line={adapters.logViewer.lineHeightPx}px · font={adapters.logViewer.fontSize}{' '}
                      · badge={adapters.logViewer.badgeHeight}
                    </TableCell>
                    <TableCell className="whitespace-normal text-(--dt-font-size-secondary) text-muted-foreground">
                      {t('density.section.adapterLogRule')}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </CardPanel>
        </Card>

        {/* 6. Cross-Window Density Synchronization Test */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-(--dt-font-size-section)">
              <ExternalLink className="size-4 text-primary" aria-hidden="true" />
              {t('density.section.crossWindowTitle')}
            </CardTitle>
            <CardDescription>{t('density.section.crossWindowDesc')}</CardDescription>
          </CardHeader>
          <CardPanel className="space-y-(--dt-space-form-gap)">
            <div className="flex flex-wrap items-center gap-(--dt-space-toolbar-gap)">
              {isTauriRuntime() ? (
                <>
                  <Button variant="outline" onClick={() => void invokeThemeOpenPreviewWindow()}>
                    <ExternalLink aria-hidden="true" />
                    {t('density.section.openThemeWindow')}
                  </Button>
                  <Button variant="outline" onClick={() => void invokeLocaleOpenPreviewWindow()}>
                    <ExternalLink aria-hidden="true" />
                    {t('density.section.openLocaleWindow')}
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="outline"
                    render={<a href="#/theme-window" target="_blank" rel="noreferrer" />}
                  >
                    <ExternalLink aria-hidden="true" />
                    {t('density.section.openThemeWindow')}
                  </Button>
                  <Button
                    variant="outline"
                    render={<a href="#/i18n-window" target="_blank" rel="noreferrer" />}
                  >
                    <ExternalLink aria-hidden="true" />
                    {t('density.section.openLocaleWindow')}
                  </Button>
                </>
              )}
            </div>
            {!isTauriRuntime() && (
              <p className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('density.section.browserCrossTabHint')}
              </p>
            )}
          </CardPanel>
        </Card>
      </div>
    </TooltipProvider>
  );
}
