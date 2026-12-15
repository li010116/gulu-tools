import { BellRing, Check, Download, Plus, Trash2 } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TimeSeriesChart } from '@/components/charts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/ui/panel';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { toastManager } from '@/components/ui/toast';
import { translateDynamicKey } from '@/i18n';
import { formatDateTime, formatFileSize } from '@/i18n/formatters';
import type {
  AlertHistoryEventDto,
  AlertRuleRuntimeDto,
  HistoryDbStatsDto,
  HistorySeriesResponseDto,
  MonitorExportResultDto,
  StoredAlertRuleDto,
} from '@/shared/ipc';
import type { HistoryRangeKey } from '../types/monitorTypes';

export interface HistoryAlertsViewProps {
  readonly historyRange: HistoryRangeKey;
  readonly historyData: HistorySeriesResponseDto | null;
  readonly dbStats: HistoryDbStatsDto | null;
  readonly alertRules: readonly AlertRuleRuntimeDto[];
  readonly alertHistory: readonly AlertHistoryEventDto[];
  readonly onChangeRange: (range: HistoryRangeKey) => void;
  readonly onClearHistory: () => Promise<void>;
  readonly onExportReport: (req: {
    readonly format: 'csv' | 'json' | 'txt';
    readonly range: HistoryRangeKey;
    readonly redactSensitive: boolean;
    readonly includeHardware: boolean;
    readonly includeHistory: boolean;
    readonly includeTraffic: boolean;
  }) => Promise<MonitorExportResultDto | null>;
  readonly onSaveAlertRule: (rule: StoredAlertRuleDto) => Promise<void>;
  readonly onDeleteAlertRule: (id: string) => Promise<void>;
  readonly onAcknowledgeAlert: (eventId?: number) => Promise<void>;
  readonly onClearAlertHistory: () => Promise<void>;
}

const RANGES: readonly HistoryRangeKey[] = ['15m', '1h', '6h', '24h', '7d', '30d'];
const METRICS = [
  'cpu_usage',
  'memory_usage',
  'gpu_usage',
  'gpu_temp',
  'disk_active',
  'disk_free_min_pct',
  'net_up_mbps',
  'net_down_mbps',
  'battery_pct',
] as const;

