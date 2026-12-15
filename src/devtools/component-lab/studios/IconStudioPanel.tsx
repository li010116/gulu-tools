import { Sparkles } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { IconSystemSection } from '@/app/pages/design-system/IconSystemSection';
import { Badge } from '@/components/ui/badge';
import { CopyButton } from '@/components/ui/button-extras';
import { Panel } from '@/components/ui/panel';
import { useMotionPreference } from '@/design-system/motion';

interface IconStudioPanelProps {
  readonly portalContainer: HTMLElement | null;
}

const ICON_SNIPPET = `import { Icon, AnimatedIcon, StatusIcon, GlassIcon } from '@/components/icons';
import { Settings, RefreshCw } from 'lucide-react';

<Icon icon={Settings} size="md" />
<AnimatedIcon icon={RefreshCw} trigger="hover" />
<StatusIcon status="connected" size="sm" />
<GlassIcon name="ports" size={28} />`;

export function IconStudioPanel({ portalContainer }: IconStudioPanelProps): ReactElement {
  const { t } = useTranslation(['componentLab']);
  const motionPref = useMotionPreference();

  return (
    <div className="space-y-(--dt-space-section)">
      <Panel className="p-(--dt-space-panel)">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" aria-hidden="true" />
              <h3 className="font-semibold text-(--dt-font-size-section) text-foreground">
                {t('componentLab:icons.bannerTitle')}
              </h3>
              <Badge variant={motionPref.reducedMotion ? 'warning' : 'outline'}>
                {motionPref.reducedMotion
                  ? t('componentLab:icons.reducedActive')
                  : t('componentLab:icons.motionActive')}
              </Badge>
            </div>
            <p className="text-muted-foreground text-(--dt-font-size-secondary)">
              {t('componentLab:icons.bannerDescription')}
            </p>
          </div>
          <CopyButton value={ICON_SNIPPET} size="sm">
            {t('componentLab:actions.copySnippet')}
          </CopyButton>
        </div>
      </Panel>

      <IconSystemSection portalContainer={portalContainer} />
    </div>
  );
}
