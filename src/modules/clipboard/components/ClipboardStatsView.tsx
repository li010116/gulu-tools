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
  const byKind = (stats?.byKind ?? []).slice(0, 10);
  const topApps = stats?.topSourceApps ?? [];
  const maxKindCount = Math.max(1, ...byKind.map((r) => r.count));
  const maxAppCount = Math.max(1, ...topApps.map((r) => r.count));

  return (
    <ScrollArea className="flex-1 bg-[var(--cb-s1)] p-5">
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard label={t('stats.totalActive')} value={stats?.activeItems ?? 0} />
          <MetricCard
            label={t('stats.favoritesPinned')}
            value={`${stats?.favoriteItems ?? 0} / ${stats?.pinnedItems ?? 0}`}
          />
          <MetricCard
            label={t('stats.copyPasteTotal')}
            value={`${stats?.totalCopiesRecorded ?? 0} / ${stats?.totalPastesRecorded ?? 0}`}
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
          {activity.length === 0 ? (
            <div className="flex h-[220px] items-center justify-center text-xs text-muted-foreground">
              {t('stats.empty')}
            </div>
          ) : (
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
          )}
        </Panel>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel className="p-4">
            <h3 className="mb-3 text-sm font-semibold">{t('stats.topKinds')}</h3>
            {byKind.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">{t('stats.empty')}</p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {byKind.map((row) => (
                  <div key={row.contentKind} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span>{t(`kinds.${row.contentKind}`)}</span>
                      <span className="font-mono tabular-nums">{row.count}</span>
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--cb-s3)]">
                      <div
                        className="h-full rounded-full bg-foreground/75 transition-all"
                        style={{
                          width: `${Math.max(4, Math.round((row.count / maxKindCount) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel className="p-4">
            <h3 className="mb-3 text-sm font-semibold">{t('stats.topApps')}</h3>
            {topApps.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">{t('stats.empty')}</p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {topApps.map((row) => (
                  <div key={row.appName} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">{row.appName}</span>
                      <span className="font-mono tabular-nums">{row.count}</span>
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--cb-s3)]">
                      <div
                        className="h-full rounded-full bg-foreground/55 transition-all"
                        style={{
                          width: `${Math.max(4, Math.round((row.count / maxAppCount) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </ScrollArea>
  );
}
