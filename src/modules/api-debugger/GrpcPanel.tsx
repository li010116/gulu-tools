import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FilePlus2 } from 'lucide-react';
import { Icon } from '@/components/icons';
import { ErrorState, LoadingState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { formatRequestDuration } from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';
import { apiDebugger, type ApiRequest, type ApiGrpcResult } from '@/shared/ipc/apiDebugger';
import { ApiSelect } from './RequestFields';
import { HeaderTable } from './ResponseViewer';
import { useApiCopy } from './useApiCopy';
import { JsonExplorer } from './JsonExplorer';

export function GrpcConfig({
  request,
  change,
}: {
  request: ApiRequest;
  change: (patch: Partial<ApiRequest>) => void;
}) {
  const { t } = useTranslation('api');
  const [methods, setMethods] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<unknown>();
  const schema = request.grpcSchema?.id;
  useEffect(() => {
    let cancelled = false;
    if (schema)
      void apiDebugger.grpcMethods(schema).then(
        (methods) => {
          if (!cancelled) {
            setMethods(methods);
            setError(undefined);
          }
        },
        (error: unknown) => {
          if (!cancelled) setError(error);
        },
      );
    return () => {
      cancelled = true;
    };
  }, [schema]);
  return (
    <div className="grid gap-2 border-b border-border pb-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          loading={picking}
          onClick={() => {
            setPicking(true);
            setError(undefined);
            void apiDebugger
              .upload(crypto.randomUUID(), t('grpcSchema'))
              .then((file) => {
                if (file) {
                  setMethods([]);
                  change({ grpcSchema: file, grpcMethod: '' });
                }
              }, setError)
              .finally(() => setPicking(false));
          }}
        >
          <Icon icon={FilePlus2} />
          {t('grpcSchema')}
        </Button>
        {request.grpcSchema && (
          <span className="truncate font-mono text-muted-foreground">
            {request.grpcSchema.name}
          </span>
        )}
        <ApiSelect
          value={request.grpcMethod}
          aria-label={t('grpcMethod')}
          onChange={(event) => change({ grpcMethod: event.target.value })}
        >
          <option value="">{t('grpcMethod')}</option>
          {methods.map((method) => (
            <option key={method} value={method}>
              {method}
            </option>
          ))}
        </ApiSelect>
      </div>
      <p className="text-muted-foreground">{t('grpcHint')}</p>
      {error !== undefined && <ErrorState error={error} />}
    </div>
  );
}

export function GrpcResponse({
  operation,
  cancel,
}: {
  operation?: { pending: boolean; grpc?: ApiGrpcResult; error?: unknown };
  cancel: () => void;
}) {
  const { t } = useTranslation('api');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const clipboard = useApiCopy();
  const result = operation?.grpc;
  return (
    <section className="flex h-full min-h-0 flex-col" aria-label={t('response')}>
      <div className="api-pane-heading">
        <h2 className="font-semibold">gRPC</h2>
        {result && (
          <span className="font-mono text-muted-foreground">
            {result.code} {result.status} · {formatRequestDuration(result.elapsedMs, locale)}
          </span>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-(--dt-space-panel)">
        {operation?.pending ? (
          <LoadingState label={t('sending')} onCancel={cancel} />
        ) : operation?.error !== undefined ? (
          <ErrorState error={operation.error} />
        ) : result ? (
          <div className="space-y-2">
            {result.description && (
              <p role={result.code ? 'alert' : 'status'} className="break-all">
                {result.description}
              </p>
            )}
            {result.message && (
              <>
                <Button size="sm" variant="ghost" onClick={() => clipboard.copy(result.message)}>
                  {t(clipboard.copied ? 'copied' : 'copyAll')}
                </Button>
                <div className="h-52">
                  <JsonExplorer raw={result.message} mode="pretty" onCopy={clipboard.copy} />
                </div>
              </>
            )}
            <HeaderTable headers={result.metadata} />
          </div>
        ) : (
          <p className="text-muted-foreground">{t('noResponseHint')}</p>
        )}
        {clipboard.error !== undefined && <ErrorState error={clipboard.error} />}
      </div>
    </section>
  );
}
