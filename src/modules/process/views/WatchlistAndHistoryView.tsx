'use client';

import { Bell, BellOff, History, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState, type FormEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/data-display';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/ui/panel';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatDateTime } from '@/i18n/formatters';
import type { ProcessOperationLogDto, ProcessSnapshotDto } from '@/shared/ipc';
import { evaluateWatchlistEntryActive } from '../stores/useProcessStore';
import type { WatchlistEntry } from '../types/processTypes';

export interface WatchlistAndHistoryViewProps {
  readonly snapshot: ProcessSnapshotDto | null;
  readonly watchlist: readonly WatchlistEntry[];
  readonly operationLogs: readonly ProcessOperationLogDto[];
  readonly retentionDays: number;
  readonly onAddWatchlistEntry: (entry: Omit<WatchlistEntry, 'id' | 'addedAtMs'>) => void;
  readonly onRemoveWatchlistEntry: (id: string) => void;
  readonly onToggleWatchlistNotify: (id: string) => void;
  readonly onInspectPid: (pid: number) => void;
  readonly onDiagnosePort: (port: number) => void;
  readonly onClearOperationLogs: () => Promise<void>;
}

export function WatchlistAndHistoryView({
  snapshot,
  watchlist,
  operationLogs,
  retentionDays,
  onAddWatchlistEntry,
  onRemoveWatchlistEntry,
  onToggleWatchlistNotify,
  onInspectPid,
  onDiagnosePort,
  onClearOperationLogs,
}: WatchlistAndHistoryViewProps): ReactElement {
  const { t, i18n } = useTranslation(['process', 'common']);
  const locale = i18n.language;

  const [kind, setKind] = useState<'port' | 'process_name'>('port');
  const [targetValue, setTargetValue] = useState('');
  const [opFilter, setOpFilter] = useState<'all' | 'process' | 'port' | 'service' | 'export'>(
    'all',
  );
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    const raw = targetValue.trim();
    if (!raw) return;
    if (kind === 'port') {
      const port = Number.parseInt(raw, 10);
      if (!Number.isInteger(port) || port < 1 || port > 65535) return;
      onAddWatchlistEntry({
        kind: 'port',
        label: `Port :${port}`,
        port,
        protocol: 'any',
        notifyOnChange: true,
      });
    } else {
      onAddWatchlistEntry({
        kind: 'process_name',
        label: raw,
        processName: raw,
        notifyOnChange: true,
      });
    }
    setTargetValue('');
  };

  const filteredLogs = useMemo(() => {
    if (opFilter === 'all') return operationLogs;
    return operationLogs.filter((log) => log.operationType.startsWith(opFilter));
  }, [opFilter, operationLogs]);

  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
      <Panel title={t('process:watchlist.title')}>
        <p className="mb-2.5 text-xs text-muted-foreground">{t('process:watchlist.description')}</p>
        <form className="mb-3 flex flex-wrap items-center gap-2" onSubmit={handleAdd}>
          <Select value={kind} onValueChange={(v) => setKind(v as 'port' | 'process_name')}>
            <SelectTrigger size="sm" className="w-36">
              <SelectValue>
                {kind === 'port'
                  ? t('process:watchlist.kindPort')
                  : t('process:watchlist.kindProcessName')}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="port">{t('process:watchlist.kindPort')}</SelectItem>
              <SelectItem value="process_name">{t('process:watchlist.kindProcessName')}</SelectItem>
            </SelectPopup>
          </Select>

          <div className="min-w-40 flex-1">
            <Input
              size="sm"
              value={targetValue}
              onChange={(e) => setTargetValue(e.target.value)}
              placeholder={
                kind === 'port'
                  ? t('process:watchlist.portPlaceholder')
                  : t('process:watchlist.processNamePlaceholder')
              }
            />
          </div>

          <Button size="sm" type="submit">
            <Plus className="size-3.5" aria-hidden="true" />
            {t('process:actions.addWatchlist')}
          </Button>
        </form>

        {watchlist.length === 0 ? (
          <EmptyState
            title={t('process:watchlist.emptyTitle')}
            description={t('process:watchlist.emptyDesc')}
          />
        ) : (
          <div className="divide-y divide-border rounded-(--dt-radius-md) border border-border">
            {watchlist.map((entry) => {
              const active = evaluateWatchlistEntryActive(entry, snapshot);
              return (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-foreground">{entry.label}</span>
                      <Badge size="sm" variant={active ? 'success' : 'outline'}>
                        {active
                          ? t('process:watchlist.activeNow')
                          : t('process:watchlist.inactiveNow')}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {t(`process:watchlist.kinds.${entry.kind}`)} ·{' '}
                      {formatDateTime(entry.addedAtMs, locale)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    {entry.kind === 'port' && entry.port !== undefined ? (
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          if (entry.port !== undefined) onDiagnosePort(entry.port);
                        }}
                      >
                        {t('process:actions.diagnosePort')}
                      </Button>
                    ) : null}
                    {entry.kind === 'process_instance' && entry.pid !== undefined ? (
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          if (entry.pid !== undefined) onInspectPid(entry.pid);
                        }}
                      >
                        {t('process:actions.details')}
                      </Button>
                    ) : null}
                    <Button
                      size="xs"
                      variant="ghost"
                      title={t('process:watchlist.toggleNotify')}
                      onClick={() => onToggleWatchlistNotify(entry.id)}
                    >
                      {entry.notifyOnChange ? (
                        <Bell className="size-3.5 text-primary" aria-hidden="true" />
                      ) : (
                        <BellOff className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      )}
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      title={t('common:actions.remove')}
                      onClick={() => onRemoveWatchlistEntry(entry.id)}
                    >
                      <Trash2 className="size-3.5 text-destructive" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      <Panel
        title={t('process:history.title')}
        actions={
          <div className="flex items-center gap-1.5">
            <Select
              value={opFilter}
              onValueChange={(v) =>
                setOpFilter(v as 'all' | 'process' | 'port' | 'service' | 'export')
              }
            >
              <SelectTrigger size="sm" className="w-32">
                <SelectValue>
                  {opFilter === 'all'
                    ? t('process:filters.allOperations')
                    : opFilter === 'process'
                      ? t('process:views.processes')
                      : opFilter === 'port'
                        ? t('process:views.ports')
                        : opFilter === 'service'
                          ? t('process:views.services')
                          : t('process:actions.export')}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="all">{t('process:filters.allOperations')}</SelectItem>
                <SelectItem value="process">{t('process:views.processes')}</SelectItem>
                <SelectItem value="port">{t('process:views.ports')}</SelectItem>
                <SelectItem value="service">{t('process:views.services')}</SelectItem>
                <SelectItem value="export">{t('process:actions.export')}</SelectItem>
              </SelectPopup>
            </Select>
            <Button
              size="sm"
              variant="outline"
              disabled={operationLogs.length === 0}
              onClick={() => setConfirmClearOpen(true)}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              {t('process:history.clearAction')}
            </Button>
          </div>
        }
      >
        <p className="mb-2 text-xs text-muted-foreground">
          {t('process:history.retentionNote', { days: retentionDays })}
        </p>
        <Alert className="mb-3" variant="info">
          <AlertDescription className="text-xs">
            {t('process:history.localAuditDisclaimer')}
          </AlertDescription>
        </Alert>

        {filteredLogs.length === 0 ? (
          <EmptyState
            icon={<History className="size-5" aria-hidden="true" />}
            title={t('process:history.emptyTitle')}
            description={t('process:history.emptyDesc')}
          />
        ) : (
          <div className="max-h-[460px] divide-y divide-border overflow-auto rounded-(--dt-radius-md) border border-border">
            {filteredLogs.map((log) => {
              const isError =
                log.outcome.includes('Denied') ||
                log.outcome.includes('failed') ||
                log.outcome.includes('blocked') ||
                log.outcome.includes('Changed');
              return (
                <div key={log.id} className="space-y-1 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge size="sm" variant="outline">
                        {log.operationType}
                      </Badge>
                      <Badge size="sm" variant={isError ? 'warning' : 'success'}>
                        {log.outcome}
                      </Badge>
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                      {formatDateTime(log.timestampMs, locale)}
                    </span>
                  </div>
                  <div className="font-mono text-foreground">{log.targetLabel}</div>
                  {log.errorDetail ? (
                    <div className="text-[11px] text-amber-600 dark:text-amber-400">
                      {log.errorDetail}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      <DangerDialog
        open={confirmClearOpen}
        onOpenChange={setConfirmClearOpen}
        title={t('process:history.clearConfirmTitle')}
        description={t('process:history.clearConfirmDesc')}
        confirmLabel={t('process:history.clearAction')}
        onConfirm={async () => {
          await onClearOperationLogs();
        }}
      />
    </div>
  );
}
