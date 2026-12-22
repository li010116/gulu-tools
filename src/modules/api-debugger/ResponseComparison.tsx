import { lazy, Suspense, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorState, LoadingState } from '@/components/feedback';
import { Tabs, TabsList, TabsTab } from '@/components/ui/tabs';
import { formatDateTime, formatFileSize, formatRequestDuration } from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';
import { normalizeAppError } from '@/shared/errors';
import { useApiWorkspace, type ComparisonSource } from './useApiWorkspace';
import { comparisonHeaders, DIFF_LIMIT, readCompleteText, textBody } from './responseText';

const DiffViewer = lazy(() =>
  import('@/components/editors/ConfigDiffViewer').then((mod) => ({
    default: mod.ConfigDiffViewer,
  })),
);

type Pair = [string, string];
interface Props {
  baseline: ComparisonSource;
  current: ComparisonSource;
}

function Changes({ pair, json = false }: { pair: Pair; json?: boolean }) {
  const { t } = useTranslation('api');
  if (pair[0] === pair[1])
    return (
      <p className="m-auto text-muted-foreground" role="status">
        {t('diff.same')}
      </p>
    );
  return (
    <Suspense fallback={<LoadingState inline />}>
      <DiffViewer
        original={pair[0]}
        modified={pair[1]}
        language={json ? 'json' : 'plaintext'}
        ignoreTrimWhitespace={false}
        height="100%"
        className="min-h-32 flex-1"
      />
    </Suspense>
  );
}

function useBodyChanges({ baseline, current }: Props, enabled: boolean) {
  const [result, setResult] = useState<{ id: string; raw: Pair; pretty: Pair | null }>();
  const [error, setError] = useState<{ id: string; reason: unknown }>();
  const id = current.id;
  useEffect(() => {
    if (!enabled || result?.id === id) return;
    let cancelled = false;
    let worker: Worker | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      const pair: Pair = await Promise.all([
        readCompleteText(baseline, () => cancelled, true),
        readCompleteText(current, () => cancelled, true),
      ]);
      if (cancelled) return;
      if (pair.some((text) => text.includes('\0'))) throw new TypeError();
      if (pair[0] === pair[1] || !pair.every((text) => /^\s*[[{]/.test(text))) {
        setResult({ id, raw: pair, pretty: null });
        return;
      }
      worker = new Worker(new URL('./comparison.worker.ts', import.meta.url), { type: 'module' });
      const finish = (pretty: Pair | null) => {
        clearTimeout(timeout);
        worker?.terminate();
        if (!cancelled) setResult({ id, raw: pair, pretty });
      };
      // Bound formatting time for pathological JSON and fall back to the original text.
      timeout = setTimeout(() => finish(null), 2500);
      worker.onmessage = (event: MessageEvent<Pair | null>) => finish(event.data);
      worker.onerror = () => finish(null);
      worker.postMessage(pair);
    };
    void load().catch((reason: unknown) => {
      if (!cancelled) setError({ id, reason });
    });
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      worker?.terminate();
    };
  }, [baseline, current, enabled, id, result?.id]);
  return {
    body: result?.id === id ? result : undefined,
    error: error?.id === id ? error.reason : undefined,
  };
}

export function ResponseComparison({ tabId, baseline, current }: Props & { tabId: string }) {
  const { t } = useTranslation('api');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const section = useApiWorkspace((state) => state.sessions[tabId]?.comparisonSection ?? 'body');
  const setSection = (comparisonSection: string) =>
    useApiWorkspace.getState().updateSession(tabId, { comparisonSection });
  const items = [baseline, current];
  const tooLarge = items.some((item) => item.bytes > DIFF_LIMIT);
  const isText = items.every(textBody);
  const { body, error } = useBodyChanges(
    { baseline, current },
    section !== 'headers' && !tooLarge && isText,
  );
  const active = section === 'raw' && !body?.pretty ? 'body' : section;
  const pretty = active === 'body' && body?.pretty;
  return (
    <div className="flex h-full min-h-48 flex-col gap-(--dt-space-toolbar-gap)">
      <div className="grid grid-cols-[auto_auto_auto_auto_minmax(0,1fr)] items-center gap-x-(--dt-space-inline) gap-y-1 text-(--dt-font-size-caption) tabular-nums">
        {items.map((item, i) => (
          <div key={item.id} className="contents">
            <span className="font-medium">{t(i ? 'diff.latest' : 'diff.earlier')}</span>
            <span
              className={item.status >= 400 ? 'text-destructive-foreground' : 'api-response-ok'}
            >
              {item.status}
            </span>
            <span className="text-end">{formatRequestDuration(item.totalMs, locale)}</span>
            <span className="text-end">{formatFileSize(item.bytes, locale)}</span>
            <span className="truncate text-muted-foreground" title={item.url}>
              {baseline.url === current.url ? formatDateTime(item.receivedAt, locale) : item.url}
            </span>
          </div>
        ))}
      </div>
      <Tabs value={active} onValueChange={setSection}>
        <TabsList
          size="sm"
          className="w-fit max-w-full justify-start overflow-x-auto"
          aria-label={t('compare')}
        >
          <TabsTab value="body">{body?.pretty ? t('diff.pretty') : t('body')}</TabsTab>
          {body?.pretty && <TabsTab value="raw">{t('display.raw')}</TabsTab>}
          <TabsTab value="headers">{t('responseHeaders')}</TabsTab>
        </TabsList>
      </Tabs>
      {section === 'headers' ? (
        <Changes
          pair={[
            comparisonHeaders(baseline.headers, t('masked')),
            comparisonHeaders(current.headers, t('masked')),
          ]}
        />
      ) : tooLarge ? (
        <p className="m-auto text-muted-foreground">
          {t('diff.limit', { size: formatFileSize(DIFF_LIMIT, locale) })}
        </p>
      ) : !isText || error instanceof TypeError ? (
        <p className="m-auto text-muted-foreground">{t('diff.binary')}</p>
      ) : error && normalizeAppError(error).messageKey === 'api:errors.expired' ? (
        <p role="status" className="m-auto text-muted-foreground">
          {t('errors.expired')}
        </p>
      ) : error ? (
        <ErrorState error={error} />
      ) : !body ? (
        <LoadingState inline />
      ) : (
        <Changes key={current.id} pair={pretty || body.raw} json={!!pretty} />
      )}
    </div>
  );
}
