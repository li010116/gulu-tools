import { Layers } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Panel } from '@/components/ui/panel';
import { useMaterialPreference } from '@/design-system/materials';
import { MaterialStudio } from '@/devtools/material-studio';

interface MaterialStudioPanelProps {
  readonly portalContainer: HTMLElement | null;
}

export function MaterialStudioPanel({ portalContainer }: MaterialStudioPanelProps): ReactElement {
  const { t } = useTranslation(['componentLab']);
  const materialPref = useMaterialPreference();

  return (
    <div className="space-y-(--dt-space-section)">
      <Panel className="p-(--dt-space-panel)">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Layers className="size-4 text-primary" aria-hidden="true" />
              <h3 className="font-semibold text-(--dt-font-size-section) text-foreground">
                {t('componentLab:materials.bannerTitle')}
              </h3>
              <Badge variant="outline">
                {`${materialPref.effectiveQuality} · ${materialPref.fallbackReason}`}
              </Badge>
            </div>
            <p className="text-muted-foreground text-(--dt-font-size-secondary)">
              {t('componentLab:materials.bannerDescription')}
            </p>
          </div>
        </div>
      </Panel>

      <MaterialStudio portalContainer={portalContainer} />
    </div>
  );
}
