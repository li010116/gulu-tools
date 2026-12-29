import { lazy, Suspense } from 'react';
import { Search, Settings } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { PageHeader } from '@/components/desktop';
import { Badge } from '@/components/ui/badge';
import { SearchInput } from '@/components/ui/input-extras';
import { ScrollArea } from '@/components/ui/scroll-area';
import { translateDynamicKey } from '@/i18n';
import { reportLauncherLocateResult } from '@/shared/ipc/launcher';
import { cn } from '@/shared/utils/cn';
import {
  useDensityStore,
  useEffectsStore,
  useLayoutStore,
  useLocaleStore,
  useSettingsStore,
  useThemeStore,
} from '@/stores';
import { SETTINGS_CATEGORIES, getCategoryMeta } from '../registry/settingsRegistry';
import type { SettingSearchMatch, SettingsCategoryId } from '../registry/settingsTypes';
import {
  AccessibilitySettingsPanel,
  AppearanceSettingsPanel,
  LanguageRegionSettingsPanel,
  MotionEffectsSettingsPanel,
} from '../sections/AppearanceAndLocalePanels';
import {
  GeneralSettingsPanel,
  WindowWorkspaceSettingsPanel,
} from '../sections/GeneralAndWorkspacePanels';
import {
  NotificationsSettingsPanel,
  ShortcutsSettingsPanel,
} from '../sections/ShortcutsAndNotificationsPanels';
import {
  AboutSettingsPanel,
  AdvancedSettingsPanel,
  DataStoragePanel,
  DeveloperSettingsPanel,
  ModuleSettingsPanel,
  PerformanceSettingsPanel,
  PrivacySecurityPanel,
} from '../sections/SystemAndAdvancedPanels';
import { searchRegisteredSettings } from '../services/settingsSearch';

