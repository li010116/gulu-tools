import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Play } from 'lucide-react';
import { Icon, StatusIcon } from '@/components/icons';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogPopup,
  DialogPanel,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { ErrorState } from '@/components/feedback';
import { apiDebugger, type ApiRunSnapshot, type ApiWorkspace } from '@/shared/ipc/apiDebugger';
import { translateDynamicKey } from '@/i18n';
import { ApiSelect } from './RequestFields';
import { AssertionResults } from './RequestAssertions';
import { moveItem } from './requestModel';
import { runReport, summarizeRun } from './runReport';
import { formatNumber, formatRequestDuration } from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';

export function CollectionRunner({ data, close }: { data: ApiWorkspace; close: () => void }) {
  const { t } = useTranslation('api');
  const [collection, setCollection] = useState('');
  const [environment, setEnvironment] = useState(data.environmentId);
  const [selected, setSelected] = useState<string[]>([]);
  const [loops, setLoops] = useState(1);
  const [delay, setDelay] = useState(0);
  const [stopOnFailure, setStopOnFailure] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [run, setRun] = useState<ApiRunSnapshot | null>();
  const locale = useLocaleStore((state) => state.formattingLocale);
  const [failuresOnly, setFailuresOnly] = useState(false);
  const summary = run && summarizeRun(run);
  const [generation, setGeneration] = useState(0);
  const active = run && ['running', 'paused', 'cancelling'].includes(run.status);
  useEffect(() => {
    let disposed = false;
    let timeout: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const snapshot = await apiDebugger.runner();
        if (disposed) return;
        setRun(snapshot);
        if (snapshot && ['running', 'paused', 'cancelling'].includes(snapshot.status))
          timeout = setTimeout(() => void poll(), 240);
      } catch (error) {
        if (!disposed) setError(error);
      }
    };
    void poll();
    return () => {
      disposed = true;
      clearTimeout(timeout);
    };
  }, [generation]);
  const eligible = data.saved.filter(
    (item) =>
      item.request.collectionId === collection &&
      !item.request.websocket &&
      !/^wss?:\/\//i.test(item.request.url) &&
      !item.request.eventStream &&
      !item.request.grpc,
  );
  const ordered = [...eligible].sort((a, b) => {
    const ia = selected.indexOf(a.id);
    const ib = selected.indexOf(b.id);
    return (ia === -1 ? Infinity : ia) - (ib === -1 ? Infinity : ib);
  });
  const start = () => {
    setFailuresOnly(false);
    const selectedEnvironment = data.environments.find((item) => item.id === environment);
    const executions = selected.flatMap((id) => {
      const item = eligible.find((item) => item.id === id);
      return item
        ? [
            {
              request: item.request,
              collection: data.collections.find((item) => item.id === collection),
              global: data.global,
              workspace: data.variables,
              environment: selectedEnvironment?.variables ?? [],
              environmentName: selectedEnvironment?.name ?? '',
              temporary: [],
            },
          ]
        : [];
    });
    setBusy(true);
    setError(undefined);
    void apiDebugger
      .startRunner({ executions, loops, intervalMs: delay, stopOnFailure, title: t('runner') })
      .then(() => setGeneration((old) => old + 1), setError)
      .finally(() => setBusy(false));
  };
  const exportReport = () => {
    if (!run) return;
    void apiDebugger
      .file(t('exportReport'), JSON.stringify(runReport(run), null, 2))
      .catch(setError);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="w-[min(94vw,50rem)] max-w-none">
        <DialogHeader>
          <DialogTitle>{t('runner')}</DialogTitle>
        </DialogHeader>
        <DialogPanel className="space-y-(--dt-space-panel)">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1">
              {t('collection')}
              <ApiSelect
                disabled={Boolean(active)}
                value={collection}
                onChange={(event) => {
                  setCollection(event.target.value);
                  setSelected([]);
                }}
              >
                <option value="">{t('unfiled')}</option>
                {data.collections.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </ApiSelect>
            </label>
            <label className="grid gap-1">
              {t('environment')}
              <ApiSelect
                value={environment}
                disabled={Boolean(active)}
                onChange={(event) => setEnvironment(event.target.value)}
              >
                <option value="">{t('noEnvironment')}</option>
                {data.environments.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </ApiSelect>
            </label>
            <label className="grid gap-1">
              {t('loopCount')}
              <Input
                type="number"
                min={1}
                max={20}
                disabled={Boolean(active)}
                value={loops}
                onChange={(event) =>
                  setLoops(Math.trunc(Math.min(20, Math.max(1, Number(event.target.value)))))
                }
              />
            </label>
            <label className="grid gap-1">
              {t('interval')}
              <Input
                type="number"
                min={0}
                max={60_000}
                disabled={Boolean(active)}
                value={delay}
                onChange={(event) =>
                  setDelay(Math.trunc(Math.min(60_000, Math.max(0, Number(event.target.value)))))
                }
              />
            </label>
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              disabled={Boolean(active)}
              checked={stopOnFailure}
              onChange={(event) => setStopOnFailure(event.target.checked)}
            />
            {t('stopOnFailure')}
          </label>
          <div className="max-h-48 overflow-auto rounded-md border">
            {ordered.map((item) => {
              const index = selected.indexOf(item.id);
              return (
                <div className="api-saved-row" key={item.id}>
                  <label className="flex min-w-0 flex-1 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={index !== -1}
                      disabled={Boolean(active) || (index < 0 && selected.length >= 100)}
                      onChange={(event) =>
                        setSelected(
                          event.target.checked
                            ? [...selected, item.id]
                            : selected.filter((id) => id !== item.id),
                        )
                      }
                    />
                    <span className="truncate">
                      {item.request.method} · {item.request.name || item.request.url}
                    </span>
                  </label>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={t('moveUp')}
                    disabled={Boolean(active) || index < 1}
                    onClick={() => setSelected(moveItem(selected, index, index - 1))}
                  >
                    <Icon icon={ArrowUp} />
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={t('moveDown')}
                    disabled={Boolean(active) || index < 0 || index >= selected.length - 1}
                    onClick={() => setSelected(moveItem(selected, index, index + 1))}
                  >
                    <Icon icon={ArrowDown} />
                  </Button>
                </div>
              );
            })}
            {!ordered.length && (
              <p className="p-2 text-muted-foreground">{t('noRunnableRequests')}</p>
            )}
          </div>
          {error !== undefined && <ErrorState error={error} />}
          {run && summary && (
            <>
              <p
                role="status"
                className="flex items-center justify-between border-t pt-3 font-medium tabular-nums"
              >
                {t(`runnerStatus.${run.status}`)}
                <span>
                  {formatNumber(summary.completed, locale)}/{formatNumber(run.total, locale)}
                </span>
              </p>
              <Progress value={run.steps.length} max={run.total} aria-label={t('runner')} />
              <div className="flex flex-wrap items-center gap-2 text-(--dt-font-size-caption) tabular-nums">
                <span className="flex items-center gap-1">
                  <StatusIcon status="success" size={14} />
                  {t('passed')} {formatNumber(summary.passed, locale)}
                </span>
                <span className="flex items-center gap-1">
                  <StatusIcon status="error" size={14} />
                  {t('failed')} {formatNumber(summary.failed, locale)}
                </span>
                {summary.checks > 0 && (
                  <span>
                    {t('checksSummary', {
                      passed: formatNumber(summary.checksPassed, locale),
                      total: formatNumber(summary.checks, locale),
                    })}
                  </span>
                )}
                <label className="ms-auto flex min-h-(--dt-control-h-sm) items-center gap-1">
                  <input
                    type="checkbox"
                    checked={failuresOnly}
                    onChange={(e) => setFailuresOnly(e.target.checked)}
                  />
                  {t('past.failures')}
                </label>
              </div>
              {summary.averageMs !== null && summary.slowestMs !== null && (
                <p className="text-muted-foreground tabular-nums">
                  {t('reportTiming', {
                    measured: formatNumber(summary.measured, locale),
                    average: formatRequestDuration(summary.averageMs, locale),
                    slowest: formatRequestDuration(summary.slowestMs, locale),
                  })}
                </p>
              )}
              {failuresOnly && !summary.failed && (
                <p className="text-muted-foreground">{t('noMatches')}</p>
              )}
              {run.steps.map((step, index) =>
                failuresOnly && step.passed ? null : (
                  <details key={step.id} className="border-b py-1">
                    <summary className="cursor-pointer break-words rounded-sm p-1 tabular-nums hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
                      {formatNumber(index + 1, locale)}.{' '}
                      <b className="api-method" data-method={step.method}>
                        {step.method}
                      </b>{' '}
                      {step.name || t('untitled')} · {step.status ?? t('unavailable')} ·{' '}
                      {t(step.passed ? 'passed' : 'failed')}
                      {step.elapsedMs !== null && (
                        <> · {formatRequestDuration(step.elapsedMs, locale)}</>
                      )}
                    </summary>
                    {step.errorKey && (
                      <p className="text-destructive-foreground">
                        {translateDynamicKey(step.errorKey)}
                      </p>
                    )}
                    <AssertionResults checks={step.checks} />
                  </details>
                ),
              )}
            </>
          )}
        </DialogPanel>
        <DialogFooter>
          {run && (
            <Button size="sm" variant="ghost" onClick={exportReport}>
              {t('exportReport')}
            </Button>
          )}
          {active ? (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={run.status === 'cancelling'}
                onClick={() =>
                  void apiDebugger
                    .controlRunner(run.status === 'paused' ? 'resume' : 'pause')
                    .catch(setError)
                }
              >
                {t(run.status === 'paused' ? 'resumeRun' : 'pauseRun')}
              </Button>
              <Button
                size="sm"
                variant="destructive-outline"
                disabled={run.status === 'cancelling'}
                onClick={() => void apiDebugger.controlRunner('cancel').catch(setError)}
              >
                {t('cancel')}
              </Button>
            </>
          ) : (
            <Button
              loading={busy}
              disabled={!selected.length || selected.length * loops > 200}
              onClick={start}
            >
              <Icon icon={Play} />
              {t('runSelected')}
            </Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