export function HistoryAlertsView({
  historyRange,
  historyData,
  dbStats,
  alertRules,
  alertHistory,
  onChangeRange,
  onClearHistory,
  onExportReport,
  onSaveAlertRule,
  onDeleteAlertRule,
  onAcknowledgeAlert,
  onClearAlertHistory,
}: HistoryAlertsViewProps): ReactElement {
  const { t, i18n } = useTranslation('monitor');

  const [redactExport, setRedactExport] = useState(true);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  const [ruleName, setRuleName] = useState('');
  const [ruleMetric, setRuleMetric] = useState<string>('cpu_usage');
  const [ruleOp, setRuleOp] = useState<string>('gt');
  const [ruleThreshold, setRuleThreshold] = useState('90');
  const [ruleDuration, setRuleDuration] = useState('10');
  const [ruleSeverity, setRuleSeverity] = useState<string>('warning');

  const points = historyData?.points ?? [];
  const timestamps = points.map((p) => p.tsMs);

  const handleExport = async (format: 'csv' | 'json' | 'txt') => {
    const res = await onExportReport({
      format,
      range: historyRange,
      redactSensitive: redactExport,
      includeHardware: true,
      includeHistory: true,
      includeTraffic: true,
    });
    if (res && !res.cancelled) {
      toastManager.add({
        title: t('export.doneTitle'),
        description: t('export.doneDesc', {
          count: res.rowCount,
          path: res.filePath ?? '',
        }),
        type: 'success',
      });
    }
  };

  const handleCreateRule = async () => {
    if (!ruleName.trim()) {
      return;
    }
    const threshold = Number.parseFloat(ruleThreshold);
    const durationSeconds = Number.parseInt(ruleDuration, 10);
    if (!Number.isFinite(threshold)) {
      return;
    }
    await onSaveAlertRule({
      id: '',
      name: ruleName.trim(),
      metric: ruleMetric,
      operator: ruleOp,
      threshold,
      durationSeconds: Number.isFinite(durationSeconds) ? Math.max(0, durationSeconds) : 10,
      hysteresis: ruleMetric.includes('pct') || ruleMetric.includes('usage') ? 5 : 2,
      cooldownSeconds: 60,
      severity: ruleSeverity,
      enabled: true,
      targetId: null,
      notifyToast: true,
      notifyTray: true,
      updatedAtMs: Date.now(),
    });
    setRuleName('');
  };

  return (
    <div className="space-y-(--dt-space-section)">
      <Panel
        title={t('history.title')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl size="sm">
              {RANGES.map((r) => (
                <SegmentedControlItem
                  key={r}
                  data-active={historyRange === r ? '' : undefined}
                  onClick={() => onChangeRange(r)}
                >
                  {r}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
            <label className="flex items-center gap-1.5 text-xs text-[var(--dt-text-secondary)]">
              <Switch checked={redactExport} onCheckedChange={setRedactExport} />
              <span>{t('export.redact')}</span>
            </label>
            <Button size="xs" variant="outline" onClick={() => void handleExport('csv')}>
              <Download className="mr-1 size-3" />
              CSV
            </Button>
            <Button size="xs" variant="outline" onClick={() => void handleExport('json')}>
              JSON
            </Button>
            <Button size="xs" variant="outline" onClick={() => void handleExport('txt')}>
              TXT
            </Button>
            <Button size="xs" variant="destructive" onClick={() => setClearConfirmOpen(true)}>
              {t('history.clear')}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {dbStats ? (
            <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] tabular-nums text-[var(--dt-text-muted)]">
              <span>
                {t('history.granularity')}: {historyData?.granularity ?? 'raw'}
              </span>
              <span>
                {t('history.dbSize')}: {formatFileSize(dbStats.fileSizeBytes, i18n.language)}
              </span>
              <span>
                {t('history.rows', {
                  raw: dbStats.rawRows,
                  rollup: dbStats.rollup1mRows + dbStats.rollup1hRows,
                })}
              </span>
            </div>
          ) : null}

          {points.length > 0 ? (
            <TimeSeriesChart
              timestamps={timestamps}
              includeDate={historyRange === '7d' || historyRange === '30d'}
              height={240}
              min={0}
              max={100}
              unit="%"
              series={[
                {
                  id: 'hist-cpu',
                  name: t('overview.cpuCard'),
                  data: points.map((p) => p.cpuAvg),
                  area: true,
                },
                {
                  id: 'hist-mem',
                  name: t('overview.memoryCard'),
                  data: points.map((p) => p.memAvg),
                },
                {
                  id: 'hist-gpu',
                  name: t('overview.gpuCard'),
                  data: points.map((p) => p.gpuAvg),
                },
              ]}
            />
          ) : (
            <div className="py-10 text-center text-xs text-[var(--dt-text-muted)]">
              {t('history.noSamplesYet')}
            </div>
          )}
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-(--dt-space-grid) lg:grid-cols-2">
        <Panel title={t('alerts.rulesTitle')}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
              <Input
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder={t('alerts.ruleNamePlaceholder')}
                className="col-span-2"
              />
              <Select value={ruleMetric} onValueChange={(v) => v && setRuleMetric(v)}>
                <SelectTrigger className="h-8 text-xs sm:col-span-2">
                  <SelectValue>
                    {translateDynamicKey(`monitor:alerts.metrics.${ruleMetric}`)}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {METRICS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {t(`alerts.metrics.${m}`)}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              <Select value={ruleOp} onValueChange={(v) => v && setRuleOp(v)}>
                <SelectTrigger className="h-8 font-mono text-xs">
                  <SelectValue>
                    {ruleOp === 'gt' ? '>' : ruleOp === 'gte' ? '>=' : ruleOp === 'lt' ? '<' : '<='}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="gt">&gt;</SelectItem>
                  <SelectItem value="gte">&gt;=</SelectItem>
                  <SelectItem value="lt">&lt;</SelectItem>
                  <SelectItem value="lte">&lt;=</SelectItem>
                </SelectPopup>
              </Select>
              <Input
                value={ruleThreshold}
                onChange={(e) => setRuleThreshold(e.target.value)}
                type="number"
                className="font-mono"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select value={ruleSeverity} onValueChange={(v) => v && setRuleSeverity(v)}>
                <SelectTrigger className="h-8 w-28 text-xs">
                  <SelectValue>
                    {translateDynamicKey(`monitor:alerts.severity.${ruleSeverity}`)}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="info">{t('alerts.severity.info')}</SelectItem>
                  <SelectItem value="warning">{t('alerts.severity.warning')}</SelectItem>
                  <SelectItem value="critical">{t('alerts.severity.critical')}</SelectItem>
                </SelectPopup>
              </Select>
              <Input
                value={ruleDuration}
                onChange={(e) => setRuleDuration(e.target.value)}
                type="number"
                min={0}
                className="w-24 font-mono"
                title={t('alerts.durationSec')}
              />
              <span className="text-xs text-[var(--dt-text-muted)]">s</span>
              <Button size="sm" onClick={() => void handleCreateRule()}>
                <Plus className="mr-1 size-3" />
                {t('alerts.addRule')}
              </Button>
            </div>

            <div className="divide-y divide-[var(--dt-border-subtle)] rounded-sm border border-[var(--dt-border-subtle)]">
              {alertRules.length === 0 ? (
                <div className="p-3 text-xs text-[var(--dt-text-muted)]">{t('alerts.noRules')}</div>
              ) : (
                alertRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-medium">{rule.name}</span>
                        <Badge
                          size="sm"
                          variant={
                            rule.state === 'firing'
                              ? 'error'
                              : rule.state === 'pending' || rule.state === 'recovering'
                                ? 'warning'
                                : 'outline'
                          }
                        >
                          {translateDynamicKey(`monitor:alerts.states.${rule.state}`)}
                        </Badge>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--dt-text-muted)]">
                        {translateDynamicKey(`monitor:alerts.metrics.${rule.metric}`)}{' '}
                        {rule.operator} {rule.threshold} ({rule.durationSeconds}s)
                        {rule.lastValue !== null ? ` · ${rule.lastValue.toFixed(1)}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Switch
                        checked={rule.enabled}
                        onCheckedChange={(checked) =>
                          void onSaveAlertRule({ ...rule, enabled: checked })
                        }
                      />
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => void onDeleteAlertRule(rule.id)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </Panel>

        <Panel
          title={
            <span className="flex items-center gap-1.5">
              <BellRing className="size-3.5 text-[var(--dt-status-warning)]" />
              <span>{t('alerts.historyTitle')}</span>
            </span>
          }
          actions={
            <div className="flex items-center gap-1.5">
              <Button size="xs" variant="outline" onClick={() => void onAcknowledgeAlert()}>
                <Check className="mr-1 size-3" />
                {t('alerts.ackAll')}
              </Button>
              <Button size="xs" variant="ghost" onClick={() => void onClearAlertHistory()}>
                {t('history.clear')}
              </Button>
            </div>
          }
          flush
        >
          <div className="max-h-80 divide-y divide-[var(--dt-border-subtle)] overflow-auto">
            {alertHistory.length === 0 ? (
              <div className="p-4 text-xs text-[var(--dt-text-muted)]">{t('alerts.noEvents')}</div>
            ) : (
              alertHistory.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between gap-2 px-(--dt-space-panel) py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Badge
                        size="sm"
                        variant={
                          ev.severity === 'critical'
                            ? 'error'
                            : ev.severity === 'warning'
                              ? 'warning'
                              : 'outline'
                        }
                      >
                        {ev.stateTo}
                      </Badge>
                      <span className="truncate font-medium">{ev.message}</span>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--dt-text-muted)]">
                      {formatDateTime(ev.triggeredAtMs, i18n.language)}
                    </div>
                  </div>
                  {!ev.acknowledged ? (
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => void onAcknowledgeAlert(ev.id)}
                    >
                      {t('alerts.ack')}
                    </Button>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </Panel>
      </div>

      <ConfirmDialog
        open={clearConfirmOpen}
        onOpenChange={setClearConfirmOpen}
        title={t('history.clearConfirmTitle')}
        description={t('history.clearConfirmDesc')}
        confirmLabel={t('history.clear')}
        cancelLabel={t('actions.cancel')}
        variant="danger"
        onConfirm={async () => {
          await onClearHistory();
          setClearConfirmOpen(false);
        }}
      />
    </div>
  );
}