const SearchSettings = lazy(() => import('@/modules/launcher/Settings'));
export function SettingsCenterPage(): ReactElement {
  const { t } = useTranslation(['settingsCenter', 'navigation', 'common']);
  const [searchParams, setSearchParams] = useSearchParams();
  const paramSection = searchParams.get('section') as SettingsCategoryId | null;
  const activeCategory: SettingsCategoryId =
    (paramSection && getCategoryMeta(paramSection)?.id) || 'general';
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedId, setHighlightedId] = useState<string | undefined>(undefined);
  const contentScrollRef = useRef<HTMLDivElement>(null);

  const schemaVersion = useSettingsStore((s) => s.schemaVersion);

  const handleSelectCategory = (id: SettingsCategoryId) => {
    setSearchParams({ section: id }, { replace: true });
    setHighlightedId(undefined);
  };

  const searchResults = useMemo(() => searchRegisteredSettings(searchQuery), [searchQuery]);

  const handleJumpToSearchResult = (match: SettingSearchMatch) => {
    setSearchParams({ section: match.item.category }, { replace: true });
    setSearchQuery('');
    const targetId = match.item.domTargetId;
    setHighlightedId(targetId);

    if (targetId) {
      window.setTimeout(() => {
        const el = document.getElementById(targetId);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const focusable = el?.querySelector<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        focusable?.focus({ preventScroll: true });
      }, 60);
    }
  };

  useEffect(() => {
    if (!highlightedId) return;
    const timer = window.setTimeout(() => setHighlightedId(undefined), 2800);
    return () => window.clearTimeout(timer);
  }, [highlightedId]);

  const confirmedLrRef = useRef<string | null>(null);
  useEffect(() => {
    const id = searchParams.get('focus');
    const lr = searchParams.get('_lr');
    const sectionValid = !paramSection || Boolean(getCategoryMeta(paramSection));
    if (id?.startsWith('setting-')) {
      const timer = setTimeout(() => {
        const el = document.getElementById(id);
        const found = sectionValid && Boolean(el);
        if (found) {
          setHighlightedId(id);
          el?.scrollIntoView({ block: 'center' });
        }
        if (lr && confirmedLrRef.current !== lr) {
          confirmedLrRef.current = lr;
          reportLauncherLocateResult(lr, found, found ? undefined : 'notFound');
        }
      }, 120);
      return () => clearTimeout(timer);
    }
    if (lr && confirmedLrRef.current !== lr) {
      confirmedLrRef.current = lr;
      reportLauncherLocateResult(lr, sectionValid, sectionValid ? undefined : 'notFound');
    }
  }, [searchParams, paramSection]);
  const refreshAllSiblingStores = useCallback(async () => {
    await Promise.all([
      useSettingsStore.getState().initializeSettings(),
      useThemeStore.getState().initializeTheme(),
      useLocaleStore.getState().initializeLocale(),
      useDensityStore.getState().initializeDensity(),
      useEffectsStore.getState().initializeEffects(),
      useLayoutStore.getState().initializeLayout(),
    ]);
  }, []);

  const currentMeta = getCategoryMeta(activeCategory) ?? SETTINGS_CATEGORIES[0];

  return (
    <div className="@container flex min-h-0 flex-1 flex-col overflow-hidden">
      <PageHeader
        breadcrumbs={[
          { label: t('common:app.name') },
          { label: t('navigation:routes.settings') },
          ...(currentMeta ? [{ label: translateDynamicKey(currentMeta.labelKey) }] : []),
        ]}
        description={t('navigation:descriptions.settings')}
        icon={Settings}
        searchSlot={
          <div className="relative w-full sm:w-72">
            <SearchInput
              aria-label={t('settingsCenter:search.ariaLabel')}
              debounceMs={120}
              onValueChange={setSearchQuery}
              placeholder={t('settingsCenter:search.placeholder')}
              value={searchQuery}
            />
            {searchQuery.trim().length > 0 ? (
              <div
                className="absolute right-0 left-0 z-(--dt-z-popover) mt-1 max-h-80 overflow-y-auto rounded-(--dt-radius-md) border border-border bg-popover p-1.5 shadow-(--dt-shadow-md)"
                role="listbox"
              >
                {searchResults.length === 0 ? (
                  <div className="flex items-center gap-2 px-2.5 py-3 text-(--dt-font-size-caption) text-muted-foreground">
                    <Search className="size-3.5 shrink-0" />
                    <span>{t('settingsCenter:search.noResults')}</span>
                  </div>
                ) : (
                  searchResults.map((match) => (
                    <button
                      className="flex w-full cursor-pointer flex-col gap-0.5 rounded-sm px-2.5 py-2 text-left transition-colors hover:bg-(--dt-surface-hover) focus-visible:ring-2 focus-visible:ring-ring"
                      key={match.item.key}
                      onClick={() => handleJumpToSearchResult(match)}
                      role="option"
                      type="button"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-(--dt-font-size-body) text-foreground">
                          {match.title}
                        </span>
                        <Badge size="sm" variant="outline">
                          {match.categoryLabel}
                        </Badge>
                      </div>
                      <span className="line-clamp-1 text-(--dt-font-size-caption) text-muted-foreground">
                        {match.description}
                      </span>
                    </button>
                  ))
                )}
              </div>
            ) : null}
          </div>
        }
        statusSlot={
          <Badge className="font-mono" size="sm" variant="secondary">
            v{schemaVersion}
          </Badge>
        }
        title={t('navigation:routes.settings')}
      />

      <div className="flex min-h-0 flex-1 flex-col @2xl:flex-row">
        {/* Category Side Navigation */}
        <nav
          aria-label={t('settingsCenter:navAriaLabel')}
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-(--dt-border-subtle) bg-(--dt-surface-subtle)/60 p-2 @2xl:w-56 @2xl:flex-col @2xl:overflow-x-visible @2xl:overflow-y-auto @2xl:border-r @2xl:border-b-0"
        >
          {SETTINGS_CATEGORIES.map((cat) => {
            const CatIcon = cat.icon;
            const selected = cat.id === activeCategory;
            return (
              <button
                aria-current={selected ? 'page' : undefined}
                className={cn(
                  'flex shrink-0 cursor-pointer items-center gap-2.5 rounded-(--dt-radius-sm) px-2.5 py-1.5 text-left text-(--dt-font-size-body) transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected
                    ? 'bg-(--dt-surface-base) font-medium text-foreground shadow-2xs ring-1 ring-(--dt-border-subtle)'
                    : 'text-foreground/75 hover:bg-(--dt-surface-hover) hover:text-foreground',
                )}
                key={cat.id}
                onClick={() => handleSelectCategory(cat.id)}
                type="button"
              >
                <CatIcon
                  aria-hidden="true"
                  className={cn(
                    'size-4 shrink-0',
                    selected ? 'text-foreground' : 'text-muted-foreground',
                  )}
                />
                <span className="truncate">{translateDynamicKey(cat.labelKey)}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Settings Content Area */}
        <ScrollArea className="min-h-0 flex-1">
          <div
            className="mx-auto max-w-4xl space-y-(--dt-space-section) p-(--dt-space-page)"
            ref={contentScrollRef}
          >
            {activeCategory === 'general' ? (
              <GeneralSettingsPanel highlightedId={highlightedId} />
            ) : null}
            {activeCategory === 'appearance' ? (
              <AppearanceSettingsPanel highlightedId={highlightedId} />
            ) : null}
            {activeCategory === 'locale' ? (
              <LanguageRegionSettingsPanel highlightedId={highlightedId} />
            ) : null}
            {activeCategory === 'effects' ? (
              <MotionEffectsSettingsPanel highlightedId={highlightedId} />
            ) : null}
            {activeCategory === 'window' ? (
              <WindowWorkspaceSettingsPanel highlightedId={highlightedId} />
            ) : null}
            {activeCategory === 'accessibility' ? (
              <AccessibilitySettingsPanel highlightedId={highlightedId} />
            ) : null}
            {activeCategory === 'performance' ? (
              <PerformanceSettingsPanel highlightedId={highlightedId} />
            ) : null}
            {activeCategory === 'privacy' ? <PrivacySecurityPanel /> : null}
            {activeCategory === 'storage' ? (
              <DataStoragePanel highlightedId={highlightedId} />
            ) : null}
            {activeCategory === 'shortcuts' ? (
              <ShortcutsSettingsPanel highlightedId={highlightedId} />
            ) : null}
            {activeCategory === 'notifications' ? (
              <NotificationsSettingsPanel highlightedId={highlightedId} />
            ) : null}
            {activeCategory === 'launcher' ? (
              <Suspense>
                <SearchSettings />
              </Suspense>
            ) : null}
            {activeCategory === 'modules' ? <ModuleSettingsPanel /> : null}
            {activeCategory === 'advanced' ? (
              <AdvancedSettingsPanel
                highlightedId={highlightedId}
                onAfterGlobalResetOrImport={refreshAllSiblingStores}
              />
            ) : null}
            {activeCategory === 'developer' ? (
              <DeveloperSettingsPanel highlightedId={highlightedId} />
            ) : null}
            {activeCategory === 'about' ? <AboutSettingsPanel /> : null}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}
