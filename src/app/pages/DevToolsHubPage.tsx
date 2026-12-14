import { AppWindow, FlaskConical, Keyboard, Palette, Terminal } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/desktop';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs';
import { IpcVerifyPage } from './IpcVerifyPage';
import { DesignSystemPreviewPage } from './design-system/DesignSystemPreviewPage';
import { DesktopIntegrationSection } from './devtools/DesktopIntegrationSection';
import { WindowManagerPreviewSection } from './devtools/WindowManagerPreviewSection';

/**
 * Unified developer workbench (`/devtools`) gathering Window Management Preview,
 * Design System / Material Studio / Motion / Icons, and IPC bridge verification.
 */
export function DevToolsHubPage(): ReactElement {
  const { t } = useTranslation(['navigation', 'common']);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        breadcrumbs={[{ label: t('common:app.name') }, { label: t('navigation:routes.devtools') }]}
        description={t('navigation:descriptions.devtools')}
        icon={FlaskConical}
        statusSlot={<Badge variant="info">{t('navigation:devtoolsPage.devBadge')}</Badge>}
        title={t('navigation:routes.devtools')}
      />

      <div className="p-(--dt-space-page)">
        <Tabs defaultValue="windows">
          <TabsList className="mb-(--dt-space-section)">
            <TabsTab value="windows">
              <AppWindow className="size-3.5" />
              {t('navigation:devtoolsPage.tabs.windows')}
            </TabsTab>
            <TabsTab value="designSystem">
              <Palette className="size-3.5" />
              {t('navigation:devtoolsPage.tabs.designSystem')}
            </TabsTab>
            <TabsTab value="ipc">
              <Terminal className="size-3.5" />
              {t('navigation:devtoolsPage.tabs.ipc')}
            </TabsTab>
            <TabsTab value="desktopIntegration">
              <Keyboard className="size-3.5" />
              {t('navigation:devtoolsPage.tabs.desktopIntegration')}
            </TabsTab>
          </TabsList>

          <TabsPanel value="windows">
            <WindowManagerPreviewSection />
          </TabsPanel>

          <TabsPanel value="designSystem">
            <DesignSystemPreviewPage />
          </TabsPanel>

          <TabsPanel value="ipc">
            <IpcVerifyPage />
          </TabsPanel>

          <TabsPanel value="desktopIntegration">
            <DesktopIntegrationSection />
          </TabsPanel>
        </Tabs>
      </div>
    </div>
  );
}
