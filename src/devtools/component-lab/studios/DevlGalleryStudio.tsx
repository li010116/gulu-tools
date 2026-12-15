import { ExternalLink, Layers } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyValueList } from '@/components/data-display';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import { DEVL_GALLERY_ITEMS } from '../registry/componentRegistry';
import { useComponentLabStore } from '../stores/useComponentLabStore';

export function DevlGalleryStudio(): ReactElement {
  const { t } = useTranslation('componentLab');
  const installed = DEVL_GALLERY_ITEMS.filter((item) => item.installed);
  const candidates = DEVL_GALLERY_ITEMS.filter((item) => !item.installed);

  return (
    <div className="space-y-(--dt-space-section)">
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-(--dt-font-size-section)">
            <Layers aria-hidden="true" className="size-4 text-(--dt-brand-primary)" />
            <span>{t('devlGallery.installedTitle')}</span>
          </div>
          <Badge size="sm" variant="success">
            {installed.length} {t('devlGallery.installedBadge')}
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {installed.map((item) => (
            <Panel key={item.id} className="flex flex-col justify-between gap-3 p-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-(--dt-font-size-body)">{item.name}</span>
                    <Badge size="sm" variant="outline">
                      {item.license}
                    </Badge>
                  </div>
                  <a
                    className="inline-flex items-center gap-1 text-xs text-(--dt-brand-primary) hover:underline"
                    href={item.officialUrl}
                    rel="noreferrer"
                    target="_blank"
                  >
                    devl.dev
                    <ExternalLink aria-hidden="true" className="size-3" />
                  </a>
                </div>

                <p className="text-(--dt-font-size-caption) text-muted-foreground">
                  {item.purpose}
                </p>

                <KeyValueList
                  items={[
                    { key: t('devlGallery.source'), value: item.sourcePath, mono: true },
                    { key: t('devlGallery.adapters'), value: item.adaptersDone },
                    {
                      key: t('devlGallery.dependencies'),
                      value: item.dependencies.join(', '),
                      mono: true,
                    },
                    { key: t('devlGallery.limitations'), value: item.limitations },
                    { key: t('devlGallery.usedIn'), value: item.usedInModules.join(', ') },
                  ]}
                  layout="stacked"
                />
              </div>

              {item.labComponentId ? (
                <div className="flex justify-end">
                  <Button
                    size="xs"
                    variant="default"
                    onClick={() =>
                      useComponentLabStore.getState().selectComponent(item.labComponentId!)
                    }
                  >
                    {t('devlGallery.openInCanvas')}
                  </Button>
                </div>
              ) : null}
            </Panel>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-(--dt-font-size-section)">
            {t('devlGallery.candidatesTitle')}
          </span>
          <Badge size="sm" variant="secondary">
            {candidates.length} {t('devlGallery.notInstalledBadge')}
          </Badge>
        </div>
        <p className="text-(--dt-font-size-caption) text-muted-foreground">
          {t('devlGallery.candidatesDesc')}
        </p>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {candidates.map((item) => (
            <Panel key={item.id} className="space-y-2 p-3 opacity-85">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-(--dt-font-size-body)">{item.name}</span>
                <Badge size="sm" variant="secondary">
                  {t('devlGallery.notInstalledBadge')}
                </Badge>
              </div>
              <p className="text-(--dt-font-size-caption) text-muted-foreground">{item.purpose}</p>
              <div className="font-mono text-[11px] text-muted-foreground">{item.installCmd}</div>
            </Panel>
          ))}
        </div>
      </section>
    </div>
  );
}
