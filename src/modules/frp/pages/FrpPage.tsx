import { useEffect, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import {
  Activity,
  ChartNoAxesCombined,
  Download,
  FileCode2,
  FolderOpen,
  Layers,
  Route,
  Server,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTab } from '@/components/ui/tabs';
import { useSettingsStore } from '@/stores';
import { SetupWizardDialog } from '../components/SetupWizardDialog';
import {
  ensureFrpModuleSettingsRegistered,
  readFrpModuleSettings,
} from '../settings/registerFrpSettings';
import { useFrpStore } from '../stores/useFrpStore';
import { FRP_TABS, type FrpTabId } from '../types/frpTypes';
import { ConfigStudioView } from '../views/ConfigStudioView';
import { DashboardView } from '../views/DashboardView';
import { LogsDiagnosticsView } from '../views/LogsDiagnosticsView';
import { OverviewView } from '../views/OverviewView';
import { ProfilesView } from '../views/ProfilesView';
import { ProxiesVisitorsView } from '../views/ProxiesVisitorsView';
import { ServersCredentialsView } from '../views/ServersCredentialsView';
import { VersionsView } from '../views/VersionsView';

const VALID_TABS = new Set<FrpTabId>(FRP_TABS);

export function FrpPage(): ReactElement {
  const { t } = useTranslation('frp');
  const [searchParams, setSearchParams] = useSearchParams();
  const moduleSettings = useSettingsStore((s) => s.moduleSettings);

  const activeTab = useFrpStore((s) => s.activeTab);
  const setActiveTab = useFrpStore((s) => s.setActiveTab);
  const setSelectedProfileId = useFrpStore((s) => s.setSelectedProfileId);
  const wizardOpen = useFrpStore((s) => s.wizardOpen);
  const setWizardOpen = useFrpStore((s) => s.setWizardOpen);
  const error = useFrpStore((s) => s.error);
  const clearError = useFrpStore((s) => s.clearError);
  const refreshWorkspace = useFrpStore((s) => s.refreshWorkspace);
  const startEventBridge = useFrpStore((s) => s.startEventBridge);
  const openDataDir = useFrpStore((s) => s.openDataDir);

  useEffect(() => {
    ensureFrpModuleSettingsRegistered();
    const cfg = readFrpModuleSettings(moduleSettings);
    const paramTab = searchParams.get('tab') as FrpTabId | null;
    if (paramTab && VALID_TABS.has(paramTab)) {
      setActiveTab(paramTab);
    } else {
      setActiveTab(cfg.defaultTab);
    }
    const profileParam = searchParams.get('profile');
    if (profileParam) {
      setSelectedProfileId(profileParam);
    }
    if (searchParams.get('action') === 'wizard') {
      setWizardOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void refreshWorkspace();
    let dispose: (() => void) | undefined;
    void startEventBridge().then((unlisten) => {
      dispose = unlisten;
    });
    return () => {
      dispose?.();
    };
  }, [refreshWorkspace, startEventBridge]);

  const handleTabChange = (next: string) => {
    if (!VALID_TABS.has(next as FrpTabId)) return;
    const tab = next as FrpTabId;
    setActiveTab(tab);
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.set('tab', tab);
      return p;
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] px-(--dt-space-page) py-2">
        <Tabs
          className="min-w-0 max-w-full overflow-x-auto"
          value={activeTab}
          onValueChange={handleTabChange}
        >
          <TabsList size="sm">
            <TabsTab value="overview">
              <Activity className="size-3.5" />
              {t('tabs.overview')}
            </TabsTab>
            <TabsTab value="profiles">
              <Layers className="size-3.5" />
              {t('tabs.profiles')}
            </TabsTab>
            <TabsTab value="proxies">
              <Route className="size-3.5" />
              {t('tabs.proxies')}
            </TabsTab>
            <TabsTab value="editor">
              <FileCode2 className="size-3.5" />
              {t('tabs.editor')}
            </TabsTab>
            <TabsTab value="servers">
              <Server className="size-3.5" />
              {t('tabs.servers')}
            </TabsTab>
            <TabsTab value="dashboard">
              <ChartNoAxesCombined className="size-3.5" />
              {t('tabs.dashboard')}
            </TabsTab>
            <TabsTab value="versions">
              <Download className="size-3.5" />
              {t('tabs.versions')}
            </TabsTab>
            <TabsTab value="logs">
              <Terminal className="size-3.5" />
              {t('tabs.logs')}
            </TabsTab>
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="xs" variant="outline" onClick={() => void openDataDir()}>
            <FolderOpen className="size-3.5" />
            {t('actions.openDataDir')}
          </Button>
          <Button size="xs" onClick={() => setWizardOpen(true)}>
            <Sparkles className="size-3.5" />
            {t('actions.setupWizard')}
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-(--dt-space-page)">
        {error ? (
          <Alert variant="error" className="mb-(--dt-space-section)">
            <AlertDescription className="text-xs">{error}</AlertDescription>
            <AlertAction>
              <Button size="xs" variant="ghost" onClick={clearError}>
                {t('actions.dismiss')}
              </Button>
            </AlertAction>
          </Alert>
        ) : null}

        {activeTab === 'overview' ? <OverviewView /> : null}
        {activeTab === 'profiles' ? <ProfilesView /> : null}
        {activeTab === 'proxies' ? <ProxiesVisitorsView /> : null}
        {activeTab === 'editor' ? <ConfigStudioView /> : null}
        {activeTab === 'servers' ? <ServersCredentialsView /> : null}
        {activeTab === 'dashboard' ? <DashboardView /> : null}
        {activeTab === 'versions' ? <VersionsView /> : null}
        {activeTab === 'logs' ? <LogsDiagnosticsView /> : null}
      </div>

      <SetupWizardDialog open={wizardOpen} onOpenChange={setWizardOpen} />
    </div>
  );
}
