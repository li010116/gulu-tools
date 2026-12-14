import { Activity, Folder, Network, RefreshCw, Settings, Terminal, Waypoints } from 'lucide-react';
import { useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusPill } from '@/components/devl/status-pill';
import { LoadingState } from '@/components/feedback';
import {
  AnimatedIcon,
  BRAND_ICON_NAMES,
  BrandIcon,
  GlassIcon,
  ICON_STATUS_LIST,
  Icon,
  JiggiconAdapter,
  StatusIcon,
  SystemFileIcon,
  type AnimatedIconHandle,
  type FreeJiggiconName,
  type GlassIconName,
  type IconCategory,
  type NativeIconDescriptor,
} from '@/components/icons';
import { ICON_CATALOG } from '@/components/icons/static/iconCatalog';
import { IconSettingsSection } from '@/components/settings';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CopyButton, IconButton } from '@/components/ui/button-extras';
import { SearchInput } from '@/components/ui/input-extras';
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '@/components/ui/menu';
import { Panel } from '@/components/ui/panel';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ICON_SIZES, ICON_STROKE } from '@/design-system/tokens';
import { useEffectsStore, useThemeStore } from '@/stores';

interface IconSystemSectionProps {
  readonly portalContainer: HTMLElement | null;
}

const CATEGORIES: ReadonlyArray<'all' | IconCategory> = [
  'all',
  'navigation',
  'actions',
  'desktop',
  'system-network',
  'devtools',
  'capture',
];

const GLASS_MODULES: readonly GlassIconName[] = [
  'home',
  'process',
  'monitor',
  'frp',
  'api',
  'clipboard',
  'launcher',
  'capture',
  'settings',
  'component-lab',
  'shield',
  'folder',
];

const FREE_JIGGICONS: readonly FreeJiggiconName[] = [
  'folder',
  'bell',
  'globe',
  'camera',
  'bug',
  'key',
  'lock',
  'clock',
];

const NATIVE_SAMPLES: ReadonlyArray<{
  readonly label: string;
  readonly descriptor: NativeIconDescriptor;
}> = [
  { label: 'desktop-tools.exe', descriptor: { kind: 'exe', extension: 'exe' } },
  { label: 'profiles/', descriptor: { kind: 'folder' } },
  { label: 'FrpShortcut.lnk', descriptor: { kind: 'shortcut', extension: 'lnk' } },
  { label: 'Task Manager', descriptor: { kind: 'system-app' } },
  { label: 'config.toml', descriptor: { kind: 'file', extension: 'toml' } },
  { label: 'tokens.json', descriptor: { kind: 'file', extension: 'json' } },
  { label: 'main.rs', descriptor: { kind: 'file', extension: 'rs' } },
  { label: 'daemon.log', descriptor: { kind: 'file', extension: 'log' } },
];

