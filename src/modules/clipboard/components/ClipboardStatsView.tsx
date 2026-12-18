import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { MetricCard } from '@/components/data-display';
import { RealtimeChart } from '@/components/charts';
import { Panel } from '@/components/ui/panel';
import { ScrollArea } from '@/components/ui/scroll-area';
import { formatFileSize } from '@/i18n/formatters';
import type { ClipboardStatsDto } from '@/shared/ipc';

interface ClipboardStatsViewProps {
  readonly stats: ClipboardStatsDto | null;
}

export function ClipboardStatsView({ stats }: ClipboardStatsViewProps): ReactElement {
  const { t, i18n } = useTranslation('clipboard');

  const activity = stats?.dailyActivity ?? [];

  return (
    <ScrollArea className="flex-1 p-5">
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label={t('stats.totalActive')} value={stats?.activeItems ?? 0} />
          <MetricCard
            label={t('stats.favoritesPinned')}
            value={`${stats?.favoriteItems ?? 0} / ${stats?.pinnedItems ?? 0}`}
          />
          <MetricCard label={t('stats.imagesFiles')} value={stats?.imageCount ?? 0} />
          <MetricCard
            label={t('stats.storageUsed')}
            value={formatFileSize(
              (stats?.dbSizeBytes ?? 0) + (stats?.imageStorageBytes ?? 0),
              i18n.language,
            )}
          />
        </div>

        <Panel className="p-4">
          <h3 className="mb-3 text-sm font-semibold">{t('stats.dailyTrend')}</h3>
          <RealtimeChart
            labels={activity.map((d) => d.day)}
            series={[
              {
                id: 'copies',
                name: t('actions.copyToClipboard'),
                data: activity.map((d) => d.copies),
              },
              {
                id: 'pastes',
                name: t('actions.pasteToTarget'),
                data: activity.map((d) => d.pastes),
              },
            ]}
            height={220}
          />
        </Panel>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel className="p-4">
            <h3 className="mb-3 text-sm font-semibold">{t('stats.topKinds')}</h3>
            <div className="space-y-2 text-xs">
              {(stats?.byKind ?? []).slice(0, 10).map((row) => (
                <div key={row.contentKind} className="flex items-center justify-between">
                  <span>{t(`kinds.${row.contentKind}`)}</span>
                  <span className="font-mono tabular-nums">{row.count}</span>
                </div>
              ))}
            </div>
          </Panel>

          <Panel className="p-4">
            <h3 className="mb-3 text-sm font-semibold">{t('stats.topApps')}</h3>
            <div className="space-y-2 text-xs">
              {(stats?.topSourceApps ?? []).map((row) => (
                <div key={row.appName} className="flex items-center justify-between">
                  <span className="truncate">{row.appName}</span>
                  <span className="font-mono tabular-nums">{row.count}</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </ScrollArea>
  );
}
