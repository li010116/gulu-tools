import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  Eye,
  Info,
  Lock,
  Play,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from '@/components/ui/card';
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
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuShortcut,
  MenuTrigger,
} from '@/components/ui/menu';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { DENSITY_SPECS, type DensityMode } from '@/design-system';

interface ComponentsSectionProps {
  readonly density: DensityMode;
  readonly portalContainer: HTMLElement | null;
}

export function ComponentsSection({
  density,
  portalContainer,
}: ComponentsSectionProps): ReactElement {
  const { t } = useTranslation('designSystem');
  const [buttonLoading, setButtonLoading] = useState(false);
  const [selectedFormat, setSelectedFormat] = useState<string>('json');
  const [lastMenuAction, setLastMenuAction] = useState<string | null>(null);
  const [selectedRowId, setSelectedRowId] = useState<string>('r2');

  const densitySpec = DENSITY_SPECS[density];
  const portalProps = portalContainer ? { container: portalContainer } : undefined;

  const formatLabels: Record<string, string> = {
    json: t('components.inputs.selectOptions.json'),
    yaml: t('components.inputs.selectOptions.yaml'),
    plain: t('components.inputs.selectOptions.plain'),
  };

  const sampleRows = [
    {
      id: 'r1',
      token: '--dt-brand-primary',
      category: t('components.table.rows.r1Category'),
      value: 'oklch(0.50 0.165 248)',
      status: t('components.table.rows.r1Status'),
      badgeVariant: 'success' as const,
    },
    {
      id: 'r2',
      token: '--dt-table-row-h',
      category: t('components.table.rows.r2Category'),
      value: densitySpec.tableRowHeight,
      status: t('components.table.rows.r2Status'),
      badgeVariant: 'info' as const,
    },
    {
      id: 'r3',
      token: '.dt-material-acrylic',
      category: t('components.table.rows.r3Category'),
      value: 'blur + 1px specular',
      status: t('components.table.rows.r3Status'),
      badgeVariant: 'warning' as const,
    },
    {
      id: 'r4',
      token: '--dt-focus-ring',
      category: t('components.table.rows.r4Category'),
      value: '2px / 3px HC',
      status: t('components.table.rows.r4Status'),
      badgeVariant: 'outline' as const,
    },
  ];

  return (
    <TooltipProvider delay={180}>
      <div className="space-y-(--dt-space-section)">
        {/* Buttons */}
        <Card>
          <CardHeader>
            <CardTitle className="text-(--dt-font-size-section)">
              {t('components.buttons.title')}
            </CardTitle>
            <CardDescription>{t('components.buttons.description')}</CardDescription>
          </CardHeader>
          <CardPanel className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button>
                <Play aria-hidden="true" />
                {t('components.buttons.primary')}
              </Button>
              <Button variant="secondary">{t('components.buttons.secondary')}</Button>
              <Button variant="outline">{t('components.buttons.outline')}</Button>
              <Button variant="ghost">{t('components.buttons.ghost')}</Button>
              <Button variant="destructive">{t('components.buttons.destructive')}</Button>
              <Button loading={buttonLoading} onClick={() => setButtonLoading((v) => !v)}>
                {buttonLoading
                  ? t('components.buttons.loading')
                  : t('components.buttons.toggleLoading')}
              </Button>
              <Button disabled>{t('components.buttons.disabled')}</Button>
            </div>
            <Separator />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="xs" variant="outline">
                XS
              </Button>
              <Button size="sm" variant="outline">
                SM
              </Button>
              <Button size="default" variant="outline">
                MD
              </Button>
              <Button size="lg" variant="outline">
                LG
              </Button>
            </div>
          </CardPanel>
        </Card>

        {/* Inputs & Select */}
        <Card>
          <CardHeader>
            <CardTitle className="text-(--dt-font-size-section)">
              {t('components.inputs.title')}
            </CardTitle>
            <CardDescription>{t('components.inputs.description')}</CardDescription>
          </CardHeader>
          <CardPanel className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="ds-input-default"
                className="block text-(--dt-font-size-caption) font-medium text-foreground"
              >
                {t('components.inputs.defaultLabel')}
              </label>
              <Input
                id="ds-input-default"
                placeholder={t('components.inputs.defaultPlaceholder')}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ds-input-invalid"
                className="block text-(--dt-font-size-caption) font-medium text-destructive-foreground"
              >
                {t('components.inputs.invalidLabel')}
              </label>
              <Input
                id="ds-input-invalid"
                aria-invalid="true"
                defaultValue="99999"
                placeholder={t('components.inputs.invalidPlaceholder')}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ds-input-disabled"
                className="block text-(--dt-font-size-caption) font-medium text-muted-foreground"
              >
                {t('components.inputs.disabledLabel')}
              </label>
              <Input
                id="ds-input-disabled"
                disabled
                defaultValue={t('components.inputs.disabledValue')}
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-(--dt-font-size-caption) font-medium text-foreground">
                {t('components.inputs.selectLabel')}
              </span>
              <Select
                value={selectedFormat}
                onValueChange={(value) => {
                  if (value) {
                    setSelectedFormat(value);
                  }
                }}
              >
                <SelectTrigger aria-label={t('components.inputs.selectLabel')}>
                  <SelectValue placeholder={t('components.inputs.selectPlaceholder')}>
                    {formatLabels[selectedFormat] ?? selectedFormat}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup portalProps={portalProps}>
                  <SelectItem value="json">{t('components.inputs.selectOptions.json')}</SelectItem>
                  <SelectItem value="yaml">{t('components.inputs.selectOptions.yaml')}</SelectItem>
                  <SelectItem value="plain">
                    {t('components.inputs.selectOptions.plain')}
                  </SelectItem>
                </SelectPopup>
              </Select>
            </div>
          </CardPanel>
        </Card>

        {/* Overlays: Dropdown Menu, Tooltip, Dialog */}
        <Card>
          <CardHeader>
            <CardTitle className="text-(--dt-font-size-section)">
              {t('components.overlays.title')}
            </CardTitle>
            <CardDescription>{t('components.overlays.description')}</CardDescription>
          </CardHeader>
          <CardPanel className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              {/* Dropdown Menu */}
              <Menu>
                <MenuTrigger render={<Button variant="outline" />}>
                  <SlidersHorizontal aria-hidden="true" />
                  {t('components.overlays.menuTrigger')}
                  <ChevronDown aria-hidden="true" />
                </MenuTrigger>
                <MenuPopup align="start" portalProps={portalProps}>
                  <MenuGroup>
                    <MenuGroupLabel>{t('components.overlays.menuGroupActions')}</MenuGroupLabel>
                    <MenuItem onClick={() => setLastMenuAction(t('components.overlays.menuCopy'))}>
                      <Copy aria-hidden="true" />
                      {t('components.overlays.menuCopy')}
                      <MenuShortcut>Ctrl+C</MenuShortcut>
                    </MenuItem>
                    <MenuItem
                      onClick={() => setLastMenuAction(t('components.overlays.menuInspect'))}
                    >
                      <Eye aria-hidden="true" />
                      {t('components.overlays.menuInspect')}
                      <MenuShortcut>Enter</MenuShortcut>
                    </MenuItem>
                    <MenuItem
                      onClick={() => setLastMenuAction(t('components.overlays.menuExport'))}
                    >
                      <Download aria-hidden="true" />
                      {t('components.overlays.menuExport')}
                    </MenuItem>
                  </MenuGroup>
                  <MenuSeparator />
                  <MenuItem
                    variant="destructive"
                    onClick={() => setLastMenuAction(t('components.overlays.menuDelete'))}
                  >
                    <Trash2 aria-hidden="true" />
                    {t('components.overlays.menuDelete')}
                    <MenuShortcut>Del</MenuShortcut>
                  </MenuItem>
                </MenuPopup>
              </Menu>

              {/* Tooltip */}
              <Tooltip>
                <TooltipTrigger render={<Button variant="secondary" />}>
                  <Info aria-hidden="true" />
                  {t('components.overlays.tooltipTrigger')}
                </TooltipTrigger>
                <TooltipPopup portalProps={portalProps}>
                  {t('components.overlays.tooltipContent')}
                </TooltipPopup>
              </Tooltip>

              {/* Dialog */}
              <Dialog>
                <DialogTrigger render={<Button />}>
                  {t('components.overlays.dialogTrigger')}
                </DialogTrigger>
                <DialogPopup portalProps={portalProps}>
                  <DialogHeader>
                    <DialogTitle>{t('components.overlays.dialogTitle')}</DialogTitle>
                    <DialogDescription>
                      {t('components.overlays.dialogDescription')}
                    </DialogDescription>
                  </DialogHeader>
                  <DialogPanel>
                    <p className="text-(--dt-font-size-body) text-foreground">
                      {t('components.overlays.dialogBody')}
                    </p>
                  </DialogPanel>
                  <DialogFooter>
                    <DialogClose render={<Button variant="outline" />}>
                      {t('components.overlays.dialogCancel')}
                    </DialogClose>
                    <DialogClose render={<Button />}>
                      {t('components.overlays.dialogConfirm')}
                    </DialogClose>
                  </DialogFooter>
                </DialogPopup>
              </Dialog>
            </div>

            {lastMenuAction && (
              <p className="text-(--dt-font-size-caption) text-muted-foreground" aria-live="polite">
                {t('components.overlays.menuSelectedFeedback', { item: lastMenuAction })}
              </p>
            )}
          </CardPanel>
        </Card>

        {/* Tabs & Badges */}
        <Card>
          <CardHeader>
            <CardTitle className="text-(--dt-font-size-section)">
              {t('components.tabsAndBadges.title')}
            </CardTitle>
            <CardDescription>{t('components.tabsAndBadges.description')}</CardDescription>
          </CardHeader>
          <CardPanel className="space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Tabs defaultValue="overview">
                <TabsList>
                  <TabsTab value="overview">{t('components.tabsAndBadges.tabOverview')}</TabsTab>
                  <TabsTab value="tokens">{t('components.tabsAndBadges.tabTokens')}</TabsTab>
                  <TabsTab value="states">{t('components.tabsAndBadges.tabStates')}</TabsTab>
                </TabsList>
                <TabsPanel value="overview" className="rounded-md border bg-muted/40 p-3 text-xs">
                  {t('components.tabsAndBadges.panelOverview')}
                </TabsPanel>
                <TabsPanel value="tokens" className="rounded-md border bg-muted/40 p-3 text-xs">
                  {t('components.tabsAndBadges.panelTokens')}
                </TabsPanel>
                <TabsPanel value="states" className="rounded-md border bg-muted/40 p-3 text-xs">
                  {t('components.tabsAndBadges.panelStates')}
                </TabsPanel>
              </Tabs>

              <Tabs defaultValue="overview">
                <TabsList variant="underline" className="w-full justify-start border-b">
                  <TabsTab value="overview">{t('components.tabsAndBadges.tabOverview')}</TabsTab>
                  <TabsTab value="tokens">{t('components.tabsAndBadges.tabTokens')}</TabsTab>
                  <TabsTab value="states">{t('components.tabsAndBadges.tabStates')}</TabsTab>
                </TabsList>
                <TabsPanel value="overview" className="pt-2 text-xs text-muted-foreground">
                  {t('components.tabsAndBadges.panelOverview')}
                </TabsPanel>
                <TabsPanel value="tokens" className="pt-2 text-xs text-muted-foreground">
                  {t('components.tabsAndBadges.panelTokens')}
                </TabsPanel>
                <TabsPanel value="states" className="pt-2 text-xs text-muted-foreground">
                  {t('components.tabsAndBadges.panelStates')}
                </TabsPanel>
              </Tabs>
            </div>

            <Separator />

            <div className="flex flex-wrap items-center gap-2">
              <Badge>{t('components.tabsAndBadges.badgeDefault')}</Badge>
              <Badge variant="success">
                <CheckCircle2 aria-hidden="true" />
                {t('components.tabsAndBadges.badgeSuccess')}
              </Badge>
              <Badge variant="info">
                <Info aria-hidden="true" />
                {t('components.tabsAndBadges.badgeInfo')}
              </Badge>
              <Badge variant="warning">
                <AlertTriangle aria-hidden="true" />
                {t('components.tabsAndBadges.badgeWarning')}
              </Badge>
              <Badge variant="error">
                <AlertCircle aria-hidden="true" />
                {t('components.tabsAndBadges.badgeError')}
              </Badge>
              <Badge variant="outline">
                <Lock aria-hidden="true" />
                {t('components.tabsAndBadges.badgeOutline')}
              </Badge>
            </div>
          </CardPanel>
        </Card>

        {/* Density-responsive Data Table */}
        <Card>
          <CardHeader>
            <CardTitle className="text-(--dt-font-size-section)">
              {t('components.table.title')}
            </CardTitle>
            <CardDescription>{t('components.table.description')}</CardDescription>
          </CardHeader>
          <CardPanel>
            <div className="overflow-hidden rounded-md border">
              <Table>
                <TableHeader className="bg-muted/60">
                  <TableRow>
                    <TableHead>{t('components.table.columns.token')}</TableHead>
                    <TableHead>{t('components.table.columns.category')}</TableHead>
                    <TableHead>{t('components.table.columns.value')}</TableHead>
                    <TableHead>{t('components.table.columns.status')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sampleRows.map((row) => (
                    <TableRow
                      key={row.id}
                      data-state={selectedRowId === row.id ? 'selected' : undefined}
                      className="cursor-pointer"
                      onClick={() => setSelectedRowId(row.id)}
                    >
                      <TableCell className="font-mono text-xs font-medium">{row.token}</TableCell>
                      <TableCell>{row.category}</TableCell>
                      <TableCell className="dt-tabular font-mono text-xs text-muted-foreground">
                        {row.value}
                      </TableCell>
                      <TableCell>
                        <Badge variant={row.badgeVariant}>{row.status}</Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableCaption className="pb-2">{t('components.table.caption')}</TableCaption>
              </Table>
            </div>
          </CardPanel>
        </Card>

        {/* Status Feedback Alerts */}
        <Card>
          <CardHeader>
            <CardTitle className="text-(--dt-font-size-section)">
              {t('components.states.title')}
            </CardTitle>
            <CardDescription>{t('components.states.description')}</CardDescription>
          </CardHeader>
          <CardPanel className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Alert variant="info">
              <Info aria-hidden="true" />
              <AlertTitle>{t('components.states.infoTitle')}</AlertTitle>
              <AlertDescription>{t('components.states.infoDesc')}</AlertDescription>
            </Alert>
            <Alert variant="success">
              <CheckCircle2 aria-hidden="true" />
              <AlertTitle>{t('components.states.successTitle')}</AlertTitle>
              <AlertDescription>{t('components.states.successDesc')}</AlertDescription>
            </Alert>
            <Alert variant="warning">
              <AlertTriangle aria-hidden="true" />
              <AlertTitle>{t('components.states.warningTitle')}</AlertTitle>
              <AlertDescription>{t('components.states.warningDesc')}</AlertDescription>
            </Alert>
            <Alert variant="error">
              <AlertCircle aria-hidden="true" />
              <AlertTitle>{t('components.states.errorTitle')}</AlertTitle>
              <AlertDescription>{t('components.states.errorDesc')}</AlertDescription>
            </Alert>
          </CardPanel>
        </Card>
      </div>
    </TooltipProvider>
  );
}
