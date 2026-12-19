import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Edit2, ExternalLink, Plus, Power, Send, Trash2 } from 'lucide-react';
import { navigateToModule } from '@/app/navigation';
import { Icon } from '@/components/icons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import { SearchInput } from '@/components/ui/input-extras';
import { Panel } from '@/components/ui/panel';
import { Switch } from '@/components/ui/switch';
import { toastManager } from '@/components/ui/toast';
import type { ProxyConfigDto, VisitorConfigDto } from '@/shared/ipc';
import { ProxyHealthIndicator, ProxyTypeBadge } from '../components/FrpStatusBadges';
import { ProxyEditorDialog } from '../components/ProxyEditorDialog';
import { VisitorEditorDialog } from '../components/VisitorEditorDialog';
import { useFrpStore } from '../stores/useFrpStore';
import { formatFrpBytes, formatFrpErrorMessage } from '../utils/frpFormatters';

export function ProxiesVisitorsView(): ReactElement {
  const { t } = useTranslation(['frp', 'api']);
  const navigate = useNavigate();

  const profiles = useFrpStore((s) => s.profiles);
  const selectedProfileId = useFrpStore((s) => s.selectedProfileId);
  const credentials = useFrpStore((s) => s.credentials);
  const runtimes = useFrpStore((s) => s.runtimes);

  const saveProfile = useFrpStore((s) => s.saveProfile);
  const saveCredential = useFrpStore((s) => s.saveCredential);
  const pickDirectory = useFrpStore((s) => s.pickDirectory);

  const activeProfile = profiles.find((p) => p.id === selectedProfileId) ?? profiles[0] ?? null;
  const runtime = activeProfile
    ? runtimes.find((r) => r.profileId === activeProfile.id)
    : undefined;

  const [search, setSearch] = useState('');
  const [proxyEditorOpen, setProxyEditorOpen] = useState(false);
  const [editingProxy, setEditingProxy] = useState<ProxyConfigDto | null>(null);
  const [visitorEditorOpen, setVisitorEditorOpen] = useState(false);
  const [editingVisitor, setEditingVisitor] = useState<VisitorConfigDto | null>(null);
  const [deleteProxyTarget, setDeleteProxyTarget] = useState<ProxyConfigDto | null>(null);

  const proxies = useMemo(() => {
    const list = activeProfile?.proxies ?? [];
    const q = search.trim().toLowerCase();
    return q
      ? list.filter(
          (px) =>
            px.name.toLowerCase().includes(q) ||
            px.proxyType.toLowerCase().includes(q) ||
            String(px.localPort ?? '').includes(q) ||
            String(px.remotePort ?? '').includes(q),
        )
      : list;
  }, [activeProfile, search]);

  const visitors = activeProfile?.visitors ?? [];

  if (!activeProfile) {
    return (
      <Alert variant="info">
        <AlertDescription>{t('proxies.selectProfileFirst')}</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-60">
            <SearchInput
              value={search}
              onValueChange={setSearch}
              placeholder={t('proxies.searchPlaceholder')}
            />
          </div>
          <Badge variant="outline">{activeProfile.name}</Badge>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setEditingVisitor(null);
              setVisitorEditorOpen(true);
            }}
          >
            <Plus className="size-3.5" />
            {t('visitors.actions.add')}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditingProxy(null);
              setProxyEditorOpen(true);
            }}
          >
            <Plus className="size-3.5" />
            {t('proxies.actions.add')}
          </Button>
        </div>
      </div>

      <Panel title={`${t('proxies.sectionTitle')} (${proxies.length})`} flush>
        <div className="divide-y divide-[var(--dt-border-subtle)] px-4 py-1">
          {proxies.length === 0 ? (
            <div className="py-6 text-center text-xs text-[var(--dt-text-muted)]">
              {t('proxies.empty')}
            </div>
          ) : (
            proxies.map((px) => {
              const live = runtime?.proxies.find((r) => r.name === px.name);
              return (
                <div
                  key={px.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Switch
                        checked={px.enabled}
                        onCheckedChange={(enabled) =>
                          void saveProfile(
                            {
                              ...activeProfile,
                              proxies: activeProfile.proxies.map((item) =>
                                item.id === px.id ? { ...item, enabled } : item,
                              ),
                            },
                            `${enabled ? 'Enable' : 'Disable'} proxy ${px.name}`,
                          )
                        }
                      />
                      <span className="text-xs font-semibold text-[var(--dt-text-primary)]">
                        {px.name}
                      </span>
                      <ProxyTypeBadge type={px.proxyType} />
                      {px.plugin && px.plugin.pluginType !== 'none' ? (
                        <Badge variant="secondary" className="text-[10px]">
                          plugin:{px.plugin.pluginType}
                        </Badge>
                      ) : null}
                      {live ? <ProxyHealthIndicator health={live.health} /> : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[var(--dt-text-muted)]">
                      <span>
                        local: {px.localIp}:{px.localPort ?? 'plugin'}
                      </span>
                      {px.remotePort ? <span>remote: :{px.remotePort}</span> : null}
                      {px.customDomains.length > 0 ? (
                        <span>domains: {px.customDomains.join(', ')}</span>
                      ) : null}
                      {live?.todayTrafficInBytes != null ? (
                        <span>
                          ↓ {formatFrpBytes(live.todayTrafficInBytes)} / ↑{' '}
                          {formatFrpBytes(live.todayTrafficOutBytes ?? 0)}
                        </span>
                      ) : null}
                    </div>
                    {live?.err ? (
                      <div className="font-mono text-[11px] text-[var(--dt-status-error-fg)]">
                        {live.err}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(px.proxyType === 'http' || px.proxyType === 'https') &&
                      px.customDomains[0] && (
                        <Button
                          size="xs"
                          variant="outline"
                          title={t('api:openForPort')}
                          onClick={() =>
                            navigateToModule(navigate, 'api', {
                              host: px.customDomains[0],
                              localPort: px.proxyType === 'https' ? 443 : 80,
                              scheme: px.proxyType,
                            })
                          }
                        >
                          <Icon icon={Send} size={14} />
                          {t('api:openForPort')}
                        </Button>
                      )}
                    {px.localPort ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() =>
                          navigateToModule(navigate, 'process', { port: px.localPort ?? undefined })
                        }
                        title={t('proxies.checkPortInProcess')}
                      >
                        <ExternalLink className="size-3.5" />:{px.localPort}
                      </Button>
                    ) : null}
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        setEditingProxy(px);
                        setProxyEditorOpen(true);
                      }}
                    >
                      <Edit2 className="size-3" />
                      {t('actions.edit')}
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => setDeleteProxyTarget(px)}>
                      <Trash2 className="size-3.5 text-[var(--dt-status-error-fg)]" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Panel>

      <Panel title={`${t('visitors.sectionTitle')} (${visitors.length})`} flush>
        <div className="divide-y divide-[var(--dt-border-subtle)] px-4 py-1">
          {visitors.length === 0 ? (
            <div className="py-6 text-center text-xs text-[var(--dt-text-muted)]">
              {t('visitors.empty')}
            </div>
          ) : (
            visitors.map((vis) => (
              <div
                key={vis.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Switch
                      checked={vis.enabled}
                      onCheckedChange={(enabled) =>
                        void saveProfile(
                          {
                            ...activeProfile,
                            visitors: activeProfile.visitors.map((v) =>
                              v.id === vis.id ? { ...v, enabled } : v,
                            ),
                          },
                          `${enabled ? 'Enable' : 'Disable'} visitor ${vis.name}`,
                        )
                      }
                    />
                    <span className="text-xs font-semibold">{vis.name}</span>
                    <ProxyTypeBadge type={vis.visitorType} />
                    <Badge variant="outline" className="font-mono text-[10px]">
                      <Power className="mr-1 size-2.5" />
                      {vis.bindAddr}:{vis.bindPort} → {vis.serverName}
                    </Badge>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      setEditingVisitor(vis);
                      setVisitorEditorOpen(true);
                    }}
                  >
                    <Edit2 className="size-3" />
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() =>
                      void saveProfile(
                        {
                          ...activeProfile,
                          visitors: activeProfile.visitors.filter((v) => v.id !== vis.id),
                        },
                        `Delete visitor ${vis.name}`,
                      )
                    }
                  >
                    <Trash2 className="size-3.5 text-[var(--dt-status-error-fg)]" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Panel>

      <ProxyEditorDialog
        open={proxyEditorOpen}
        onOpenChange={setProxyEditorOpen}
        initial={editingProxy}
        credentials={credentials}
        onPickDirectory={pickDirectory}
        onSaveCredential={saveCredential}
        onSave={async (px) => {
          try {
            const exists = activeProfile.proxies.some((item) => item.id === px.id);
            const nextProxies = exists
              ? activeProfile.proxies.map((item) => (item.id === px.id ? px : item))
              : [...activeProfile.proxies, px];
            await saveProfile(
              { ...activeProfile, proxies: nextProxies },
              `${exists ? 'Updated' : 'Added'} proxy ${px.name}`,
            );
          } catch (err) {
            toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
          }
        }}
      />

      <VisitorEditorDialog
        open={visitorEditorOpen}
        onOpenChange={setVisitorEditorOpen}
        initial={editingVisitor}
        credentials={credentials}
        onSaveCredential={saveCredential}
        onSave={async (vis) => {
          try {
            const exists = activeProfile.visitors.some((item) => item.id === vis.id);
            const nextVisitors = exists
              ? activeProfile.visitors.map((item) => (item.id === vis.id ? vis : item))
              : [...activeProfile.visitors, vis];
            await saveProfile(
              { ...activeProfile, visitors: nextVisitors },
              `${exists ? 'Updated' : 'Added'} visitor ${vis.name}`,
            );
          } catch (err) {
            toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
          }
        }}
      />

      <DangerDialog
        open={deleteProxyTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteProxyTarget(null);
        }}
        title={t('proxies.deleteConfirmTitle')}
        description={t('proxies.deleteConfirmDesc', { name: deleteProxyTarget?.name ?? '' })}
        confirmLabel={t('actions.delete')}
        onConfirm={async () => {
          if (!deleteProxyTarget) return;
          await saveProfile(
            {
              ...activeProfile,
              proxies: activeProfile.proxies.filter((item) => item.id !== deleteProxyTarget.id),
            },
            `Deleted proxy ${deleteProxyTarget.name}`,
          );
          setDeleteProxyTarget(null);
        }}
      />
    </div>
  );
}
