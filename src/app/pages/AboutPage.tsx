import { Info, Monitor, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/desktop';
import { Badge } from '@/components/ui/badge';
import { Panel } from '@/components/ui/panel';
import { invokeGetRuntimeInfo, isTauriRuntime, type RuntimeInfoDto } from '@/shared/ipc';
import { useWindowStore } from '@/stores';

export function AboutPage(): ReactElement {
  const { t } = useTranslation(['navigation', 'common']);
  const monitors = useWindowStore((s) => s.monitors);
  const windows = useWindowStore((s) => s.windows);
  const nativeSupport = useWindowStore((s) => s.nativeMaterialSupport);
  const [runtimeInfo, setRuntimeInfo] = useState<RuntimeInfoDto | null>(null);

  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    void invokeGetRuntimeInfo()
      .then(setRuntimeInfo)
      .catch(() => {
        // Ignore if unavailable outside desktop runtime.
      });
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        breadcrumbs={[{ label: t('common:app.name') }, { label: t('navigation:routes.about') }]}
        description={t('navigation:descriptions.about')}
        icon={Info}
        statusSlot={<Badge variant="info">v{runtimeInfo?.appVersion ?? '0.1.0'}</Badge>}
        title={t('navigation:routes.about')}
      />

      <div className="grid grid-cols-1 gap-(--dt-space-panel) p-(--dt-space-page) lg:grid-cols-2">
        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="size-4 text-primary" />
              <span>{t('navigation:aboutPage.runtimeTitle')}</span>
            </span>
          }
        >
          <dl className="dt-tabular space-y-2 text-(--dt-font-size-caption)">
            <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
              <dt className="text-muted-foreground">{t('navigation:aboutPage.appName')}</dt>
              <dd className="font-mono text-foreground">
                {runtimeInfo?.appName ?? t('common:app.name')}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
              <dt className="text-muted-foreground">{t('navigation:aboutPage.appVersion')}</dt>
              <dd className="font-mono text-foreground">{runtimeInfo?.appVersion ?? '0.1.0'}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
              <dt className="text-muted-foreground">{t('navigation:aboutPage.tauriVersion')}</dt>
              <dd className="font-mono text-foreground">
                {runtimeInfo?.tauriVersion ?? 'Browser Preview'}
              </dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
              <dt className="text-muted-foreground">{t('navigation:aboutPage.osArch')}</dt>
              <dd className="font-mono text-foreground">
                {runtimeInfo ? `${runtimeInfo.os} (${runtimeInfo.arch})` : nativeSupport.osLabel}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{t('navigation:aboutPage.windowsBuild')}</dt>
              <dd className="font-mono text-foreground">{nativeSupport.osLabel}</dd>
            </div>
          </dl>
        </Panel>

        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <Monitor className="size-4 text-primary" />
              <span>{t('navigation:aboutPage.environmentTitle')}</span>
            </span>
          }
        >
          <dl className="dt-tabular space-y-2 text-(--dt-font-size-caption)">
            <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
              <dt className="text-muted-foreground">{t('navigation:aboutPage.monitorsCount')}</dt>
              <dd className="font-mono text-foreground">{monitors.length}</dd>
            </div>
            <div className="flex justify-between gap-4 border-b border-border/60 pb-1.5">
              <dt className="text-muted-foreground">
                {t('navigation:aboutPage.openWindowsCount')}
              </dt>
              <dd className="font-mono text-foreground">{windows.length}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{t('navigation:aboutPage.nativeBackdrop')}</dt>
              <dd className="font-mono text-foreground">{nativeSupport.activeBackdrop}</dd>
            </div>
          </dl>
        </Panel>
      </div>
    </div>
  );
}
