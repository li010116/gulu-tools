import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownToLine, ArrowDownLeft, ArrowUpRight, Radio } from 'lucide-react';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { SearchInput } from '@/components/ui/input-extras';
import { ErrorState } from '@/components/feedback';
import { apiDebugger, type ApiWsMessage, type ApiWsSnapshot } from '@/shared/ipc/apiDebugger';
import { formatTime } from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';
import { ApiSelect } from './RequestFields';
import { useApiCopy } from './useApiCopy';
import { makeExecution, useApiWorkspace } from './useApiWorkspace';

export function WebSocketPanel({ id, canConnect }: { id: string; canConnect: boolean }) {
  const { t } = useTranslation('api');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const [status, setStatus] = useState<ApiWsSnapshot['status']>('disconnected');
  const [messages, setMessages] = useState<ApiWsMessage[]>([]);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [reconnects, setReconnects] = useState(0);
  const [filter, setFilter] = useState('');
  const [direction, setDirection] = useState('all');
  const draft = useApiWorkspace((state) => state.sessions[id]?.ws);
  const kind = draft?.kind ?? 'text';
  const body = draft?.body ?? '';
  const updateSession = useApiWorkspace((state) => state.updateSession);
  const latest = useRef(0);
  const [generation, setGeneration] = useState(0);
  const clipboard = useApiCopy();
  const connected = status === 'connected';
  const active = connected || status === 'connecting' || status === 'reconnecting';
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const snapshot = await apiDebugger.wsSnapshot(id, latest.current);
        if (!live) return;
        setStatus(snapshot.status);
        if (snapshot.messages.length) {
          latest.current = snapshot.messages.at(-1)!.sequence;
          setMessages((items) => [...items, ...snapshot.messages].slice(-250));
        }
        if (
          snapshot.messages.length === 40 ||
          ['connecting', 'connected', 'reconnecting'].includes(snapshot.status)
        ) {
          timer = setTimeout(() => void poll(), 180);
        }
      } catch {
        /* A tab has no native session until the first connection. */
      }
    };
    void poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [generation, id]);
  const connect = () => {
    const execution = makeExecution(useApiWorkspace.getState(), id);
    if (!execution) return;
    setBusy(true);
    setError(undefined);
    void apiDebugger
      .connectWs(id, execution, reconnects)
      .then(() => {
        latest.current = 0;
        setMessages([]);
        setStatus('connecting');
        setGeneration((old) => old + 1);
      }, setError)
      .finally(() => setBusy(false));
  };
  const action = async (kind: string, text?: string) => {
    setError(undefined);
    try {
      await apiDebugger.wsAction(id, kind, text);
      return true;
    } catch (error) {
      setError(error);
      return false;
    }
  };
  const visible = messages.filter(
    (message) =>
      (direction === 'all' || message.outgoing === (direction === 'sent')) &&
      message.data.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden" aria-label="WebSocket">
      <div className="api-pane-heading">
        <Icon icon={Radio} />
        <h2 className="font-semibold">WebSocket</h2>
        <span className="text-muted-foreground" role="status">
          {t(`wsStatus.${status}`)}
        </span>
        <Button
          size="sm"
          id="api-ws-toggle"
          className="ms-auto"
          variant={active ? 'outline' : 'default'}
          loading={busy}
          disabled={!active && !canConnect}
          onClick={
            active
              ? () => {
                  void action('disconnect');
                }
              : connect
          }
        >
          {t(active ? 'disconnect' : 'connect')}
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto p-(--dt-space-panel)">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1">
            {t('reconnects')}
            <Input
              size="sm"
              type="number"
              min={0}
              max={5}
              className="w-16"
              value={reconnects}
              disabled={active}
              onChange={(event) =>
                setReconnects(Math.trunc(Math.max(0, Math.min(5, Number(event.target.value)))))
              }
            />
          </label>
          <SearchInput
            value={filter}
            onValueChange={setFilter}
            className="min-w-20 flex-1"
            aria-label={t('searchMessages')}
            placeholder={t('searchMessages')}
          />
          <ApiSelect
            aria-label={t('direction')}
            value={direction}
            onChange={(event) => setDirection(event.target.value)}
          >
            <option value="all">{t('allMessages')}</option>
            <option value="sent">{t('sent')}</option>
            <option value="received">{t('received')}</option>
          </ApiSelect>
          <Button
            size="xs"
            variant="ghost"
            disabled={!messages.length}
            onClick={() =>
              void action('clear').then((ok) => {
                if (ok) setMessages([]);
              })
            }
          >
            {t('clearMessages')}
          </Button>
          <Button
            size="icon-xs"
            variant="outline"
            aria-label={t('exportMessages')}
            title={t('exportMessages')}
            disabled={!messages.length}
            onClick={() =>
              void apiDebugger
                .file(t('exportMessages'), JSON.stringify(visible, null, 2))
                .catch(setError)
            }
          >
            <Icon icon={ArrowDownToLine} />
          </Button>
        </div>
        {(error !== undefined || clipboard.error !== undefined) && (
          <ErrorState error={error ?? clipboard.error} />
        )}
        <div className="min-h-24 flex-1 overflow-auto rounded-md border bg-background">
          {visible.map((message) => (
            <div className="border-b p-2" key={message.sequence}>
              <div className="flex items-center gap-2 text-(--dt-font-size-caption) text-muted-foreground">
                <Icon icon={message.outgoing ? ArrowUpRight : ArrowDownLeft} size={14} />
                {t(message.outgoing ? 'sent' : 'received')} · {message.kind} ·{' '}
                {formatTime(message.receivedAt, locale)}
                <Button
                  className="ms-auto"
                  size="xs"
                  variant="ghost"
                  onClick={() => clipboard.copy(message.data)}
                >
                  {t('copyValue')}
                </Button>
              </div>
              <pre className="whitespace-pre-wrap break-all font-mono">{message.data}</pre>
            </div>
          ))}
        </div>
        <div className="flex items-start gap-2">
          <ApiSelect
            aria-label={t('messageType')}
            value={kind}
            onChange={(event) => updateSession(id, { ws: { kind: event.target.value, body } })}
          >
            {['text', 'json', 'binary', 'ping', 'pong'].map((value) => (
              <option key={value} value={value}>
                {value === 'binary' ? 'Base64' : value.toUpperCase()}
              </option>
            ))}
          </ApiSelect>
          <Textarea
            value={body}
            onChange={(event) => updateSession(id, { ws: { kind, body: event.target.value } })}
            rows={2}
            placeholder={t('messageBody')}
            aria-label={t('messageBody')}
            className="min-w-0 flex-1 font-mono"
          />
          <Button
            size="sm"
            disabled={!connected}
            onClick={() =>
              void action(kind, body).then((ok) => {
                if (ok && useApiWorkspace.getState().sessions[id]?.ws === draft)
                  updateSession(id, { ws: { kind, body: '' } });
              })
            }
          >
            {t('send')}
          </Button>
        </div>
      </div>
    </section>
  );
}
