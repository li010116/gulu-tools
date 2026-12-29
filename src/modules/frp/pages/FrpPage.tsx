import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { reportLauncherLocateResult } from '@/shared/ipc/launcher';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ResizablePanel, SplitPane, SplitPaneHandle } from '@/components/ui/resizable';
import { useSettingsStore } from '@/stores';
import { FrpConsoleDrawer } from '../components/FrpConsoleDrawer';
import { FrpSidebar } from '../components/FrpSidebar';
import { ImportExportDialog } from '../components/ImportExportDialog';
import { SetupWizardDialog } from '../components/SetupWizardDialog';
import {
  ensureFrpModuleSettingsRegistered,
  readFrpModuleSettings,
} from '../settings/registerFrpSettings';
import { useFrpStore } from '../stores/useFrpStore';
import { FRP_TABS, type FrpTabId } from '../types/frpTypes';
import { AllTunnelsOverviewView } from '../views/AllTunnelsOverviewView';
import { InstanceWorkspaceView } from '../views/InstanceWorkspaceView';
import { ServersAndMonitorView } from '../views/ServersAndMonitorView';
import { VersionsView } from '../views/VersionsView';

const VALID_TABS = new Set<FrpTabId>(FRP_TABS);

export function FrpPage(): ReactElement {
  const { t } = useTranslation('frp');
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedProfile = searchParams.get('profile');
  const requestedProxy = searchParams.get('proxy');
  const requestedServer = searchParams.get('server');
  const requestedLr = searchParams.get('_lr');
  const moduleSettings = useSettingsStore((s) => s.moduleSettings);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const confirmedLrRef = useRef<string | null>(null);

  const activeTab = useFrpStore((s) => s.activeTab);
  const workspaceSection = useFrpStore((s) => s.workspaceSection);
  const selectedProfileId = useFrpStore((s) => s.selectedProfileId);
  const profiles = useFrpStore((s) => s.profiles);
  const servers = useFrpStore((s) => s.servers);
  const setActiveTab = useFrpStore((s) => s.setActiveTab);
  const selectInstance = useFrpStore((s) => s.selectInstance);
  const wizardOpen = useFrpStore((s) => s.wizardOpen);
  const setWizardOpen = useFrpStore((s) => s.setWizardOpen);
  const importExportOpen = useFrpStore((s) => s.importExportOpen);
  const importExportMode = useFrpStore((s) => s.importExportMode);
  const setImportExportOpen = useFrpStore((s) => s.setImportExportOpen);
  const consoleOpen = useFrpStore((s) => s.consoleOpen);
  const setConsoleOpen = useFrpStore((s) => s.setConsoleOpen);
  const error = useFrpStore((s) => s.error);
  const clearError = useFrpStore((s) => s.clearError);
  const refreshWorkspace = useFrpStore((s) => s.refreshWorkspace);
  const loadTemplates = useFrpStore((s) => s.loadTemplates);
  const startEventBridge = useFrpStore((s) => s.startEventBridge);

  useEffect(() => {
    ensureFrpModuleSettingsRegistered();
    const cfg = readFrpModuleSettings(moduleSettings);
    const paramTab = searchParams.get('tab') as FrpTabId | null;
    const profileParam = searchParams.get('profile');
    const server = searchParams.get('server');
    if (server) useFrpStore.getState().setSelectedServerId(server);
    if (profileParam) {
      selectInstance(
        profileParam,
        paramTab === 'editor' ? 'source' : paramTab === 'profiles' ? 'settings' : 'tunnels',
      );
    } else if (paramTab && VALID_TABS.has(paramTab)) {
      setActiveTab(paramTab);
    } else {
      setActiveTab(cfg.defaultTab);
    }
    if (searchParams.get('action') === 'wizard') {
      setWizardOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedProfile, requestedServer]);

  useEffect(() => {
    let live = true;
    void refreshWorkspace().finally(() => {
      if (live) setWorkspaceReady(true);
    });
    void loadTemplates();
    let dispose: (() => void) | undefined;
    void startEventBridge().then((unlisten) => {
      dispose = unlisten;
    });
    return () => {
      live = false;
      dispose?.();
    };
  }, [refreshWorkspace, loadTemplates, startEventBridge]);

  useEffect(() => {
    if (!workspaceReady || !requestedLr || confirmedLrRef.current === requestedLr) return;
    confirmedLrRef.current = requestedLr;
    if (requestedServer) {
      const exists = servers.some((s) => s.id === requestedServer);
      if (exists) {
        useFrpStore.getState().setSelectedServerId(requestedServer);
        setActiveTab('servers');
        reportLauncherLocateResult(requestedLr, true);
      } else {
        setActiveTab('overview');
        reportLauncherLocateResult(requestedLr, false, 'notFound');
      }
      return;
    }
    if (requestedProfile) {
      const prof = profiles.find((p) => p.id === requestedProfile);
      const ok = Boolean(
        prof && (!requestedProxy || prof.proxies.some((px) => px.id === requestedProxy)),
      );
      if (ok && prof) {
        selectInstance(prof.id, 'tunnels');
        reportLauncherLocateResult(requestedLr, true);
      } else {
        setActiveTab('overview');
        reportLauncherLocateResult(requestedLr, false, 'notFound');
      }
      return;
    }
    reportLauncherLocateResult(requestedLr, true);
  }, [
    workspaceReady,
    requestedLr,
    requestedServer,
    requestedProfile,
    requestedProxy,
    servers,
    profiles,
    selectInstance,
    setActiveTab,
  ]);

  useEffect(() => {
    if (searchParams.get('tab') === activeTab) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', activeTab);
        return next;
      },
      { replace: true },
    );
  }, [activeTab, searchParams, setSearchParams]);

  // Ctrl+J toggles bottom live logs & diagnostics drawer inside FRP workbench
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'j') {
        const target = event.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
        ) {
          return;
        }
        event.preventDefault();
        setConsoleOpen(!consoleOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [consoleOpen, setConsoleOpen]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden" data-testid="frp-page">
      <SplitPane orientation="horizontal" className="min-h-0 flex-1">
        <ResizablePanel defaultSize="22%" minSize="16%" maxSize="36%">
          <FrpSidebar />
        </ResizablePanel>

        <SplitPaneHandle />

        <ResizablePanel minSize="50%">
          <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--dt-bg-canvas)]">
            {error ? (
              <div className="shrink-0 border-b border-[var(--dt-border-subtle)] px-(--dt-space-page) py-2">
                <Alert variant="error">
                  <AlertDescription className="text-xs">{error}</AlertDescription>
                  <AlertAction>
                    <Button size="xs" variant="ghost" onClick={clearError}>
                      {t('actions.dismiss')}
                    </Button>
                  </AlertAction>
                </Alert>
              </div>
            ) : null}

            <div className="min-h-0 flex-1 overflow-hidden">
              {workspaceSection === 'overview' ? <AllTunnelsOverviewView /> : null}
              {workspaceSection === 'instance' ? <InstanceWorkspaceView /> : null}
              {workspaceSection === 'servers' ? <ServersAndMonitorView /> : null}
              {workspaceSection === 'versions' ? <VersionsView /> : null}
            </div>

            <FrpConsoleDrawer />
          </div>
        </ResizablePanel>
      </SplitPane>

      <SetupWizardDialog open={wizardOpen} onOpenChange={setWizardOpen} />
      <ImportExportDialog
        open={importExportOpen}
        onOpenChange={setImportExportOpen}
        initialMode={importExportMode}
        activeProfileId={selectedProfileId}
      />
    </div>
  );
}
