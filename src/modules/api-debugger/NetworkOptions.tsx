import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileKey2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { ErrorState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { SearchInput } from '@/components/ui/input-extras';
import { Icon } from '@/components/icons';
import { formatDateTime } from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';
import { apiDebugger, type ApiCookie, type ApiNetworkOptions } from '@/shared/ipc/apiDebugger';
import { ApiSelect } from './RequestFields';

export function NetworkOptions({
  value,
  onChange,
}: {
  value: ApiNetworkOptions;
  onChange: (network: ApiNetworkOptions) => void;
}) {
  const { t } = useTranslation('api');
  const [error, setError] = useState<unknown>();
  const [picking, setPicking] = useState(false);
  const patch = (next: Partial<ApiNetworkOptions>) => onChange({ ...value, ...next });
  return (
    <div className="grid max-w-3xl gap-3 pt-2 sm:grid-cols-2">
      <label className="grid gap-1">
        {t('proxy')}
        <ApiSelect
          data-api-fix="proxy"
          value={value.proxy}
          onChange={(event) => patch({ proxy: event.target.value as ApiNetworkOptions['proxy'] })}
        >
          {(['system', 'direct', 'custom'] as const).map((key) => (
            <option key={key} value={key}>
              {t(`proxyModes.${key}`)}
            </option>
          ))}
        </ApiSelect>
      </label>
      <label className="grid gap-1">
        {t('connectTimeout')}
        <Input
          data-api-fix="connectTimeout"
          type="number"
          value={value.connectTimeoutMs}
          min={100}
          max={120_000}
          onChange={(event) =>
            patch({
              connectTimeoutMs: Math.trunc(
                Math.max(0, Math.min(120_000, Number(event.target.value))),
              ),
            })
          }
        />
      </label>
      {value.proxy === 'custom' && (
        <>
          <label className="grid gap-1">
            {t('proxyUrl')}
            <Input
              value={value.proxyUrl}
              onChange={(event) => patch({ proxyUrl: event.target.value })}
              placeholder="http://127.0.0.1:8080"
            />
          </label>
          <label className="grid gap-1">
            {t('proxyUsername')}
            <Input
              value={value.proxyUser}
              onChange={(event) => patch({ proxyUser: event.target.value })}
            />
          </label>
          <label className="grid gap-1">
            {t('proxySecret')}
            <Input
              value={value.proxySecret}
              onChange={(event) => patch({ proxySecret: event.target.value })}
              placeholder="{{proxyPassword}}"
            />
          </label>
        </>
      )}
      {(['ca', 'identity'] as const).map((key) => (
        <div key={key} className="space-y-1">
          <p>{t(key === 'ca' ? 'customCa' : 'clientCertificate')}</p>
          <div className="flex items-center gap-1">
            <Button
              data-api-fix={key === 'ca' ? 'customCa' : undefined}
              size="sm"
              variant="outline"
              disabled={picking}
              onClick={() => {
                setPicking(true);
                setError(undefined);
                void apiDebugger
                  .upload(crypto.randomUUID(), t(key === 'ca' ? 'customCa' : 'clientCertificate'))
                  .then((attachment) => {
                    if (attachment) patch({ [key]: attachment });
                  }, setError)
                  .finally(() => setPicking(false));
              }}
            >
              <Icon icon={FileKey2} />
              {t('chooseFile')}
            </Button>
            {value[key] && (
              <>
                <span className="min-w-0 truncate font-mono">{value[key].name}</span>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={t('remove')}
                  title={t('remove')}
                  onClick={() => patch({ [key]: null })}
                >
                  <Icon icon={Trash2} />
                </Button>
              </>
            )}
          </div>
        </div>
      ))}
      {value.identity && (
        <label className="grid gap-1">
          {t('certificateSecret')}
          <Input
            value={value.identitySecret}
            onChange={(event) => patch({ identitySecret: event.target.value })}
            placeholder="{{certificatePassword}}"
          />
        </label>
      )}
      {error !== undefined && (
        <div className="sm:col-span-2">
          <ErrorState error={error} />
        </div>
      )}
    </div>
  );
}

export function CookieManager({
  close,
  suggestedUrl,
}: {
  close: () => void;
  suggestedUrl?: string;
}) {
  const { t } = useTranslation('api');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const [cookies, setCookies] = useState<ApiCookie[]>([]);
  const [url, setUrl] = useState(suggestedUrl ?? '');
  const [raw, setRaw] = useState('');
  const [filter, setFilter] = useState('');
  const [clear, setClear] = useState(false);
  const [error, setError] = useState<unknown>();
  const [loaded, setLoaded] = useState(false);
  const refresh = () => {
    setError(undefined);
    void apiDebugger.cookies().then((list) => {
      setCookies(list);
      setLoaded(true);
    }, setError);
  };
  const list = cookies.filter((item) =>
    `${item.domain} ${item.name}`.toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="w-[min(94vw,56rem)] max-w-none">
        <DialogHeader>
          <DialogTitle>{t('cookieManager')}</DialogTitle>
        </DialogHeader>
        <p className="text-muted-foreground">{t('cookieHint')}</p>
        <div className="flex gap-1">
          <SearchInput
            className="flex-1"
            value={filter}
            onValueChange={setFilter}
            aria-label={t('filterCookies')}
            placeholder={t('filterCookies')}
          />
          <Button size="sm" variant="outline" onClick={refresh}>
            <Icon icon={RefreshCw} />
            {t('refresh')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!cookies.length}
            onClick={() => setClear(true)}
          >
            {t('clearCookies')}
          </Button>
        </div>
        <div className="max-h-64 overflow-auto">
          {loaded && list.length === 0 && <p>{t('noCookies')}</p>}
          {list.map((cookie) => (
            <div
              className="api-saved-row"
              key={`${cookie.originHost}/${cookie.domain}/${cookie.path}/${cookie.name}`}
            >
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => {
                  setUrl(
                    `${cookie.secure ? 'https' : 'http'}://${cookie.originHost}${cookie.path}`,
                  );
                  setRaw(
                    `${cookie.name}=; Path=${cookie.path}${cookie.hostOnly ? '' : `; Domain=${cookie.domain}`}${cookie.secure ? '; Secure' : ''}${cookie.httpOnly ? '; HttpOnly' : ''}${cookie.sameSite ? `; SameSite=${cookie.sameSite}` : ''}${cookie.expiresAt ? `; Expires=${new Date(cookie.expiresAt).toUTCString()}` : ''}`,
                  );
                }}
              >
                <span className="block truncate font-mono">
                  {cookie.name} · {cookie.domain}
                  {cookie.path}
                </span>
                <span className="text-muted-foreground">
                  {[
                    cookie.secure ? 'Secure' : '',
                    cookie.httpOnly ? 'HttpOnly' : '',
                    cookie.sameSite,
                    cookie.expiresAt ? formatDateTime(cookie.expiresAt, locale) : t('session'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </button>
              <Button
                size="icon-xs"
                variant="ghost"
                title={t('remove')}
                aria-label={t('remove')}
                onClick={() => void apiDebugger.removeCookie(cookie).then(refresh, setError)}
              >
                <Icon icon={Trash2} />
              </Button>
            </div>
          ))}
        </div>
        <label className="grid gap-1">
          {t('cookieOrigin')}
          <Input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://example.com/"
          />
        </label>
        <label className="grid gap-1">
          Set-Cookie
          <Input
            type="password"
            spellCheck={false}
            value={raw}
            onChange={(event) => setRaw(event.target.value)}
            placeholder="session=value; Path=/; Secure; HttpOnly; SameSite=Lax"
          />
        </label>
        {error !== undefined && <ErrorState error={error} />}
        <DialogFooter>
          <Button
            disabled={!url || !raw}
            onClick={() =>
              void apiDebugger.editCookie(url, raw).then(() => {
                setRaw('');
                refresh();
              }, setError)
            }
          >
            <Icon icon={Plus} />
            {t('saveCookie')}
          </Button>
        </DialogFooter>
        <DangerDialog
          open={clear}
          title={t('clearCookies')}
          onOpenChange={setClear}
          onConfirm={() => {
            setClear(false);
            void apiDebugger.removeCookie(null).then(refresh, setError);
          }}
        />
      </DialogPopup>
    </Dialog>
  );
}