export function IconSystemSection({ portalContainer }: IconSystemSectionProps): ReactElement {
  const { t } = useTranslation(['designSystem', 'common']);

  // Connected global effects store + theme accessibility state
  const animatedIcons = useEffectsStore((s) => s.animatedIcons);
  const pauseNonEssentialAnimations = useEffectsStore((s) => s.pauseNonEssentialAnimations);
  const glassIcons = useEffectsStore((s) => s.glassIcons);
  const lowPerformanceMode = useEffectsStore((s) => s.lowPerformanceMode);
  const updateEffects = useEffectsStore((s) => s.updateEffects);
  const resetEffects = useEffectsStore((s) => s.resetEffects);
  const resolvedReducedMotion = useThemeStore((s) => s.resolvedReducedMotion);

  // Browser & filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | IconCategory>('all');

  // Animated trigger states
  const [activeTriggerOn, setActiveTriggerOn] = useState(false);
  const [stateStep, setStateStep] = useState(1);
  const [manualCount, setManualCount] = useState(0);
  const manualIconRef = useRef<AnimatedIconHandle>(null);

  // Visual toggles
  const [simplifiedGlassPreview, setSimplifiedGlassPreview] = useState(false);
  const [preserveBrandColor, setPreserveBrandColor] = useState(true);
  const [simNavActive, setSimNavActive] = useState<'home' | 'process' | 'monitor' | 'frp'>(
    'process',
  );

  const filteredIcons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ICON_CATALOG.filter((entry) => {
      if (activeCategory !== 'all' && entry.category !== activeCategory) {
        return false;
      }
      if (!q) {
        return true;
      }
      const localized = String(t(entry.labelKey as never)).toLowerCase();
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.lucideName.toLowerCase().includes(q) ||
        localized.includes(q) ||
        entry.keywords.some((kw) => kw.toLowerCase().includes(q))
      );
    });
  }, [activeCategory, searchQuery, t]);

  return (
    <TooltipProvider>
      <div className="space-y-(--dt-space-group-gap)">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-(--dt-space-form-gap) border-b pb-(--dt-space-form-gap)">
          <div className="max-w-3xl space-y-1">
            <h2 className="font-heading text-(--dt-font-size-title) font-semibold text-foreground">
              {t('iconSystem.header.title')}
            </h2>
            <p className="text-(--dt-font-size-secondary) text-muted-foreground">
              {t('iconSystem.header.description')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">{t('iconSystem.header.badgeLucide')}</Badge>
            <Badge variant="success">{t('iconSystem.header.badgeJiggicons')}</Badge>
          </div>
        </div>

        {/* Settings + 6 Triggers side by side */}
        <div className="grid grid-cols-1 gap-(--dt-space-card-gap) lg:grid-cols-2">
          <Panel title={t('iconSystem.sections.animated')}>
            <div className="grid grid-cols-1 gap-(--dt-space-inline) sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3 rounded-md border border-border/80 bg-muted/20 px-(--dt-space-panel) py-2.5">
                <div className="min-w-0">
                  <div className="font-medium text-(--dt-font-size-body)">
                    {t('iconSystem.animated.hoverLabel')}
                  </div>
                  <div className="text-(--dt-font-size-caption) text-muted-foreground">
                    {t('iconSystem.animated.hoverDesc')}
                  </div>
                </div>
                <AnimatedIcon preset="bell" size="lg" tone="primary" trigger="hover" />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-md border border-border/80 bg-muted/20 px-(--dt-space-panel) py-2.5">
                <div className="min-w-0">
                  <div className="font-medium text-(--dt-font-size-body)">
                    {t('iconSystem.animated.pressLabel')}
                  </div>
                  <div className="text-(--dt-font-size-caption) text-muted-foreground">
                    {t('iconSystem.animated.pressDesc')}
                  </div>
                </div>
                <Button size="sm" variant="outline">
                  <AnimatedIcon preset="copy" size="sm" tone="primary" trigger="press" />
                  <span>{t('common:actions.copy')}</span>
                </Button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-md border border-border/80 bg-muted/20 px-(--dt-space-panel) py-2.5">
                <div className="min-w-0">
                  <div className="font-medium text-(--dt-font-size-body)">
                    {t('iconSystem.animated.activeLabel')}
                  </div>
                  <Button
                    className="mt-1"
                    onClick={() => setActiveTriggerOn((prev) => !prev)}
                    size="xs"
                    variant={activeTriggerOn ? 'default' : 'outline'}
                  >
                    {t('iconSystem.animated.activeToggle')}
                  </Button>
                </div>
                <AnimatedIcon
                  active={activeTriggerOn}
                  preset="settings"
                  size="lg"
                  tone={activeTriggerOn ? 'primary' : 'muted'}
                  trigger="active"
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-md border border-border/80 bg-muted/20 px-(--dt-space-panel) py-2.5">
                <div className="min-w-0">
                  <div className="font-medium text-(--dt-font-size-body)">
                    {t('iconSystem.animated.stateLabel')}
                  </div>
                  <Button
                    className="mt-1"
                    onClick={() => setStateStep((s) => s + 1)}
                    size="xs"
                    variant="outline"
                  >
                    {t('iconSystem.animated.stateToggle', { step: stateStep })}
                  </Button>
                </div>
                <AnimatedIcon
                  essential
                  preset="check"
                  size="lg"
                  tone="success"
                  trigger="state-change"
                  triggerKey={stateStep}
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-md border border-border/80 bg-muted/20 px-(--dt-space-panel) py-2.5">
                <div className="min-w-0">
                  <div className="font-medium text-(--dt-font-size-body)">
                    {t('iconSystem.animated.loopLabel')}
                  </div>
                  <div className="text-(--dt-font-size-caption) text-muted-foreground">
                    {t('iconSystem.animated.loopDesc')}
                  </div>
                </div>
                <AnimatedIcon essential preset="sync" size="lg" tone="info" trigger="loop" />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-md border border-border/80 bg-muted/20 px-(--dt-space-panel) py-2.5">
                <div className="min-w-0">
                  <div className="font-medium text-(--dt-font-size-body)">
                    {t('iconSystem.animated.manualLabel')}
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <Button
                      onClick={() => {
                        setManualCount((c) => c + 1);
                        manualIconRef.current?.play();
                      }}
                      size="xs"
                      variant="outline"
                    >
                      {t('iconSystem.animated.manualPlay')}
                    </Button>
                    <span className="text-(--dt-font-size-caption) text-muted-foreground dt-tabular">
                      {t('iconSystem.animated.manualCount', { count: manualCount })}
                    </span>
                  </div>
                </div>
                <AnimatedIcon
                  essential
                  preset="sparkles"
                  ref={manualIconRef}
                  size="lg"
                  tone="accent"
                  trigger="manual"
                />
              </div>
            </div>
          </Panel>

          <IconSettingsSection
            onChange={(patch) => void updateEffects(patch)}
            onReset={() => void resetEffects()}
            resolvedReducedMotion={resolvedReducedMotion}
            value={{
              animatedIcons,
              pauseNonEssentialAnimations,
              glassIcons,
              lowPerformanceMode,
            }}
          />
        </div>

        {/* Visual Specs: Sizes, Strokes, Tones */}
        <Panel title={t('iconSystem.sections.visual')}>
          <div className="grid grid-cols-1 gap-(--dt-space-form-gap) lg:grid-cols-3">
            <div className="space-y-2">
              <div className="font-medium text-(--dt-font-size-caption) text-muted-foreground">
                {t('iconSystem.visual.sizesTitle')}
              </div>
              <div className="flex flex-wrap items-end gap-3 rounded-md border border-border/80 p-(--dt-space-panel)">
                {(Object.keys(ICON_SIZES) as Array<keyof typeof ICON_SIZES>).map((token) => (
                  <div className="flex flex-col items-center gap-1" key={token}>
                    <Icon icon={Network} size={token} tone="primary" />
                    <span className="font-mono text-[11px] text-muted-foreground dt-tabular">
                      {token} ({ICON_SIZES[token]})
                    </span>
                  </div>
                ))}
                <div className="flex flex-col items-center gap-1">
                  <Icon icon={Network} size="density" tone="accent" />
                  <span className="font-mono text-[11px] text-muted-foreground">density</span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-medium text-(--dt-font-size-caption) text-muted-foreground">
                {t('iconSystem.visual.strokesTitle')}
              </div>
              <div className="flex flex-wrap items-center gap-5 rounded-md border border-border/80 p-(--dt-space-panel)">
                {(Object.keys(ICON_STROKE) as Array<keyof typeof ICON_STROKE>).map((strokeKey) => (
                  <div className="flex flex-col items-center gap-1" key={strokeKey}>
                    <Icon icon={Settings} size="xl" stroke={strokeKey} />
                    <span className="font-mono text-[11px] text-muted-foreground dt-tabular">
                      {strokeKey} ({ICON_STROKE[strokeKey]})
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-medium text-(--dt-font-size-caption) text-muted-foreground">
                {t('iconSystem.visual.tonesTitle')}
              </div>
              <div className="flex flex-wrap items-center gap-3 rounded-md border border-border/80 p-(--dt-space-panel)">
                {(
                  [
                    'default',
                    'muted',
                    'primary',
                    'accent',
                    'success',
                    'warning',
                    'error',
                    'info',
                  ] as const
                ).map((tone) => (
                  <div className="flex flex-col items-center gap-1" key={tone}>
                    <Icon icon={Activity} size="lg" tone={tone} />
                    <span className="font-mono text-[11px] text-muted-foreground">{tone}</span>
                  </div>
                ))}
                <div className="flex flex-col items-center gap-1">
                  <Icon disabled icon={Activity} size="lg" tone="primary" />
                  <span className="font-mono text-[11px] text-muted-foreground">disabled</span>
                </div>
              </div>
            </div>
          </div>
          <p className="mt-(--dt-space-inline) text-(--dt-font-size-caption) text-muted-foreground">
            {t('iconSystem.visual.highContrastNote')}
          </p>
        </Panel>

        {/* Glass Icons & Jiggicons Free Adapter */}
        <Panel
          actions={
            <label className="inline-flex cursor-pointer items-center gap-2 text-(--dt-font-size-caption)">
              <Switch
                checked={simplifiedGlassPreview}
                onCheckedChange={(v) => setSimplifiedGlassPreview(Boolean(v))}
              />
              <span>{t('iconSystem.glass.simplifiedToggle')}</span>
            </label>
          }
          title={t('iconSystem.sections.glass')}
        >
          <div className="grid grid-cols-1 gap-(--dt-space-form-gap) lg:grid-cols-2">
            <div className="space-y-2">
              <div className="font-medium text-(--dt-font-size-caption) text-muted-foreground">
                {t('iconSystem.glass.customTitle')}
              </div>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {GLASS_MODULES.map((name) => (
                  <div
                    className="flex flex-col items-center justify-center gap-1.5 rounded-md border border-border/80 bg-muted/20 p-2.5"
                    key={name}
                  >
                    <GlassIcon
                      name={name}
                      simplified={simplifiedGlassPreview}
                      size={simplifiedGlassPreview ? 'md' : '2xl'}
                    />
                    <span className="truncate font-mono text-[11px] text-muted-foreground">
                      {name}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-medium text-(--dt-font-size-caption) text-muted-foreground">
                {t('iconSystem.glass.jiggiconsTitle')}
              </div>
              <div className="grid grid-cols-4 gap-2">
                {FREE_JIGGICONS.map((name) => (
                  <div
                    className="flex flex-col items-center justify-center gap-1.5 rounded-md border border-border/80 bg-muted/20 p-2.5"
                    key={name}
                  >
                    <JiggiconAdapter
                      name={name}
                      size={simplifiedGlassPreview ? 'md' : 'xl'}
                      variant={simplifiedGlassPreview ? 'outline' : 'glass'}
                    />
                    <span className="truncate font-mono text-[11px] text-muted-foreground">
                      {name}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-(--dt-font-size-caption) text-muted-foreground">
                {t('iconSystem.glass.note')}
              </p>
            </div>
          </div>
        </Panel>

        {/* 17 Status Icons */}
        <Panel title={t('iconSystem.sections.status')}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {ICON_STATUS_LIST.map((status) => (
              <div
                className="flex items-center justify-between gap-2 rounded-md border border-border/80 bg-card px-2.5 py-2"
                key={status}
              >
                <StatusIcon showLabel size="md" status={status} />
              </div>
            ))}
          </div>
        </Panel>

        {/* Brand Icons & Native Windows Fallbacks */}
        <div className="grid grid-cols-1 gap-(--dt-space-card-gap) lg:grid-cols-2">
          <Panel
            actions={
              <label className="inline-flex cursor-pointer items-center gap-2 text-(--dt-font-size-caption)">
                <Switch
                  checked={preserveBrandColor}
                  onCheckedChange={(v) => setPreserveBrandColor(Boolean(v))}
                />
                <span>{t('iconSystem.brand.preserveColor')}</span>
              </label>
            }
            title={t('iconSystem.sections.brand')}
          >
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
              {BRAND_ICON_NAMES.map((brand) => (
                <div
                  className="flex flex-col items-center justify-center gap-1.5 rounded-md border border-border/80 bg-muted/20 p-2"
                  key={brand}
                >
                  <BrandIcon brand={brand} preserveColor={preserveBrandColor} size="xl" />
                  <span className="truncate font-mono text-[11px] text-muted-foreground">
                    {brand}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-(--dt-space-inline) text-(--dt-font-size-caption) text-muted-foreground">
              {t('iconSystem.brand.monochromeNote')}
            </p>
          </Panel>

          <Panel title={t('iconSystem.sections.native')}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {NATIVE_SAMPLES.map((sample) => (
                <div
                  className="flex flex-col items-center justify-center gap-1.5 rounded-md border border-border/80 bg-muted/20 p-2.5 text-center"
                  key={sample.label}
                >
                  <SystemFileIcon descriptor={sample.descriptor} size="xl" />
                  <span className="max-w-full truncate font-mono text-[11px] text-foreground">
                    {sample.label}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-(--dt-space-inline) text-(--dt-font-size-caption) text-muted-foreground">
              {t('iconSystem.native.note')}
            </p>
          </Panel>
        </div>

        {/* Real Component Integration */}
        <Panel title={t('iconSystem.sections.integration')}>
          <div className="grid grid-cols-1 gap-(--dt-space-form-gap) lg:grid-cols-2">
            <div className="space-y-2">
              <div className="font-medium text-(--dt-font-size-caption) text-muted-foreground">
                {t('iconSystem.integration.navPreviewTitle')}
              </div>
              <div className="flex flex-wrap gap-1.5 rounded-md border border-border/80 bg-muted/25 p-2">
                {(
                  [
                    { id: 'home', labelKey: 'iconCatalog.items.navHome', glass: 'home' },
                    { id: 'process', labelKey: 'iconCatalog.items.navProcess', glass: 'process' },
                    { id: 'monitor', labelKey: 'iconCatalog.items.navMonitor', glass: 'monitor' },
                    { id: 'frp', labelKey: 'iconCatalog.items.navFrp', glass: 'frp' },
                  ] as const
                ).map((item) => {
                  const isActive = simNavActive === item.id;
                  return (
                    <Button
                      aria-pressed={isActive}
                      key={item.id}
                      onClick={() => setSimNavActive(item.id)}
                      size="sm"
                      variant={isActive ? 'default' : 'ghost'}
                    >
                      <GlassIcon name={item.glass} size={isActive ? 'lg' : 'sm'} />
                      <span>{t(item.labelKey)}</span>
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-medium text-(--dt-font-size-caption) text-muted-foreground">
                {t('iconSystem.integration.controlsTitle')}
              </div>
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-border/80 p-(--dt-space-panel)">
                <Button size="sm">
                  <AnimatedIcon preset="refresh" size="sm" trigger="press" />
                  <span>{t('common:actions.refresh')}</span>
                </Button>
                <IconButton
                  icon={<Icon icon={Terminal} size="sm" />}
                  label={t('iconCatalog.items.sysTerminal')}
                  variant="outline"
                />
                <Menu>
                  <MenuTrigger render={<Button size="sm" variant="outline" />}>
                    <Icon icon={Waypoints} size="sm" />
                    <span>{t('iconSystem.integration.menuBtn')}</span>
                  </MenuTrigger>
                  <MenuPopup
                    portalProps={portalContainer ? { container: portalContainer } : undefined}
                  >
                    <MenuItem>
                      <Icon icon={RefreshCw} size="sm" />
                      <span>{t('iconSystem.integration.menuRefresh')}</span>
                    </MenuItem>
                    <MenuItem>
                      <Icon icon={Folder} size="sm" />
                      <span>{t('iconSystem.integration.menuExport')}</span>
                    </MenuItem>
                  </MenuPopup>
                </Menu>
                <Badge variant="success">
                  <StatusIcon size="xs" status="connected" />
                  <span>{t('iconSystem.integration.badgeLabel')}</span>
                </Badge>
                <StatusPill done doneLabel={t('common:states.done')} />
                <LoadingState inline />
              </div>
            </div>
          </div>
        </Panel>

        {/* Full Catalog Browser */}
        <Panel
          actions={
            <Badge variant="secondary">
              {t('iconSystem.browser.countBadge', { count: filteredIcons.length })}
            </Badge>
          }
          title={t('iconSystem.sections.browser')}
        >
          <div className="space-y-(--dt-space-form-gap)">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="w-full max-w-sm">
                <SearchInput
                  onSearch={setSearchQuery}
                  onValueChange={setSearchQuery}
                  placeholder={t('iconSystem.browser.searchPlaceholder')}
                  value={searchQuery}
                />
              </div>

              <Tabs
                onValueChange={(val) => {
                  if (typeof val === 'string') {
                    setActiveCategory(val as 'all' | IconCategory);
                  }
                }}
                value={activeCategory}
              >
                <TabsList className="flex-wrap">
                  {CATEGORIES.map((cat) => (
                    <TabsTab key={cat} value={cat}>
                      {cat === 'all'
                        ? t('iconSystem.browser.allCategories')
                        : t(`iconSystem.browser.categories.${cat}` as never)}
                    </TabsTab>
                  ))}
                </TabsList>
                <TabsPanel className="sr-only" value={activeCategory} />
              </Tabs>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {filteredIcons.map((entry) => (
                <div
                  className="group flex items-center justify-between gap-2 rounded-md border border-border/80 bg-card px-2.5 py-2 transition-colors hover:bg-accent/50"
                  key={entry.id}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Icon icon={entry.component} size="md" tone="default" />
                    <div className="min-w-0">
                      <div className="truncate text-(--dt-font-size-caption) font-medium text-foreground">
                        {t(entry.labelKey as never)}
                      </div>
                      <div className="truncate font-mono text-[10px] text-muted-foreground">
                        {entry.lucideName}
                      </div>
                    </div>
                  </div>
                  <CopyButton
                    className="opacity-70 transition-opacity group-hover:opacity-100"
                    size="icon-xs"
                    value={`import { ${entry.lucideName} } from 'lucide-react';`}
                  />
                </div>
              ))}
            </div>
          </div>
        </Panel>
      </div>
    </TooltipProvider>
  );
}
