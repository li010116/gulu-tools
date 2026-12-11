import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Info,
  RefreshCw,
  Send,
  Terminal,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from '@/components/ui/card';
import { translateDynamicKey } from '@/i18n';
import { formatDateTime } from '@/i18n/formatters';
import { AppError, formatAppError, normalizeAppError } from '@/shared/errors';
import {
  invokeGetRuntimeInfo,
  invokePing,
  isTauriRuntime,
  type PingResponse,
  type RuntimeInfoDto,
} from '@/shared/ipc';
import { useLocaleStore } from '@/stores';

type AsyncStatus = 'idle' | 'loading' | 'success' | 'error';

export function IpcVerifyPage(): ReactElement {
  const { t } = useTranslation(['common', 'errors']);
  const formattingLocale = useLocaleStore((state) => state.formattingLocale);
  const inTauri = isTauriRuntime();

  const [pingStatus, setPingStatus] = useState<AsyncStatus>('idle');
  const [pingResult, setPingResult] = useState<PingResponse | null>(null);
  const [pingError, setPingError] = useState<AppError | null>(null);

  const [infoStatus, setInfoStatus] = useState<AsyncStatus>(inTauri ? 'loading' : 'idle');
  const [runtimeInfo, setRuntimeInfo] = useState<RuntimeInfoDto | null>(null);
  const [infoError, setInfoError] = useState<AppError | null>(null);

  const handlePing = useCallback(async (message: string) => {
    setPingStatus('loading');
    setPingError(null);
    try {
      const response = await invokePing(message);
      setPingResult(response);
      setPingStatus('success');
    } catch (error) {
      const normalized = normalizeAppError(error);
      if (normalized.isUserCancelled()) {
        setPingStatus('idle');
        return;
      }
      setPingResult(null);
      setPingError(normalized);
      setPingStatus('error');
    }
  }, []);

  const handleFetchRuntimeInfo = useCallback(async () => {
    setInfoStatus('loading');
    setInfoError(null);
    try {
      const info = await invokeGetRuntimeInfo();
      setRuntimeInfo(info);
      setInfoStatus('success');
    } catch (error) {
      const normalized = normalizeAppError(error);
      if (normalized.isUserCancelled()) {
        setInfoStatus('idle');
        return;
      }
      setRuntimeInfo(null);
      setInfoError(normalized);
      setInfoStatus('error');
    }
  }, []);

  useEffect(() => {
    if (!inTauri) {
      return;
    }

    const controller = new AbortController();
    invokeGetRuntimeInfo({ signal: controller.signal })
      .then((info) => {
        setRuntimeInfo(info);
        setInfoError(null);
        setInfoStatus('success');
      })
      .catch((error: unknown) => {
        const normalized = normalizeAppError(error);
        if (normalized.isUserCancelled()) {
          return;
        }
        setRuntimeInfo(null);
        setInfoError(normalized);
        setInfoStatus('error');
      });

    return () => {
      controller.abort();
    };
  }, [inTauri]);

  const renderStatusBadge = (status: AsyncStatus): ReactElement => {
    if (status === 'success') {
      return (
        <Badge variant="success">
          <CheckCircle2 aria-hidden="true" />
          {t('ipc.statusSuccess')}
        </Badge>
      );
    }

    if (status === 'error') {
      return (
        <Badge variant="error">
          <AlertCircle aria-hidden="true" />
          {t('ipc.statusError')}
        </Badge>
      );
    }

    if (status === 'loading') {
      return <Badge variant="info">{t('ipc.statusLoading')}</Badge>;
    }

    return <Badge variant="outline">{t('ipc.statusIdle')}</Badge>;
  };

  const formattedPingError = pingError ? formatAppError(pingError, translateDynamicKey) : null;
  const formattedInfoError = infoError ? formatAppError(infoError, translateDynamicKey) : null;

  return (
    <section aria-labelledby="ipc-verify-heading" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 id="ipc-verify-heading" className="text-lg font-semibold tracking-tight">
            {t('ipc.sectionTitle')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('ipc.sectionDescription')}</p>
        </div>
        <Button size="sm" variant="outline" render={<Link to="/" />}>
          <ArrowLeft aria-hidden="true" />
          {t('checks.router.backToOverview')}
        </Button>
      </div>

      {!inTauri && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border bg-muted px-4 py-3 text-sm text-muted-foreground"
        >
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-medium text-foreground">{t('ipc.statusBrowserFallback')}</p>
            <p>{t('errors:ipc.notInTauri')}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Terminal className="size-4 text-muted-foreground" aria-hidden="true" />
                {t('ipc.pingTitle')}
              </CardTitle>
              {renderStatusBadge(pingStatus)}
            </div>
            <CardDescription>
              <code>ping(message)</code>
            </CardDescription>
          </CardHeader>
          <CardPanel className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                loading={pingStatus === 'loading'}
                onClick={() => void handlePing(t('ipc.defaultPingMessage'))}
              >
                <Send aria-hidden="true" />
                {pingStatus === 'loading' ? t('ipc.pingLoading') : t('ipc.pingAction')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={pingStatus === 'loading'}
                onClick={() => void handlePing('   ')}
              >
                {t('ipc.errorDemoAction')}
              </Button>
            </div>

            {pingResult && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg border bg-muted p-3 text-xs">
                <dt className="text-muted-foreground">{t('ipc.fields.echo')}</dt>
                <dd className="font-mono">{pingResult.echo}</dd>
                <dt className="text-muted-foreground">{t('ipc.fields.timestamp')}</dt>
                <dd className="font-mono">
                  {formatDateTime(pingResult.timestampMs, formattingLocale)}
                </dd>
              </dl>
            )}

            {formattedPingError && (
              <dl
                role="alert"
                className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs"
              >
                <dt className="text-muted-foreground">{t('ipc.fields.errorCode')}</dt>
                <dd className="font-mono text-destructive-foreground">{formattedPingError.code}</dd>
                <dt className="text-muted-foreground">{t('ipc.fields.errorMessage')}</dt>
                <dd className="break-all text-destructive-foreground">
                  {formattedPingError.message}
                </dd>
              </dl>
            )}
          </CardPanel>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Info className="size-4 text-muted-foreground" aria-hidden="true" />
                {t('ipc.infoTitle')}
              </CardTitle>
              {renderStatusBadge(infoStatus)}
            </div>
            <CardDescription>
              <code>get_runtime_info()</code>
            </CardDescription>
          </CardHeader>
          <CardPanel className="space-y-3">
            {runtimeInfo && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg border bg-muted p-3 text-xs">
                <dt className="text-muted-foreground">{t('ipc.fields.appName')}</dt>
                <dd className="font-mono">{runtimeInfo.appName}</dd>
                <dt className="text-muted-foreground">{t('ipc.fields.appVersion')}</dt>
                <dd className="font-mono">{runtimeInfo.appVersion}</dd>
                <dt className="text-muted-foreground">{t('ipc.fields.tauriVersion')}</dt>
                <dd className="font-mono">{runtimeInfo.tauriVersion}</dd>
                <dt className="text-muted-foreground">{t('ipc.fields.os')}</dt>
                <dd className="font-mono">{runtimeInfo.os}</dd>
                <dt className="text-muted-foreground">{t('ipc.fields.arch')}</dt>
                <dd className="font-mono">{runtimeInfo.arch}</dd>
              </dl>
            )}

            {formattedInfoError && (
              <dl
                role="alert"
                className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs"
              >
                <dt className="text-muted-foreground">{t('ipc.fields.errorCode')}</dt>
                <dd className="font-mono text-destructive-foreground">{formattedInfoError.code}</dd>
                <dt className="text-muted-foreground">{t('ipc.fields.errorMessage')}</dt>
                <dd className="break-all text-destructive-foreground">
                  {formattedInfoError.message}
                </dd>
              </dl>
            )}
          </CardPanel>
          <CardFooter>
            <Button
              size="sm"
              variant="outline"
              loading={infoStatus === 'loading'}
              onClick={() => void handleFetchRuntimeInfo()}
            >
              <RefreshCw aria-hidden="true" />
              {t('ipc.infoAction')}
            </Button>
          </CardFooter>
        </Card>
      </div>
    </section>
  );
}
