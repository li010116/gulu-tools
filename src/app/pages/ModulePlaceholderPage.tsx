import { ArrowLeft, ExternalLink } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { findModuleById, type AppModuleId } from '@/app/navigation';
import { PageHeader } from '@/components/desktop';
import { EmptyState } from '@/components/data-display';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { useWindowStore } from '@/stores';

export interface ModulePlaceholderPageProps {
  readonly moduleId: AppModuleId;
}

/**
 * Explicit placeholder for unimplemented business modules (`TASK-015+`).
 * Displays typed cross-module navigation parameters cleanly without simulating fake business telemetry.
 */
export function ModulePlaceholderPage({ moduleId }: ModulePlaceholderPageProps): ReactElement {
  const { t } = useTranslation(['navigation', 'common']);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const openWindow = useWindowStore((s) => s.openWindow);

  const mod = findModuleById(moduleId);
  const queryEntries = Array.from(searchParams.entries());
  const title = mod ? t(mod.labelKey) : moduleId;
  const description = mod ? t(mod.descriptionKey) : '';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        breadcrumbs={[{ label: t('common:app.name') }, { label: title }]}
        description={description}
        icon={mod?.icon}
        primaryActions={
          mod?.supportsUtilityWindow ? (
            <Button
              onClick={() =>
                void openWindow({
                  kind: 'utility',
                  route: `/utility-window?target=${encodeURIComponent(mod.path)}&title=${encodeURIComponent(title)}`,
                  title: `${t('common:app.name')} — ${title}`,
                })
              }
              size="sm"
              variant="outline"
            >
              <ExternalLink className="size-3.5" />
              {t('navigation:workbench.openUtilityWindow')}
            </Button>
          ) : undefined
        }
        secondaryActions={
          <Button onClick={() => navigate('/overview')} size="sm" variant="ghost">
            <ArrowLeft className="size-3.5" />
            {t('navigation:routes.overview')}
          </Button>
        }
        statusSlot={
          <Badge variant="warning">{t('navigation:modulePlaceholder.plannedBadge')}</Badge>
        }
        title={title}
      />

      <div className="space-y-(--dt-space-section) p-(--dt-space-page)">
        <EmptyState
          description={t('navigation:modulePlaceholder.description')}
          title={t('navigation:modulePlaceholder.title', { module: title })}
        />

        {queryEntries.length > 0 ? (
          <Panel title={t('navigation:modulePlaceholder.incomingParamsTitle')}>
            <dl className="dt-tabular grid grid-cols-1 gap-2 font-mono text-(--dt-font-size-caption) sm:grid-cols-2">
              {queryEntries.map(([key, value]) => (
                <div
                  className="flex items-center justify-between rounded border border-border/80 bg-(--dt-surface-subtle) px-3 py-2"
                  key={key}
                >
                  <dt className="text-muted-foreground">{key}</dt>
                  <dd className="font-medium text-foreground">{value}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        ) : null}
      </div>
    </div>
  );
}
