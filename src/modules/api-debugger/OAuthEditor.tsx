import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { ErrorState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Icon } from '@/components/icons';
import { formatDateTime } from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';
import { apiDebugger, type ApiRequest, type ApiOAuthConfig } from '@/shared/ipc/apiDebugger';
import { newField } from './requestModel';
import { useApiWorkspace } from './useApiWorkspace';

const OAUTH_FIELDS = ['authorizationUrl', 'tokenUrl', 'clientId', 'scope'] as const;

export function OAuthEditor({
  id,
  request,
  change,
}: {
  id: string;
  request: ApiRequest;
  change: (config: ApiOAuthConfig) => void;
}) {
  const { t } = useTranslation('api');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [refreshable, setRefreshable] = useState<boolean>();
  const config = request.auth.oauth;
  const run = (refresh: boolean) => {
    const key = request.auth.reference.match(/^\{\{([^{}]+)\}\}$/)?.[1]?.trim();
    const current = key && request.variables.find((row) => row.key === key && row.sensitive);
    const name = current ? current.key : `oauthAccessToken_${crypto.randomUUID().slice(0, 8)}`;
    const credentialId = current ? current.value : crypto.randomUUID();
    setBusy(true);
    setFailure(undefined);
    void apiDebugger
      .oauth(config, credentialId, refresh, t('oauthComplete'))
      .then((result) => {
        setRefreshable(result.refreshable);
        const store = useApiWorkspace.getState();
        const tab = store.data?.tabs.find((tab) => tab.id === id);
        if (!tab) return;
        const { request } = tab;
        store.edit(id, {
          ...request,
          auth: {
            ...request.auth,
            kind: 'oauth',
            reference: `{{${name}}}`,
            oauth: { ...config, expiresAt: result.expiresAt },
          },
          variables: [
            ...request.variables.filter((row) => row.key !== name),
            { ...newField(name, credentialId), sensitive: true },
          ],
        });
        void store.flush();
      }, setFailure)
      .finally(() => setBusy(false));
  };
  return (
    <div className="grid max-w-xl gap-3 border-t border-border pt-3 sm:grid-cols-2">
      {OAUTH_FIELDS.map((key) => (
        <label key={key} className="grid gap-1">
          {t(`oauthFields.${key}`)}
          <Input
            value={config[key]}
            disabled={busy}
            onChange={(event) => change({ ...config, [key]: event.target.value })}
            spellCheck={false}
          />
        </label>
      ))}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button
          size="sm"
          loading={busy}
          disabled={!config.authorizationUrl || !config.tokenUrl || !config.clientId}
          onClick={() => run(false)}
        >
          <Icon icon={ExternalLink} />
          {t('authorize')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !request.auth.reference || !config.tokenUrl || refreshable === false}
          onClick={() => run(true)}
        >
          <Icon icon={RefreshCw} />
          {t('refreshToken')}
        </Button>
        {busy && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void apiDebugger.cancelOAuth().catch(setFailure)}
          >
            {t('cancel')}
          </Button>
        )}
      </div>
      {config.expiresAt && (
        <p className="text-muted-foreground sm:col-span-2">
          {t('expiresAt', { time: formatDateTime(config.expiresAt, locale) })}
        </p>
      )}
      <p className="text-muted-foreground sm:col-span-2">{t('oauthHint')}</p>
      {failure !== undefined && (
        <div className="sm:col-span-2">
          <ErrorState error={failure} />
        </div>
      )}
    </div>
  );
}
