import {
  Activity,
  AlertTriangle,
  Bell,
  Gauge,
  Move,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatedIcon, Icon, StatusIcon } from '@/components/icons';
import {
  AnimatedList,
  AnimatedListItem,
  AnimatedNumber,
  ExpandableSection,
  GestureSurface,
  PageTransition,
  type GestureDropStatus,
} from '@/components/motion';
import { MotionSettingsSection } from '@/components/settings';
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/button-extras';
import { Checkbox } from '@/components/ui/checkbox';
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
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
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '@/components/ui/menu';
import { Panel } from '@/components/ui/panel';
import { Popover, PopoverPopup, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import { toastManager } from '@/components/ui/toast';
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  MOTION_DURATION_MS,
  MOTION_SPRINGS,
  registerMotionAdapter,
  useAnimationEnabled,
  useMotionPreference,
  useReducedMotion,
  useWindowVisibility,
} from '@/design-system/motion';
import { formatCpuUsage, formatNetworkRate, formatNumber } from '@/i18n/formatters';
import { cn } from '@/shared/utils/cn';
import { useEffectsStore, useLocaleStore, useThemeStore } from '@/stores';

export interface MotionSystemSectionProps {
  readonly portalContainer?: HTMLElement | null;
}

const DEMO_STATUS_OPTIONS = [
  'idle',
  'connecting',
  'connected',
  'recording',
  'error',
  'timeout',
] as const;
type DemoStatusOption = (typeof DEMO_STATUS_OPTIONS)[number];

const SUB_VIEWS = ['overview', 'diagnostics', 'profile'] as const;
type SubViewKey = (typeof SUB_VIEWS)[number];

const BUDGET_TILES = Array.from({ length: 24 }, (_, idx) => idx);

