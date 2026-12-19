import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Play } from 'lucide-react';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogPopup,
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
    const report = {
      ...run,
      steps: run.steps.map(({ checks, ...step }) => ({
        ...step,
        checks: checks.map(({ index, kind, passed }) => ({ index, kind, passed })),
      })),
    };
    void apiDebugger.file(t('exportReport'), JSON.stringify(report, null, 2)).catch(setError);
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
        <div className="max-h-[65vh] space-y-3 overflow-auto">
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
          {run && (
            <>
              <p role="status" className="tabular-nums">
                {t(`runnerStatus.${run.status}`)} · {run.steps.length}/{run.total}
              </p>
              <progress
                className="w-full accent-primary"
                value={run.steps.length}
                max={run.total}
                aria-label={t('runner')}
              />
              {run.steps.map((step, index) => (
                <details key={step.id} className="border-b py-1">
                  <summary className="cursor-pointer">
                    {index + 1}. {step.method} {step.name || t('untitled')} ·{' '}
                    {step.status ?? t('unavailable')} · {t(step.passed ? 'passed' : 'failed')}
                  </summary>
                  {step.errorKey && (
                    <p className="text-destructive-foreground">
                      {translateDynamicKey(step.errorKey)}
                    </p>
                  )}
                  <AssertionResults checks={step.checks} />
                </details>
              ))}
            </>
          )}
        </div>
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
