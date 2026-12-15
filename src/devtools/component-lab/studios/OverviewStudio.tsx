import {
  Accessibility,
  Boxes,
  Cpu,
  FlaskConical,
  Languages,
  Layers,
  Palette,
  Sliders,
  Sparkles,
  Star,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { MetricCard } from '@/components/data-display';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import {
  DEVL_GALLERY_ITEMS,
  PLANNED_FUTURE_COMPONENTS,
  getRegisteredLabComponents,
} from '../registry/componentRegistry';
import type { LabSectionId } from '../registry/labTypes';
import { useComponentLabStore } from '../stores/useComponentLabStore';

export function OverviewStudio(): ReactElement {
  const { t } = useTranslation('componentLab');
  const favorites = useComponentLabStore((s) => s.favorites);
  const recentIds = useComponentLabStore((s) => s.recentComponentIds);

  const components = getRegisteredLabComponents();
  const installedDevl = DEVL_GALLERY_ITEMS.filter((item) => item.installed).length;

  const quickStudios: readonly {
    readonly id: LabSectionId;
    readonly icon: typeof Palette;
    readonly label: string;
    readonly desc: string;
  }[] = [
    {
      id: 'tokens',
      icon: Palette,
      label: t('sections.tokens.title'),
      desc: t('sections.tokens.description'),
    },
    {
      id: 'ui-gallery',
      icon: Boxes,
      label: t('sections.uiGallery.title'),
      desc: t('sections.uiGallery.description'),
    },
    {
      id: 'shaders',
      icon: Sparkles,
      label: t('sections.shaders.title'),
      desc: t('sections.shaders.description'),
    },
    {
      id: 'localization',
      icon: Languages,
      label: t('sections.localization.title'),
      desc: t('sections.localization.description'),
    },
    {
      id: 'accessibility',
      icon: Accessibility,
      label: t('sections.accessibility.title'),
      desc: t('sections.accessibility.description'),
    },
    {
      id: 'performance',
      icon: Cpu,
      label: t('sections.performance.title'),
      desc: t('sections.performance.description'),
    },
  ];

  const favoriteEntries = components.filter((c) => favorites.includes(c.id));
  const recentEntries = recentIds
    .map((id) => components.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  return (
    <div className="space-y-(--dt-space-section)">
      <Panel className="space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FlaskConical aria-hidden="true" className="size-4 text-(--dt-brand-primary)" />
            <h2 className="font-semibold text-(--dt-font-size-section)">
              {t('overview.heroTitle')}
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <Badge size="sm" variant="info">
              {import.meta.env.DEV ? t('overview.devBuildBadge') : t('overview.unlockedBadge')}
            </Badge>
            <Badge size="sm" variant="outline">
              {t('overview.isolationBadge')}
            </Badge>
          </div>
        </div>
        <p className="text-(--dt-font-size-secondary) text-muted-foreground">
          {t('overview.heroDesc')}
        </p>
      </Panel>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          icon={<Boxes className="size-4" />}
          label={t('overview.metrics.registeredComponents')}
          subtitle={t('overview.metrics.registeredSub')}
          value={components.length}
        />
        <MetricCard
          icon={<Sparkles className="size-4" />}
          label={t('overview.metrics.devlInstalled')}
          subtitle={t('overview.metrics.devlSub', { total: DEVL_GALLERY_ITEMS.length })}
          value={installedDevl}
        />
        <MetricCard
          icon={<Layers className="size-4" />}
          label={t('overview.metrics.studios')}
          subtitle={t('overview.metrics.studiosSub')}
          value={16}
        />
        <MetricCard
          icon={<Sliders className="size-4" />}
          label={t('overview.metrics.plannedModules')}
          subtitle={t('overview.metrics.plannedSub')}
          value={PLANNED_FUTURE_COMPONENTS.length}
        />
      </div>

      {favoriteEntries.length > 0 ? (
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 font-medium text-(--dt-font-size-body)">
            <Star aria-hidden="true" className="size-4 text-(--dt-status-warning)" />
            <span>{t('overview.favoritesTitle')}</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {favoriteEntries.map((entry) => (
              <button
                key={entry.id}
                className="flex flex-col items-start gap-1 rounded-lg border border-(--dt-border-subtle) bg-(--dt-surface-base) p-3 text-left transition-colors hover:border-(--dt-border-strong) hover:bg-(--dt-surface-hover)"
                type="button"
                onClick={() => useComponentLabStore.getState().selectComponent(entry.id)}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-medium text-(--dt-font-size-body)">{entry.name}</span>
                  <Badge size="sm" variant="outline">
                    {entry.source}
                  </Badge>
                </div>
                <span className="line-clamp-2 text-(--dt-font-size-caption) text-muted-foreground">
                  {entry.description}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {recentEntries.length > 0 ? (
        <section className="space-y-2">
          <div className="font-medium text-(--dt-font-size-body)">{t('overview.recentTitle')}</div>
          <div className="flex flex-wrap gap-2">
            {recentEntries.map((entry) => (
              <Button
                key={entry.id}
                size="xs"
                variant="outline"
                onClick={() => useComponentLabStore.getState().selectComponent(entry.id)}
              >
                {entry.name}
              </Button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-2">
        <div className="font-medium text-(--dt-font-size-body)">{t('overview.quickJumpTitle')}</div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {quickStudios.map((studio) => {
            const StudioIcon = studio.icon;
            return (
              <button
                key={studio.id}
                className="flex flex-col items-start gap-1.5 rounded-lg border border-(--dt-border-subtle) bg-(--dt-surface-base) p-3 text-left transition-colors hover:border-(--dt-brand-primary)/45 hover:bg-(--dt-surface-hover)"
                type="button"
                onClick={() => useComponentLabStore.getState().setActiveSection(studio.id)}
              >
                <div className="flex items-center gap-2 font-medium text-(--dt-font-size-body)">
                  <StudioIcon aria-hidden="true" className="size-4 text-(--dt-brand-primary)" />
                  <span>{studio.label}</span>
                </div>
                <p className="text-(--dt-font-size-caption) text-muted-foreground">{studio.desc}</p>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