export function MotionSystemSection({ portalContainer }: MotionSystemSectionProps): ReactElement {
  const { t } = useTranslation(['designSystem', 'settings', 'common']);
  const formattingLocale = useLocaleStore((s) => s.formattingLocale);
  const portalProps = portalContainer ? { container: portalContainer } : undefined;

  const motionMode = useEffectsStore((s) => s.motionMode);
  const pageTransitions = useEffectsStore((s) => s.pageTransitions);
  const dataAnimations = useEffectsStore((s) => s.dataAnimations);
  const animatedIcons = useEffectsStore((s) => s.animatedIcons);
  const pauseNonEssentialAnimations = useEffectsStore((s) => s.pauseNonEssentialAnimations);
  const glassIcons = useEffectsStore((s) => s.glassIcons);
  const lowPerformanceMode = useEffectsStore((s) => s.lowPerformanceMode);
  const updateEffects = useEffectsStore((s) => s.updateEffects);
  const resetEffects = useEffectsStore((s) => s.resetEffects);

  const reducedMotionPref = useThemeStore((s) => s.reducedMotionPreference);
  const setReducedMotionPreference = useThemeStore((s) => s.setReducedMotionPreference);

  const { effectiveMode } = useMotionPreference();
  const reducedMotion = useReducedMotion();
  const windowVisible = useWindowVisibility();
  const decorativeEnabled = useAnimationEnabled('decorative');

  const [shaderAdapterReady, setShaderAdapterReady] = useState(false);
  useEffect(() => {
    return registerMotionAdapter({
      id: 'preview-glsl-shader-hook',
      onMotionChange: (snapshot) => {
        setShaderAdapterReady(snapshot.shaderAnimationsEnabled);
      },
    });
  }, []);

  // Micro-interactions local state
  const [microSwitch, setMicroSwitch] = useState(true);
  const [microCheckbox, setMicroCheckbox] = useState(true);
  const [microTab, setMicroTab] = useState('a');
  const [demoStatus, setDemoStatus] = useState<DemoStatusOption>('connected');

  // PageTransition + persistent background counter (never reset on sub-view switch)
  const [subView, setSubView] = useState<SubViewKey>('overview');
  const [viewDirection, setViewDirection] = useState<'forward' | 'backward' | 'none'>('none');
  const [bgTicks, setBgTicks] = useState(1);
  useEffect(() => {
    const timer = window.setInterval(() => {
      setBgTicks((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Expandable & AnimatedList demo
  const [expanded, setExpanded] = useState(true);
  const [listItems, setListItems] = useState<string[]>(['item-1', 'item-2', 'item-3']);
  const nextListSeq = useRef(4);

  // Synthetic Numeric Demo State (explicitly non-telemetry)
  const [demoCpu, setDemoCpu] = useState(24.6);
  const [demoRateBytes, setDemoRateBytes] = useState(4_250_000);
  const [demoQueued, setDemoQueued] = useState(128);
  const [demoAlert, setDemoAlert] = useState(false);
  const burstTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const timerId of burstTimersRef.current) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  // Gesture Drag & Escape Cancel
  const dropZoneRef = useRef<HTMLDivElement | null>(null);
  const [gestureStatus, setGestureStatus] = useState<GestureDropStatus>('idle');
  const [gestureCommits, setGestureCommits] = useState(0);

  // 24-tile offscreen budget observer
  const budgetScrollRef = useRef<HTMLDivElement | null>(null);
  const [visibleTileIds, setVisibleTileIds] = useState<Set<number>>(
    () => new Set(BUDGET_TILES.slice(0, 8)),
  );

  useEffect(() => {
    const rootEl = budgetScrollRef.current;
    if (!rootEl || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        setVisibleTileIds((prev) => {
          const next = new Set(prev);
          for (const entry of entries) {
            const rawId = (entry.target as HTMLElement).dataset.budgetTile;
            const id = rawId ? Number(rawId) : NaN;
            if (!Number.isNaN(id)) {
              if (entry.isIntersecting) {
                next.add(id);
              } else {
                next.delete(id);
              }
            }
          }
          return next;
        });
      },
      { root: rootEl, threshold: 0.1 },
    );

    const nodes = rootEl.querySelectorAll('[data-budget-tile]');
    nodes.forEach((node) => observer.observe(node));

    return () => observer.disconnect();
  }, []);

  const effectsValue = {
    motionMode,
    pageTransitions,
    dataAnimations,
    animatedIcons,
    pauseNonEssentialAnimations,
    glassIcons,
    lowPerformanceMode,
  };

  const handleSelectSubView = (next: SubViewKey) => {
    const prevIdx = SUB_VIEWS.indexOf(subView);
    const nextIdx = SUB_VIEWS.indexOf(next);
    setViewDirection(nextIdx > prevIdx ? 'forward' : nextIdx < prevIdx ? 'backward' : 'none');
    setSubView(next);
  };

  const handleRandomSampleUpdate = () => {
    setDemoAlert(false);
    setDemoCpu((prev) => Number((((prev + 27.4) % 88) + 8.5).toFixed(1)));
    setDemoRateBytes((prev) => (prev > 12_000_000 ? 1_840_000 : prev + 3_750_000));
    setDemoQueued((prev) => prev + 47);
  };

  const handleBurstInterrupt = () => {
    setDemoAlert(false);
    for (const timerId of burstTimersRef.current) {
      window.clearTimeout(timerId);
    }
    burstTimersRef.current = [];
    const sequence = [41.2, 76.8, 19.4, 63.5];
    sequence.forEach((targetCpu, idx) => {
      const id = window.setTimeout(() => {
        setDemoCpu(targetCpu);
        setDemoRateBytes(Math.round(targetCpu * 185_000));
        setDemoQueued((prev) => prev + 12);
      }, idx * 90);
      burstTimersRef.current.push(id);
    });
  };

  const activeLoopCount = decorativeEnabled ? visibleTileIds.size : 0;

  return (
    <div className="space-y-(--dt-space-section)">
      {/* Overview + Live Status Strip */}
      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            <Icon icon={Activity} size="sm" tone="primary" />
            <span>{t('designSystem:motion.title')}</span>
          </span>
        }
      >
        <div className="space-y-4">
          <p className="text-(--dt-font-size-body) text-muted-foreground">
            {t('designSystem:motion.description')}
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-md border border-border/80 bg-(--dt-surface-subtle) px-3 py-2">
              <div className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('designSystem:motion.status.mode')}
              </div>
              <div className="mt-1 font-medium text-foreground">
                {t(`settings:motion.modes.${motionMode}.label`)}
              </div>
            </div>

            <div className="rounded-md border border-border/80 bg-(--dt-surface-subtle) px-3 py-2">
              <div className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('designSystem:motion.status.effective')}
              </div>
              <div className="mt-1 flex items-center gap-2">
                <Badge
                  data-testid="effective-motion-badge"
                  variant={effectiveMode === 'full' ? 'info' : 'secondary'}
                >
                  {t(`settings:motion.modes.${effectiveMode}.label`)}
                </Badge>
              </div>
            </div>

            <div className="rounded-md border border-border/80 bg-(--dt-surface-subtle) px-3 py-2">
              <div className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('designSystem:motion.status.visibility')}
              </div>
              <div className="mt-1">
                <Badge variant={windowVisible ? 'success' : 'warning'}>
                  {windowVisible
                    ? t('designSystem:motion.status.visible')
                    : t('designSystem:motion.status.hidden')}
                </Badge>
              </div>
            </div>

            <div className="rounded-md border border-border/80 bg-(--dt-surface-subtle) px-3 py-2">
              <div className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('designSystem:motion.status.reducedMotion')}
              </div>
              <div className="mt-1">
                <Badge variant={reducedMotion ? 'warning' : 'secondary'}>
                  {reducedMotion
                    ? t('designSystem:motion.status.active')
                    : t('designSystem:motion.status.inactive')}
                </Badge>
              </div>
            </div>

            <div className="rounded-md border border-border/80 bg-(--dt-surface-subtle) px-3 py-2">
              <div className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('designSystem:motion.status.shaderHook')}
              </div>
              <div className="mt-1">
                <Badge variant={shaderAdapterReady ? 'info' : 'secondary'}>
                  {shaderAdapterReady
                    ? t('designSystem:motion.status.shaderRunning')
                    : t('designSystem:motion.status.shaderPaused')}
                </Badge>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
            <span className="text-(--dt-font-size-caption) font-medium text-muted-foreground">
              {t('designSystem:motion.controls.a11ySimLabel')}:
            </span>
            <Button
              aria-pressed={reducedMotionPref === 'system'}
              onClick={() => setReducedMotionPreference('system')}
              size="xs"
              variant={reducedMotionPref === 'system' ? 'default' : 'outline'}
            >
              {t('designSystem:motion.controls.a11yFollow')}
            </Button>
            <Button
              aria-pressed={reducedMotionPref === 'reduce'}
              onClick={() => setReducedMotionPreference('reduce')}
              size="xs"
              variant={reducedMotionPref === 'reduce' ? 'default' : 'outline'}
            >
              {t('designSystem:motion.controls.a11yForceReduce')}
            </Button>
            <Button
              aria-pressed={reducedMotionPref === 'no-preference'}
              onClick={() => setReducedMotionPreference('no-preference')}
              size="xs"
              variant={reducedMotionPref === 'no-preference' ? 'default' : 'outline'}
            >
              {t('designSystem:motion.controls.a11yForceNormal')}
            </Button>
          </div>
        </div>
      </Panel>

      {/* Reusable Global Motion Settings */}
      <MotionSettingsSection
        onChange={(patch) => void updateEffects(patch)}
        onReset={() => void resetEffects()}
        value={effectsValue}
      />

      {/* Calibrated Motion Tokens Table */}
      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            <Icon icon={SlidersHorizontal} size="sm" tone="primary" />
            <span>{t('designSystem:motion.tokens.title')}</span>
          </span>
        }
      >
        <div className="space-y-3">
          <p className="text-(--dt-font-size-caption) text-muted-foreground">
            {t('designSystem:motion.tokens.description')}
          </p>
          <div className="overflow-x-auto rounded-md border border-border/80">
            <table className="w-full border-collapse text-left text-(--dt-font-size-secondary)">
              <thead className="bg-(--dt-surface-subtle) text-(--dt-font-size-caption) text-muted-foreground">
                <tr className="h-(--dt-table-header-h)">
                  <th className="px-(--dt-table-cell-px) font-medium">
                    {t('designSystem:motion.tokens.colToken')}
                  </th>
                  <th className="px-(--dt-table-cell-px) font-medium">
                    {t('designSystem:motion.tokens.colValue')}
                  </th>
                  <th className="px-(--dt-table-cell-px) font-medium">
                    {t('designSystem:motion.tokens.colUsage')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {(
                  [
                    ['instant', `${MOTION_DURATION_MS.instant}ms`, 'roleInstant'],
                    ['fast', `${MOTION_DURATION_MS.fast}ms`, 'roleFast'],
                    ['normal', `${MOTION_DURATION_MS.normal}ms`, 'roleNormal'],
                    ['medium', `${MOTION_DURATION_MS.medium}ms`, 'roleMedium'],
                    ['slow', `${MOTION_DURATION_MS.slow}ms`, 'roleSlow'],
                  ] as const
                ).map(([token, val, roleKey]) => (
                  <tr className="h-(--dt-table-row-h)" key={token}>
                    <td className="px-(--dt-table-cell-px) font-mono text-foreground">
                      --dt-duration-{token}
                    </td>
                    <td className="dt-tabular px-(--dt-table-cell-px) font-mono text-muted-foreground">
                      {val}
                    </td>
                    <td className="px-(--dt-table-cell-px) text-muted-foreground">
                      {t(`designSystem:motion.tokens.${roleKey}`)}
                    </td>
                  </tr>
                ))}
                <tr className="h-(--dt-table-row-h)">
                  <td className="px-(--dt-table-cell-px) font-mono text-foreground">
                    MOTION_SPRINGS.snappy
                  </td>
                  <td className="dt-tabular px-(--dt-table-cell-px) font-mono text-muted-foreground">
                    k={MOTION_SPRINGS.snappy.stiffness} / d={MOTION_SPRINGS.snappy.damping}
                  </td>
                  <td className="px-(--dt-table-cell-px) text-muted-foreground">
                    {t('designSystem:motion.gesture.title')}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </Panel>

      {/* Micro-Interactions & Overlays */}
      <div className="grid grid-cols-1 gap-(--dt-space-panel) lg:grid-cols-2">
        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <Icon icon={Sparkles} size="sm" tone="primary" />
              <span>{t('designSystem:motion.micro.title')}</span>
            </span>
          }
        >
          <div className="space-y-4">
            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('designSystem:motion.micro.description')}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="default">
                <AnimatedIcon icon={RefreshCw} size="sm" trigger="hover" />
                {t('designSystem:motion.micro.tactileBtn')}
              </Button>
              <Button size="sm" variant="outline">
                {t('designSystem:motion.micro.outlineBtn')}
              </Button>
              <CopyButton
                onCopied={() =>
                  toastManager.add({
                    title: t('designSystem:motion.micro.copiedToast'),
                    type: 'success',
                  })
                }
                size="sm"
                value="dt-motion-token-v1"
                variant="secondary"
              >
                {t('designSystem:motion.micro.copyAction')}
              </CopyButton>
            </div>

            <div className="flex flex-wrap items-center gap-5">
              <label className="inline-flex cursor-pointer items-center gap-2 text-(--dt-font-size-body)">
                <Switch checked={microSwitch} onCheckedChange={setMicroSwitch} />
                <span>{t('designSystem:motion.micro.switchLabel')}</span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 text-(--dt-font-size-body)">
                <Checkbox
                  checked={microCheckbox}
                  onCheckedChange={(v) => setMicroCheckbox(Boolean(v))}
                />
                <span>{t('designSystem:motion.micro.checkboxLabel')}</span>
              </label>
            </div>

            <Tabs onValueChange={(v) => setMicroTab(String(v))} value={microTab}>
              <TabsList>
                <TabsTab value="a">{t('designSystem:motion.micro.tabA')}</TabsTab>
                <TabsTab value="b">{t('designSystem:motion.micro.tabB')}</TabsTab>
                <TabsTab value="c">{t('designSystem:motion.micro.tabC')}</TabsTab>
              </TabsList>
              <TabsPanel
                className="pt-2 text-(--dt-font-size-caption) text-muted-foreground"
                value={microTab}
              >
                {t(
                  `designSystem:motion.micro.${
                    microTab === 'a' ? 'tabA' : microTab === 'b' ? 'tabB' : 'tabC'
                  }`,
                )}{' '}
                / {microTab.toUpperCase()}
              </TabsPanel>
            </Tabs>

            <div className="space-y-2 border-t border-border/60 pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-(--dt-font-size-caption) text-muted-foreground">
                  {t('designSystem:motion.micro.stateLabel')}
                </span>
                <StatusIcon showLabel size="sm" status={demoStatus} />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DEMO_STATUS_OPTIONS.map((statusOption) => (
                  <Button
                    key={statusOption}
                    onClick={() => setDemoStatus(statusOption)}
                    size="xs"
                    variant={demoStatus === statusOption ? 'default' : 'outline'}
                  >
                    {t(`designSystem:motion.micro.states.${statusOption}`)}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </Panel>

        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <Icon icon={Bell} size="sm" tone="primary" />
              <span>{t('designSystem:motion.overlays.title')}</span>
            </span>
          }
        >
          <div className="space-y-4">
            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('designSystem:motion.overlays.description')}
            </p>

            <div className="flex flex-wrap gap-2">
              <Dialog>
                <DialogTrigger render={<Button size="sm" variant="outline" />}>
                  {t('designSystem:motion.overlays.openDialog')}
                </DialogTrigger>
                <DialogPopup portalProps={portalProps}>
                  <DialogHeader>
                    <DialogTitle>{t('designSystem:motion.overlays.dialogTitle')}</DialogTitle>
                    <DialogDescription>
                      {t('designSystem:motion.overlays.dialogDesc')}
                    </DialogDescription>
                  </DialogHeader>
                  <DialogPanel className="text-(--dt-font-size-caption) text-muted-foreground">
                    [data-motion-mode=&quot;{effectiveMode}&quot;]
                  </DialogPanel>
                  <DialogFooter>
                    <DialogClose render={<Button size="sm" variant="default" />}>
                      {t('designSystem:motion.overlays.close')}
                    </DialogClose>
                  </DialogFooter>
                </DialogPopup>
              </Dialog>

              <AlertDialog>
                <AlertDialogTrigger render={<Button size="sm" variant="outline" />}>
                  {t('designSystem:motion.overlays.openAlert')}
                </AlertDialogTrigger>
                <AlertDialogPopup portalProps={portalProps}>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      {t('designSystem:motion.overlays.alertTitle')}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      {t('designSystem:motion.overlays.alertDesc')}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogClose render={<Button size="sm" variant="outline" />}>
                      {t('designSystem:motion.overlays.cancel')}
                    </AlertDialogClose>
                    <AlertDialogClose render={<Button size="sm" variant="default" />}>
                      {t('designSystem:motion.overlays.confirm')}
                    </AlertDialogClose>
                  </AlertDialogFooter>
                </AlertDialogPopup>
              </AlertDialog>

              <Popover>
                <PopoverTrigger render={<Button size="sm" variant="outline" />}>
                  {t('designSystem:motion.overlays.popoverTrigger')}
                </PopoverTrigger>
                <PopoverPopup
                  className="max-w-64 p-3 text-(--dt-font-size-caption)"
                  portalProps={portalProps}
                >
                  {t('designSystem:motion.overlays.popoverBody')}
                </PopoverPopup>
              </Popover>

              <TooltipProvider delay={150}>
                <Tooltip>
                  <TooltipTrigger render={<Button size="sm" variant="outline" />}>
                    {t('designSystem:motion.overlays.tooltipTrigger')}
                  </TooltipTrigger>
                  <TooltipPopup portalProps={portalProps}>
                    {t('designSystem:motion.overlays.tooltipBody')}
                  </TooltipPopup>
                </Tooltip>
              </TooltipProvider>

              <Menu>
                <MenuTrigger render={<Button size="sm" variant="outline" />}>
                  {t('designSystem:motion.overlays.menuTrigger')}
                </MenuTrigger>
                <MenuPopup portalProps={portalProps}>
                  <MenuItem>{t('designSystem:motion.overlays.menuItemInspect')}</MenuItem>
                  <MenuItem>{t('designSystem:motion.overlays.menuItemReset')}</MenuItem>
                </MenuPopup>
              </Menu>

              <Button
                onClick={() =>
                  toastManager.add({
                    title: t('designSystem:motion.overlays.toastTitle'),
                    description: t('designSystem:motion.overlays.toastDesc'),
                    type: 'info',
                  })
                }
                size="sm"
                variant="secondary"
              >
                {t('designSystem:motion.overlays.triggerToast')}
              </Button>
            </div>

            <ContextMenu>
              <ContextMenuTrigger className="flex items-center justify-center rounded-md border border-dashed border-border/90 bg-(--dt-surface-subtle) px-4 py-4 text-(--dt-font-size-caption) text-muted-foreground select-none">
                {t('designSystem:motion.overlays.contextTarget')}
              </ContextMenuTrigger>
              <ContextMenuPopup portalProps={portalProps}>
                <ContextMenuItem>{t('designSystem:motion.overlays.contextAction')}</ContextMenuItem>
              </ContextMenuPopup>
            </ContextMenu>
          </div>
        </Panel>
      </div>

      {/* Page Transition & Layout Expand / List */}
      <Panel
        actions={
          <Badge className="dt-tabular font-mono" variant="info">
            {t('designSystem:motion.pages.bgTaskBadge')}: {bgTicks}
          </Badge>
        }
        title={t('designSystem:motion.pages.title')}
      >
        <div className="space-y-4">
          <p className="text-(--dt-font-size-caption) text-muted-foreground">
            {t('designSystem:motion.pages.description')}
          </p>

          <div className="flex flex-wrap gap-2">
            {SUB_VIEWS.map((viewKey) => {
              const labelKey =
                viewKey === 'overview'
                  ? 'viewOverview'
                  : viewKey === 'diagnostics'
                    ? 'viewDiagnostics'
                    : 'viewProfile';
              return (
                <Button
                  key={viewKey}
                  onClick={() => handleSelectSubView(viewKey)}
                  size="sm"
                  variant={subView === viewKey ? 'default' : 'outline'}
                >
                  {t(`designSystem:motion.pages.${labelKey}`)}
                </Button>
              );
            })}
          </div>

          <div className="overflow-hidden rounded-md border border-border/80 bg-(--dt-surface-subtle) p-4">
            <PageTransition direction={viewDirection} routeKey={subView}>
              <div className="space-y-1">
                <div className="font-medium text-foreground">
                  {t(
                    `designSystem:motion.pages.${
                      subView === 'overview'
                        ? 'viewOverview'
                        : subView === 'diagnostics'
                          ? 'viewDiagnostics'
                          : 'viewProfile'
                    }`,
                  )}
                </div>
                <p className="text-(--dt-font-size-caption) text-muted-foreground">
                  {t(
                    `designSystem:motion.pages.${
                      subView === 'overview'
                        ? 'viewDescOverview'
                        : subView === 'diagnostics'
                          ? 'viewDescDiagnostics'
                          : 'viewDescProfile'
                    }`,
                  )}
                </p>
              </div>
            </PageTransition>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-2 rounded-md border border-border/80 p-3">
              <Button onClick={() => setExpanded((prev) => !prev)} size="xs" variant="outline">
                {t('designSystem:motion.pages.toggleExpand')}
              </Button>
              <ExpandableSection open={expanded}>
                <p className="pt-2 text-(--dt-font-size-caption) text-muted-foreground">
                  {t('designSystem:motion.pages.expandBody')}
                </p>
              </ExpandableSection>
            </div>

            <div className="space-y-2 rounded-md border border-border/80 p-3">
              <div className="flex items-center justify-between">
                <Button
                  onClick={() => {
                    const id = `item-${nextListSeq.current++}`;
                    setListItems((prev) => [...prev, id]);
                  }}
                  size="xs"
                  variant="outline"
                >
                  <Icon icon={Plus} size="xs" />
                  {t('designSystem:motion.pages.addListItem')}
                </Button>
              </div>
              <AnimatedList className="space-y-1.5">
                {listItems.map((id) => (
                  <AnimatedListItem
                    className="flex items-center justify-between rounded border border-border/60 bg-(--dt-surface-subtle) px-2.5 py-1.5 text-(--dt-font-size-caption)"
                    itemKey={id}
                    key={id}
                  >
                    <span>
                      {t('designSystem:motion.pages.listItemPrefix')} #{id.replace('item-', '')}
                    </span>
                    <Button
                      aria-label={t('designSystem:motion.pages.removeListItem')}
                      onClick={() => setListItems((prev) => prev.filter((item) => item !== id))}
                      size="icon-xs"
                      variant="ghost"
                    >
                      <Icon icon={Trash2} size="xs" />
                    </Button>
                  </AnimatedListItem>
                ))}
              </AnimatedList>
            </div>
          </div>
        </div>
      </Panel>

      {/* Interruptible Numeric Transitions & Gesture Surface */}
      <div className="grid grid-cols-1 gap-(--dt-space-panel) lg:grid-cols-2">
        <Panel
          actions={<Badge variant="warning">{t('designSystem:motion.numbers.demoNotice')}</Badge>}
          title={
            <span className="inline-flex items-center gap-2">
              <Icon icon={Gauge} size="sm" tone="primary" />
              <span>{t('designSystem:motion.numbers.title')}</span>
            </span>
          }
        >
          <div className="space-y-4">
            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('designSystem:motion.numbers.description')}
            </p>

            <div className="flex flex-wrap gap-2">
              <Button onClick={handleRandomSampleUpdate} size="xs" variant="default">
                {t('designSystem:motion.numbers.updateBtn')}
              </Button>
              <Button onClick={handleBurstInterrupt} size="xs" variant="outline">
                {t('designSystem:motion.numbers.burstBtn')}
              </Button>
              <Button
                onClick={() => {
                  setDemoAlert((prev) => {
                    const next = !prev;
                    if (next) {
                      setDemoCpu(98.7);
                    }
                    return next;
                  });
                }}
                size="xs"
                variant={demoAlert ? 'destructive' : 'secondary'}
              >
                {demoAlert
                  ? t('designSystem:motion.numbers.clearAlertBtn')
                  : t('designSystem:motion.numbers.alertBtn')}
              </Button>
            </div>

            {demoAlert ? (
              <div
                className="flex items-center gap-2 rounded-md border border-(--dt-status-danger)/40 bg-(--dt-status-danger-soft) px-3 py-2 text-(--dt-font-size-caption) text-(--dt-status-danger)"
                role="alert"
              >
                <Icon icon={AlertTriangle} size="sm" tone="error" />
                <span>{t('designSystem:motion.numbers.alertActive')}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="rounded-md border border-border/80 bg-(--dt-surface-subtle) p-3">
                <div className="text-(--dt-font-size-caption) text-muted-foreground">
                  {t('designSystem:motion.numbers.cpuLabel')}
                </div>
                <div className="mt-1 font-mono text-lg font-semibold text-foreground">
                  <AnimatedNumber
                    alert={demoAlert}
                    formatValue={(val) => formatCpuUsage(val, formattingLocale)}
                    value={demoCpu}
                  />
                </div>
              </div>

              <div className="rounded-md border border-border/80 bg-(--dt-surface-subtle) p-3">
                <div className="text-(--dt-font-size-caption) text-muted-foreground">
                  {t('designSystem:motion.numbers.rateLabel')}
                </div>
                <div className="mt-1 font-mono text-lg font-semibold text-foreground">
                  <AnimatedNumber
                    formatValue={(val) =>
                      formatNetworkRate(Math.max(0, val), formattingLocale, { unit: 'byte' })
                    }
                    value={demoRateBytes}
                  />
                </div>
              </div>

              <div className="rounded-md border border-border/80 bg-(--dt-surface-subtle) p-3">
                <div className="text-(--dt-font-size-caption) text-muted-foreground">
                  {t('designSystem:motion.numbers.countLabel')}
                </div>
                <div className="mt-1 font-mono text-lg font-semibold text-foreground">
                  <AnimatedNumber
                    formatValue={(val) => formatNumber(Math.round(val), formattingLocale)}
                    value={demoQueued}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2 border-t border-border/60 pt-3">
              <div className="text-(--dt-font-size-caption) font-medium text-muted-foreground">
                {t('designSystem:motion.numbers.discreteHeading')}
              </div>
              <div className="flex flex-wrap gap-4 font-mono text-(--dt-font-size-secondary)">
                <div>
                  <span className="text-muted-foreground">
                    {t('designSystem:motion.numbers.pidLabel')}:{' '}
                  </span>
                  <AnimatedNumber discrete value={18432} />
                </div>
                <div>
                  <span className="text-muted-foreground">
                    {t('designSystem:motion.numbers.portLabel')}:{' '}
                  </span>
                  <AnimatedNumber discrete value={8080} />
                </div>
                <div>
                  <span className="text-muted-foreground">
                    {t('designSystem:motion.numbers.statusLabel')}:{' '}
                  </span>
                  <AnimatedNumber discrete value={200} />
                </div>
              </div>
            </div>
          </div>
        </Panel>

        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <Icon icon={Move} size="sm" tone="primary" />
              <span>{t('designSystem:motion.gesture.title')}</span>
            </span>
          }
        >
          <div className="space-y-4">
            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('designSystem:motion.gesture.description')}
            </p>

            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <GestureSurface
                ariaLabel={t('designSystem:motion.gesture.dragAria')}
                dragLabel={t('designSystem:motion.gesture.dragCard')}
                dropTargetRef={dropZoneRef}
                onDropCommit={() => setGestureCommits((prev) => prev + 1)}
                onStatusChange={setGestureStatus}
              />

              <div
                className={cn(
                  'flex min-h-20 min-w-44 items-center justify-center rounded-md border-2 border-dashed px-4 py-3 text-center text-(--dt-font-size-caption) transition-colors',
                  gestureStatus === 'over-valid'
                    ? 'border-(--dt-status-success) bg-(--dt-status-success-soft) text-(--dt-status-success)'
                    : 'border-border/80 bg-(--dt-surface-subtle) text-muted-foreground',
                )}
                data-drop-zone="true"
                ref={dropZoneRef}
              >
                {t('designSystem:motion.gesture.dropZone')}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-(--dt-font-size-caption)">
              <span className="text-muted-foreground">
                {t('designSystem:motion.gesture.statusLabel')}:{' '}
                <strong className="text-foreground">
                  {t(`designSystem:motion.gesture.statuses.${gestureStatus}`)}
                </strong>
              </span>
              <Badge className="dt-tabular" variant="secondary">
                {t('designSystem:motion.gesture.commits', { count: gestureCommits })}
              </Badge>
            </div>
          </div>
        </Panel>
      </div>

      {/* Performance Budget & Offscreen Observer */}
      <Panel title={t('designSystem:motion.performance.title')}>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('designSystem:motion.performance.description')}
            </p>
            <div className="flex flex-wrap gap-2">
              <Badge className="dt-tabular" variant="secondary">
                {t('designSystem:motion.performance.visibleTiles', {
                  count: visibleTileIds.size,
                })}
              </Badge>
              <Badge className="dt-tabular" variant={activeLoopCount > 0 ? 'info' : 'warning'}>
                {t('designSystem:motion.performance.activeLoops', { count: activeLoopCount })}
              </Badge>
            </div>
          </div>

          {activeLoopCount === 0 ? (
            <div className="text-(--dt-font-size-caption) text-(--dt-status-warning)">
              {t('designSystem:motion.performance.pausedReason')}
            </div>
          ) : null}

          <div
            className="grid max-h-32 grid-cols-4 gap-2 overflow-y-auto rounded-md border border-border/80 p-2 sm:grid-cols-6"
            ref={budgetScrollRef}
          >
            {BUDGET_TILES.map((id) => {
              const isTileVisible = visibleTileIds.has(id);
              const shouldAnimateTile = decorativeEnabled && isTileVisible;
              return (
                <div
                  className="flex items-center justify-between rounded border border-border/60 bg-(--dt-surface-subtle) px-2 py-1.5 font-mono text-(--dt-font-size-caption)"
                  data-budget-tile={id}
                  key={id}
                >
                  <span>#{id + 1}</span>
                  <motion.span
                    animate={shouldAnimateTile ? { opacity: [0.45, 1, 0.45] } : { opacity: 0.7 }}
                    className="inline-block size-2 rounded-full bg-primary"
                    transition={
                      shouldAnimateTile
                        ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' }
                        : { duration: 0 }
                    }
                  />
                </div>
              );
            })}
          </div>
        </div>
      </Panel>
    </div>
  );
}
