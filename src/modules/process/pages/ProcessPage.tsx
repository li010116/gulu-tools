'use client';

import {
  Activity,
  Bookmark,
  Cog,
  GitFork,
  ListChecks,
  Network,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { ResizablePanel, SplitPane, SplitPaneHandle } from '@/components/ui/resizable';
import { ErrorState } from '@/components/feedback';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { toastManager } from '@/components/ui/toast';
import { translateDynamicKey } from '@/i18n';
import { formatDateTime } from '@/i18n/formatters';
import { normalizeAppError } from '@/shared/errors';
import {
  invokePortRelease,
  invokeProcessExportData,
  invokeProcessOpenFileLocation,
  invokeProcessRequestClose,
  invokeProcessTerminate,
  invokeProcessTerminateTree,
  invokeServiceStart,
  invokeServiceStop,
  isTauriRuntime,
  type NetworkEndpointDto,
  type PortReleaseResultDto,
  type ProcessDetailsDto,
  type ProcessTreeNodeDto,
  type TargetSafetyAssessmentDto,
  type TaskItemSnapshotDto,
  type WindowsServiceDto,
} from '@/shared/ipc';
import { reportLauncherLocateResult } from '@/shared/ipc/launcher';
import { useNotificationStore, useSettingsStore, useTaskStore } from '@/stores';
import { subscribeProcessCommandIntent } from '../commands/registerProcessCommands';
import { DangerActionDialog } from '../components/DangerActionDialog';
import { ProcessDetailsInspector } from '../components/ProcessDetailsInspector';
import { readProcessModuleSettings } from '../settings/registerProcessSettings';
import { useProcessStore } from '../stores/useProcessStore';
import type { ProcessSubView } from '../types/processTypes';
import { OverviewView } from '../views/OverviewView';
import { PortDiagnosticsView } from '../views/PortDiagnosticsView';
import { PortsAndConnectionsView } from '../views/PortsAndConnectionsView';
import { ProcessesView } from '../views/ProcessesView';
import { ProcessTreeView } from '../views/ProcessTreeView';
import { ServicesView } from '../views/ServicesView';
import { WatchlistAndHistoryView } from '../views/WatchlistAndHistoryView';

type PendingDangerAction =
  | {
      readonly kind: 'process_close' | 'process_terminate' | 'process_terminate_tree';
      readonly pid: number;
      readonly name: string;
      readonly creationTime100ns: string | null;
      readonly safety?: TargetSafetyAssessmentDto | null;
    }
  | {
      readonly kind: 'port_release';
      readonly port: number;
      readonly pid: number;
      readonly name: string;
      readonly creationTime100ns: string | null;
      readonly mode: 'graceful' | 'terminate' | 'service_stop';
      readonly serviceName?: string | null;
      readonly safety?: TargetSafetyAssessmentDto | null;
    }
  | {
      readonly kind: 'service_stop';
      readonly service: WindowsServiceDto;
    };

const VALID_SUB_VIEWS: readonly ProcessSubView[] = [
  'overview',
  'processes',
  'tree',
  'ports',
  'connections',
  'services',
  'diagnostics',
  'watchlist-history',
];

function buildLocalTaskSnapshot(
  id: string,
  title: string,
  description: string,
  kind: string,
  status: TaskItemSnapshotDto['status'],
  errorMessage?: string,
): TaskItemSnapshotDto {
  const now = Date.now();
  return {
    id,
    moduleId: 'process',
    title,
    description,
    kind,
    status,
    current: status === 'completed' ? 1 : 0,
    total: 1,
    indeterminate: status === 'running',
    errorMessage,
    canCancel: false,
    canPause: false,
    canRetry: false,
    isDevSample: false,
    createdAtMs: now,
    startedAtMs: now,
    updatedAtMs: now,
    completedAtMs: status === 'completed' || status === 'failed' ? now : undefined,
  };
}

export function ProcessPage(): ReactElement {
  const { t, i18n } = useTranslation(['process', 'common', 'errors']);
  const [searchParams, setSearchParams] = useSearchParams();
  const locale = i18n.language;

  const moduleSettingsMap = useSettingsStore((s) => s.moduleSettings);
  const processConfig = useMemo(
    () => readProcessModuleSettings(moduleSettingsMap),
    [moduleSettingsMap],
  );

  const activeView = useProcessStore((s) => s.activeView);
  const setActiveView = useProcessStore((s) => s.setActiveView);
  const snapshot = useProcessStore((s) => s.snapshot);
  const treeNodes = useProcessStore((s) => s.treeNodes);
  const loadingSnapshot = useProcessStore((s) => s.loadingSnapshot);
  const loadingTree = useProcessStore((s) => s.loadingTree);
  const paused = useProcessStore((s) => s.paused);
  const setPaused = useProcessStore((s) => s.setPaused);
  const lastError = useProcessStore((s) => s.lastError);

  const selectedPid = useProcessStore((s) => s.selectedPid);
  const selectedDetails = useProcessStore((s) => s.selectedDetails);
  const loadingDetails = useProcessStore((s) => s.loadingDetails);
  const inspectorOpen = useProcessStore((s) => s.inspectorOpen);
  const setInspectorOpen = useProcessStore((s) => s.setInspectorOpen);

  const selectedServiceName = useProcessStore((s) => s.selectedServiceName);
  const selectedServiceDetails = useProcessStore((s) => s.selectedServiceDetails);
  const loadingServiceDetails = useProcessStore((s) => s.loadingServiceDetails);

  const portLookupQuery = useProcessStore((s) => s.portLookupQuery);
  const portLookupResult = useProcessStore((s) => s.portLookupResult);
  const loadingPortLookup = useProcessStore((s) => s.loadingPortLookup);
  const diagnosticsPort = useProcessStore((s) => s.diagnosticsPort);
  const diagnosticsReport = useProcessStore((s) => s.diagnosticsReport);
  const loadingDiagnostics = useProcessStore((s) => s.loadingDiagnostics);

  const iconsByExePath = useProcessStore((s) => s.iconsByExePath);
  const watchlist = useProcessStore((s) => s.watchlist);
  const savedViews = useProcessStore((s) => s.savedViews);
  const activeViewId = useProcessStore((s) => s.activeViewId);
  const operationLogs = useProcessStore((s) => s.operationLogs);

  const refreshSnapshot = useProcessStore((s) => s.refreshSnapshot);
  const refreshTree = useProcessStore((s) => s.refreshTree);
  const selectProcess = useProcessStore((s) => s.selectProcess);
  const selectService = useProcessStore((s) => s.selectService);
  const runPortLookup = useProcessStore((s) => s.runPortLookup);
  const runPortDiagnostics = useProcessStore((s) => s.runPortDiagnostics);
  const loadOperationLogs = useProcessStore((s) => s.loadOperationLogs);
  const clearOperationLogs = useProcessStore((s) => s.clearOperationLogs);
  const requestIconsForPaths = useProcessStore((s) => s.requestIconsForPaths);
  const addWatchlistEntry = useProcessStore((s) => s.addWatchlistEntry);
  const removeWatchlistEntry = useProcessStore((s) => s.removeWatchlistEntry);
  const toggleWatchlistNotify = useProcessStore((s) => s.toggleWatchlistNotify);
  const saveGridView = useProcessStore((s) => s.saveGridView);
  const deleteGridView = useProcessStore((s) => s.deleteGridView);
  const setActiveViewId = useProcessStore((s) => s.setActiveViewId);

  const [pendingDanger, setPendingDanger] = useState<PendingDangerAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [lastReleaseResult, setLastReleaseResult] = useState<PortReleaseResultDto | null>(null);
  const initialAppliedDefaultRef = useRef(false);
  const [portFilterSeed, setPortFilterSeed] = useState('');

  const pageContainerRef = useRef<HTMLDivElement>(null);

  const isDesktop = isTauriRuntime();

  const handleWatchlistTransition = useCallback(
    (entry: (typeof watchlist)[number], isActiveNow: boolean) => {
      if (!processConfig.watchlistNotifications) return;
      void useNotificationStore.getState().notify({
        title: t('process:watchlist.alertTitle'),
        message: isActiveNow
          ? t('process:watchlist.becameActive', { label: entry.label })
          : t('process:watchlist.becameInactive', { label: entry.label }),
        level: isActiveNow ? 'info' : 'warning',
        moduleId: 'process',
        groupKey: `watchlist-${entry.id}`,
      });
    },
    [processConfig.watchlistNotifications, t],
  );

  const confirmedLrRef = useRef<string | null>(null);

  // Apply URL query parameters (`?view=`, `?pid=`, `?ct=`, `?port=`, `?protocol=`, `?addr=`, `?q=`) cleanly.
  useEffect(() => {
    const viewParam = searchParams.get('view') as ProcessSubView | null;
    const pidParam = searchParams.get('pid');
    const ctParam = searchParams.get('ct');
    const portParam = searchParams.get('port');
    const protocolParam = searchParams.get('protocol')?.toLowerCase();
    const addrParam = searchParams.get('addr');
    const queryParam = searchParams.get('q');
    const lr = searchParams.get('_lr');
    const shouldConfirm = Boolean(lr && confirmedLrRef.current !== lr);
    const confirmOnce = (ok: boolean, reason?: 'exited' | 'notFound' | 'invalid') => {
      if (!lr || confirmedLrRef.current === lr) return;
      confirmedLrRef.current = lr;
      reportLauncherLocateResult(lr, ok, reason);
    };

    if (viewParam && VALID_SUB_VIEWS.includes(viewParam)) {
      setActiveView(viewParam);
    } else if (!initialAppliedDefaultRef.current) {
      setActiveView(processConfig.defaultView);
    }
    initialAppliedDefaultRef.current = true;

    if (portParam) {
      const port = Number.parseInt(portParam, 10);
      if (Number.isInteger(port) && port >= 1 && port <= 65535) {
        setActiveView('diagnostics');
        const expectedPid = pidParam ? Number.parseInt(pidParam, 10) : null;
        void Promise.all([runPortLookup(String(port)), runPortDiagnostics(port)]).then(() => {
          if (!shouldConfirm) return;
          if (!isDesktop) {
            confirmOnce(false, 'invalid');
            return;
          }
          const lookup = useProcessStore.getState().portLookupResult;
          const matched = lookup?.endpoints.some(
            (ep) =>
              ep.localPort === port &&
              (!protocolParam || ep.protocol.toLowerCase() === protocolParam) &&
              (!addrParam || ep.localAddr === addrParam) &&
              (expectedPid === null || !Number.isInteger(expectedPid) || ep.pid === expectedPid) &&
              (!ctParam || ep.processCreationTime100ns === ctParam),
          );
          if (matched) {
            confirmOnce(true);
          } else {
            confirmOnce(false, 'exited');
          }
        });
      } else if (shouldConfirm) {
        confirmOnce(false, 'invalid');
      }
      return;
    }

    if (pidParam) {
      const pid = Number.parseInt(pidParam, 10);
      if (Number.isInteger(pid) && pid >= 0) {
        void selectProcess(pid, true).then(() => {
          if (!shouldConfirm) return;
          if (!isDesktop) {
            confirmOnce(false, 'invalid');
            return;
          }
          const det = useProcessStore.getState().selectedDetails;
          const alive = Boolean(
            det && det.exists && det.pid === pid && (!ctParam || det.creationTime100ns === ctParam),
          );
          if (alive) {
            confirmOnce(true);
          } else {
            confirmOnce(false, 'exited');
          }
        });
      } else if (shouldConfirm) {
        confirmOnce(false, 'invalid');
      }
      return;
    }

    if (queryParam) {
      setActiveView('diagnostics');
      void runPortLookup(queryParam);
    }
    if (shouldConfirm) {
      confirmOnce(true);
    }
  }, [
    isDesktop,
    processConfig.defaultView,
    runPortDiagnostics,
    runPortLookup,
    searchParams,
    selectProcess,
    setActiveView,
  ]);

  // Initial load + visibility-aware auto refresh timer.
  useEffect(() => {
    if (!isDesktop) return;

    void refreshSnapshot(handleWatchlistTransition);
    void loadOperationLogs();

    if (!processConfig.autoRefresh || paused) {
      return;
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshSnapshot(handleWatchlistTransition);
      }
    }, processConfig.refreshIntervalMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [
    handleWatchlistTransition,
    isDesktop,
    loadOperationLogs,
    paused,
    processConfig.autoRefresh,
    processConfig.refreshIntervalMs,
    refreshSnapshot,
  ]);

  // Refresh tree automatically when switching into tree view.
  useEffect(() => {
    if (isDesktop && activeView === 'tree') {
      void refreshTree();
    }
  }, [activeView, isDesktop, refreshTree]);

  // Subscribe to Command Palette / shortcut intents.
  useEffect(() => {
    return subscribeProcessCommandIntent((intent) => {
      if (intent.kind === 'focusSearch') {
        const input = pageContainerRef.current?.querySelector<HTMLInputElement>(
          'input[type="search"], input[type="text"]',
        );
        input?.focus();
      } else if (intent.kind === 'openSelectedDetails') {
        if (selectedPid !== null) {
          void selectProcess(selectedPid, true);
        }
      } else if (intent.kind === 'openFileLocation') {
        if (selectedDetails?.exePath) {
          void invokeProcessOpenFileLocation(selectedDetails.exePath);
        }
      } else if (intent.kind === 'requestTerminateSelected') {
        if (selectedDetails?.summary && !selectedDetails.safety.isCriticalBlocked) {
          setPendingDanger({
            kind: 'process_terminate',
            pid: selectedDetails.pid,
            name: selectedDetails.summary.name,
            creationTime100ns: selectedDetails.creationTime100ns,
            safety: selectedDetails.safety,
          });
        }
      } else if (intent.kind === 'requestTerminateTreeSelected') {
        if (selectedDetails?.summary && !selectedDetails.safety.isCriticalBlocked) {
          setPendingDanger({
            kind: 'process_terminate_tree',
            pid: selectedDetails.pid,
            name: selectedDetails.summary.name,
            creationTime100ns: selectedDetails.creationTime100ns,
            safety: selectedDetails.safety,
          });
        }
      } else if (intent.kind === 'requestReleasePortSelected') {
        setActiveView('diagnostics');
      }
    });
  }, [selectedDetails, selectedPid, selectProcess, setActiveView]);

  const switchSubView = useCallback(
    (view: ProcessSubView) => {
      setActiveView(view);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('view', view);
          next.delete('pid');
          next.delete('port');
          next.delete('q');
          return next;
        },
        { replace: true },
      );
    },
    [setActiveView, setSearchParams],
  );

  const handleOpenFileLocation = useCallback(
    async (exePath: string) => {
      try {
        await invokeProcessOpenFileLocation(exePath);
      } catch (err) {
        const appErr = normalizeAppError(err);
        toastManager.add({
          title: t('common:states.error'),
          description: translateDynamicKey(appErr.messageKey),
          type: 'error',
        });
      }
    },
    [t],
  );

  const handleExport = useCallback(
    async (
      scope: 'processes' | 'ports' | 'connections',
      format: 'csv' | 'json',
      pidsFilter?: readonly number[],
    ) => {
      const taskId = `proc-export-${Date.now().toString(36)}`;
      const taskStore = useTaskStore.getState();
      taskStore.upsertTaskSnapshot(
        buildLocalTaskSnapshot(
          taskId,
          t('process:tasks.exportTitle'),
          `${scope}.${format}`,
          'export',
          'running',
        ),
      );
      try {
        const res = await invokeProcessExportData({
          format,
          scope,
          includeSensitiveFields: !processConfig.exportExcludeSensitiveByDefault,
          pidsFilter,
        });
        if (res.cancelled) {
          taskStore.upsertTaskSnapshot(
            buildLocalTaskSnapshot(
              taskId,
              t('process:tasks.exportTitle'),
              `${scope}.${format}`,
              'export',
              'cancelled',
            ),
          );
          return;
        }
        taskStore.upsertTaskSnapshot(
          buildLocalTaskSnapshot(
            taskId,
            t('process:tasks.exportTitle'),
            res.savedPath ?? `${res.rowCount} rows`,
            'export',
            'completed',
          ),
        );
        toastManager.add({
          title: t('process:export.successTitle'),
          description: t('process:export.successDesc', {
            count: res.rowCount,
            path: res.savedPath ?? '',
          }),
          type: 'success',
        });
        void loadOperationLogs();
      } catch (err) {
        const appErr = normalizeAppError(err);
        const msg = translateDynamicKey(appErr.messageKey);
        taskStore.upsertTaskSnapshot(
          buildLocalTaskSnapshot(
            taskId,
            t('process:tasks.exportTitle'),
            msg,
            'export',
            'failed',
            msg,
          ),
        );
        toastManager.add({
          title: t('common:states.error'),
          description: msg,
          type: 'error',
        });
      }
    },
    [loadOperationLogs, processConfig.exportExcludeSensitiveByDefault, t],
  );

  const handleStartService = useCallback(
    async (service: WindowsServiceDto) => {
      const taskId = `svc-start-${Date.now().toString(36)}`;
      const taskStore = useTaskStore.getState();
      taskStore.upsertTaskSnapshot(
        buildLocalTaskSnapshot(
          taskId,
          t('process:actions.startService'),
          service.serviceName,
          'service',
          'running',
        ),
      );
      try {
        const res = await invokeServiceStart(service.serviceName);
        if (res.succeeded) {
          taskStore.upsertTaskSnapshot(
            buildLocalTaskSnapshot(
              taskId,
              t('process:actions.startService'),
              service.serviceName,
              'service',
              'completed',
            ),
          );
          toastManager.add({
            title: t('process:services.startedTitle', { name: service.serviceName }),
            type: 'success',
          });
        } else {
          const msg = res.permissionDenied
            ? t('process:services.elevationHintDesc')
            : (res.detail ?? t('process:outcomes.failed'));
          taskStore.upsertTaskSnapshot(
            buildLocalTaskSnapshot(
              taskId,
              t('process:actions.startService'),
              service.serviceName,
              'service',
              'failed',
              msg,
            ),
          );
          toastManager.add({
            title: res.permissionDenied
              ? t('process:availability.permissionDenied')
              : t('process:outcomes.failed'),
            description: msg,
            type: 'warning',
          });
        }
        void refreshSnapshot();
        void selectService(service.serviceName);
        void loadOperationLogs();
      } catch (err) {
        const appErr = normalizeAppError(err);
        toastManager.add({
          title: t('common:states.error'),
          description: translateDynamicKey(appErr.messageKey),
          type: 'error',
        });
      }
    },
    [loadOperationLogs, refreshSnapshot, selectService, t],
  );

  const handleConfirmDanger = useCallback(async () => {
    if (!pendingDanger) return;
    setActionBusy(true);
    const taskStore = useTaskStore.getState();
    const taskId = `proc-act-${Date.now().toString(36)}`;

    try {
      if (pendingDanger.kind === 'service_stop') {
        taskStore.upsertTaskSnapshot(
          buildLocalTaskSnapshot(
            taskId,
            t('process:actions.stopService'),
            pendingDanger.service.serviceName,
            'service',
            'running',
          ),
        );
        const res = await invokeServiceStop(pendingDanger.service.serviceName);
        taskStore.upsertTaskSnapshot(
          buildLocalTaskSnapshot(
            taskId,
            t('process:actions.stopService'),
            pendingDanger.service.serviceName,
            'service',
            res.succeeded ? 'completed' : 'failed',
            res.detail ?? undefined,
          ),
        );
        toastManager.add({
          title: res.succeeded
            ? t('process:services.stoppedTitle', { name: pendingDanger.service.serviceName })
            : res.permissionDenied
              ? t('process:availability.permissionDenied')
              : t('process:outcomes.failed'),
          description: res.permissionDenied
            ? t('process:services.elevationHintDesc')
            : (res.detail ?? undefined),
          type: res.succeeded ? 'success' : 'warning',
        });
        await selectService(pendingDanger.service.serviceName);
      } else if (pendingDanger.kind === 'port_release') {
        taskStore.upsertTaskSnapshot(
          buildLocalTaskSnapshot(
            taskId,
            t('process:actions.releasePort'),
            `:${pendingDanger.port} (PID ${pendingDanger.pid})`,
            'port-release',
            'running',
          ),
        );
        const res = await invokePortRelease({
          port: pendingDanger.port,
          targetPid: pendingDanger.pid,
          expectedCreationTime100ns: pendingDanger.creationTime100ns,
          mode: pendingDanger.mode,
          serviceName: pendingDanger.serviceName,
        });
        setLastReleaseResult(res);
        taskStore.upsertTaskSnapshot(
          buildLocalTaskSnapshot(
            taskId,
            t('process:actions.releasePort'),
            `:${res.port} — ${t(`process:outcomes.${res.outcome}`)}`,
            'port-release',
            res.portFreeAfter ? 'completed' : 'failed',
            res.detail ?? undefined,
          ),
        );
        toastManager.add({
          title: t(`process:outcomes.${res.outcome}`),
          description: res.portFreeAfter
            ? t('process:release.verifiedFree')
            : (res.detail ??
              t('process:release.verifiedStillOccupied', {
                count: res.remainingEndpoints.length,
              })),
          type: res.portFreeAfter ? 'success' : 'warning',
        });
        await runPortDiagnostics(pendingDanger.port);
      } else {
        const req = {
          pid: pendingDanger.pid,
          expectedCreationTime100ns: pendingDanger.creationTime100ns,
          expectedName: pendingDanger.name,
        };
        if (pendingDanger.kind === 'process_terminate_tree') {
          taskStore.upsertTaskSnapshot(
            buildLocalTaskSnapshot(
              taskId,
              t('process:actions.terminateTree'),
              `${pendingDanger.name} (PID ${pendingDanger.pid})`,
              'process-tree',
              'running',
            ),
          );
        }
        const res =
          pendingDanger.kind === 'process_close'
            ? await invokeProcessRequestClose(req)
            : pendingDanger.kind === 'process_terminate'
              ? await invokeProcessTerminate(req)
              : await invokeProcessTerminateTree(req);

        const ok =
          res.outcome === 'gracefulSignaled' ||
          res.outcome === 'gracefulExited' ||
          res.outcome === 'terminated' ||
          res.outcome === 'treeTerminated';

        if (pendingDanger.kind === 'process_terminate_tree') {
          taskStore.upsertTaskSnapshot(
            buildLocalTaskSnapshot(
              taskId,
              t('process:actions.terminateTree'),
              `${pendingDanger.name} (${res.affectedPids.length})`,
              'process-tree',
              ok ? 'completed' : 'failed',
              res.detail ?? undefined,
            ),
          );
        }

        toastManager.add({
          title: t(`process:outcomes.${res.outcome}`),
          description: res.detail ?? translateDynamicKey(res.messageKey),
          type: ok ? 'success' : 'warning',
        });
        if (selectedPid === pendingDanger.pid) {
          void selectProcess(pendingDanger.pid, inspectorOpen);
        }
      }
      await refreshSnapshot(handleWatchlistTransition);
      if (activeView === 'tree') {
        await refreshTree();
      }
      await loadOperationLogs();
      setPendingDanger(null);
    } catch (err) {
      const appErr = normalizeAppError(err);
      toastManager.add({
        title: t('common:states.error'),
        description: translateDynamicKey(appErr.messageKey),
        type: 'error',
      });
    } finally {
      setActionBusy(false);
    }
  }, [
    activeView,
    handleWatchlistTransition,
    inspectorOpen,
    loadOperationLogs,
    pendingDanger,
    refreshSnapshot,
    refreshTree,
    runPortDiagnostics,
    selectedPid,
    selectProcess,
    selectService,
    t,
  ]);

  const navTabs: readonly {
    readonly id: ProcessSubView;
    readonly label: string;
    readonly icon: typeof Activity;
  }[] = useMemo(
    () => [
      { id: 'overview', label: t('process:views.overview'), icon: Activity },
      { id: 'processes', label: t('process:views.processes'), icon: ListChecks },
      { id: 'tree', label: t('process:views.tree'), icon: GitFork },
      { id: 'ports', label: t('process:views.ports'), icon: Radio },
      { id: 'connections', label: t('process:views.connections'), icon: Network },
      { id: 'services', label: t('process:views.services'), icon: Cog },
      { id: 'diagnostics', label: t('process:views.diagnostics'), icon: Wrench },
      { id: 'watchlist-history', label: t('process:views.watchlistHistory'), icon: Bookmark },
    ],
    [t],
  );

  const openDangerForProcessSummary = useCallback(
    (
      kind: 'process_close' | 'process_terminate' | 'process_terminate_tree',
      proc: {
        readonly pid: number;
        readonly name: string;
        readonly creationTime100ns: string | null;
        readonly serviceNames?: readonly string[];
      },
      details?: ProcessDetailsDto | null,
    ) => {
      setPendingDanger({
        kind,
        pid: proc.pid,
        name: proc.name,
        creationTime100ns: proc.creationTime100ns,
        safety: details?.safety ?? {
          pid: proc.pid,
          canTerminate: true,
          canRequestClose: true,
          isSelf: false,
          isCriticalBlocked: false,
          isProtected: false,
          requiresElevation: false,
          hostedServices: proc.serviceNames ?? [],
          childPids: [],
          warningKeys: [],
        },
      });
    },
    [],
  );

  const openDangerForEndpointRelease = useCallback(
    (endpoint: NetworkEndpointDto) => {
      const matched = snapshot?.processes.find((p) => p.pid === endpoint.pid);
      setActiveView('diagnostics');
      void runPortDiagnostics(endpoint.localPort);
      setPendingDanger({
        kind: 'port_release',
        port: endpoint.localPort,
        pid: endpoint.pid,
        name: matched?.name ?? endpoint.processName ?? `PID ${endpoint.pid}`,
        creationTime100ns: matched?.creationTime100ns ?? endpoint.processCreationTime100ns,
        mode: 'terminate',
        safety:
          matched && matched.serviceNames.length > 0
            ? {
                pid: matched.pid,
                canTerminate: !matched.isCriticalBlocked && !matched.isSelf,
                canRequestClose: !matched.isCriticalBlocked && !matched.isSelf,
                isSelf: matched.isSelf,
                isCriticalBlocked: matched.isCriticalBlocked,
                isProtected: matched.isProtected,
                requiresElevation: matched.requiresElevation,
                hostedServices: matched.serviceNames,
                childPids: [],
                warningKeys: ['process:safety.hasHostedServices'],
              }
            : null,
      });
    },
    [runPortDiagnostics, setActiveView, snapshot],
  );

  if (!isDesktop) {
    return (
      <div className="p-(--dt-space-page)">
        <Alert variant="warning">
          <ShieldAlert className="size-4" aria-hidden="true" />
          <AlertTitle>{t('process:desktopOnly.title')}</AlertTitle>
          <AlertDescription>{t('process:desktopOnly.description')}</AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div
      ref={pageContainerRef}
      className="flex h-full min-h-0 flex-col gap-2.5 p-(--dt-space-page)"
    >
      {/* Top Module Sub-navigation + Live Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div className="flex flex-wrap items-center gap-1">
          {navTabs.map((tab) => {
            const TabIcon = tab.icon;
            const active = activeView === tab.id;
            return (
              <Button
                key={tab.id}
                size="sm"
                variant={active ? 'secondary' : 'ghost'}
                onClick={() => switchSubView(tab.id)}
              >
                <TabIcon className="size-3.5" aria-hidden="true" />
                {tab.label}
              </Button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {snapshot ? (
            <Badge size="sm" variant="outline" className="font-mono text-[11px] tabular-nums">
              #{snapshot.snapshotSeq} · {formatDateTime(snapshot.metrics.sampledAtMs, locale)}
            </Badge>
          ) : null}
          {snapshot?.metrics.selfElevated ? (
            <Badge size="sm" variant="info">
              {t('process:status.elevated')}
            </Badge>
          ) : (
            <Badge size="sm" variant="outline">
              {t('process:status.standardUser')}
            </Badge>
          )}
          <Button
            size="sm"
            variant={paused ? 'secondary' : 'outline'}
            onClick={() => setPaused(!paused)}
          >
            {paused ? (
              <Play className="size-3.5" aria-hidden="true" />
            ) : (
              <Pause className="size-3.5" aria-hidden="true" />
            )}
            {paused ? t('process:actions.resumeRefresh') : t('process:actions.pauseRefresh')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={loadingSnapshot}
            onClick={() => void refreshSnapshot(handleWatchlistTransition)}
          >
            <RefreshCw
              className={loadingSnapshot ? 'size-3.5 animate-spin' : 'size-3.5'}
              aria-hidden="true"
            />
            {t('common:actions.refresh')}
          </Button>
        </div>
      </div>

      {lastError && !snapshot ? (
        <ErrorState
          title={t('common:states.error')}
          description={translateDynamicKey(lastError.messageKey)}
          onRetry={() => void refreshSnapshot(handleWatchlistTransition)}
        />
      ) : null}

      <SplitPane orientation="horizontal" className="min-h-0 flex-1">
        <ResizablePanel defaultSize={inspectorOpen ? '68%' : '100%'} minSize="45%">
          <div className="h-full min-h-0 overflow-auto pr-1">
            {activeView === 'overview' ? (
              <OverviewView
                snapshot={snapshot}
                iconsByExePath={iconsByExePath}
                cpuMode={processConfig.cpuDisplayMode}
                memoryUnit={processConfig.memoryUnit}
                onQuickPortLookup={(query) => {
                  switchSubView('diagnostics');
                  void runPortLookup(query);
                }}
                onNavigateView={switchSubView}
                onInspectPid={(pid) => void selectProcess(pid, true)}
                onDiagnosePort={(port) => {
                  switchSubView('diagnostics');
                  void runPortDiagnostics(port);
                }}
              />
            ) : null}

            {activeView === 'processes' ? (
              <ProcessesView
                processes={snapshot?.processes ?? []}
                loading={loadingSnapshot}
                error={lastError}
                iconsByExePath={iconsByExePath}
                showNativeIcons={processConfig.showNativeIcons}
                cpuMode={processConfig.cpuDisplayMode}
                memoryUnit={processConfig.memoryUnit}
                selectedPid={selectedPid}
                savedViews={savedViews}
                activeViewId={activeViewId}
                onRetry={() => void refreshSnapshot(handleWatchlistTransition)}
                onInspectPid={(pid) => void selectProcess(pid, true)}
                onLocateInTree={(pid) => {
                  void selectProcess(pid, true);
                  switchSubView('tree');
                }}
                onViewPortsForPid={(pid) => {
                  setPortFilterSeed(String(pid));
                  switchSubView('ports');
                }}
                onOpenLocation={(exePath) => void handleOpenFileLocation(exePath)}
                onAddWatchlist={(proc) => {
                  addWatchlistEntry({
                    kind: 'process_instance',
                    label: `${proc.name} (PID ${proc.pid})`,
                    pid: proc.pid,
                    creationTime100ns: proc.creationTime100ns,
                    processName: proc.name,
                    exePath: proc.exePath,
                    notifyOnChange: true,
                  });
                  toastManager.add({
                    title: t('process:watchlist.addedToast', { label: proc.name }),
                    type: 'success',
                  });
                }}
                onRequestClose={(proc) => openDangerForProcessSummary('process_close', proc)}
                onRequestTerminate={(proc) =>
                  openDangerForProcessSummary('process_terminate', proc)
                }
                onRequestExport={(format, pids) => void handleExport('processes', format, pids)}
                onSaveView={saveGridView}
                onSelectSavedView={setActiveViewId}
                onDeleteSavedView={deleteGridView}
                onRequestIcons={requestIconsForPaths}
              />
            ) : null}

            {activeView === 'tree' ? (
              <ProcessTreeView
                nodes={treeNodes}
                loading={loadingTree}
                iconsByExePath={iconsByExePath}
                memoryUnit={processConfig.memoryUnit}
                selectedPid={selectedPid}
                onRefreshTree={() => void refreshTree()}
                onInspectPid={(pid) => void selectProcess(pid, true)}
                onRequestTerminateTree={(node: ProcessTreeNodeDto) =>
                  openDangerForProcessSummary('process_terminate_tree', node)
                }
                onRequestIcons={requestIconsForPaths}
              />
            ) : null}

            {activeView === 'ports' || activeView === 'connections' ? (
              <PortsAndConnectionsView
                key={`${activeView}-${portFilterSeed}`}
                mode={activeView}
                endpoints={snapshot?.endpoints ?? []}
                loading={loadingSnapshot}
                error={lastError}
                selectedPid={selectedPid}
                initialPortFilter={portFilterSeed}
                onRetry={() => void refreshSnapshot(handleWatchlistTransition)}
                onInspectPid={(pid) => void selectProcess(pid, true)}
                onDiagnosePort={(port) => {
                  switchSubView('diagnostics');
                  void runPortDiagnostics(port);
                }}
                onRequestReleasePort={openDangerForEndpointRelease}
                onWatchPort={(ep) => {
                  addWatchlistEntry({
                    kind: 'port',
                    label: `${ep.protocol.toUpperCase()} :${ep.localPort}`,
                    port: ep.localPort,
                    protocol: ep.protocol,
                    notifyOnChange: true,
                  });
                  toastManager.add({
                    title: t('process:watchlist.addedToast', {
                      label: `:${ep.localPort}`,
                    }),
                    type: 'success',
                  });
                }}
                onRequestExport={(format) => void handleExport(activeView, format)}
              />
            ) : null}

            {activeView === 'services' ? (
              <ServicesView
                services={snapshot?.services ?? []}
                loading={loadingSnapshot}
                error={lastError}
                selectedServiceName={selectedServiceName}
                selectedServiceDetails={selectedServiceDetails}
                loadingDetails={loadingServiceDetails}
                onRetry={() => void refreshSnapshot(handleWatchlistTransition)}
                onSelectService={(svc) => void selectService(svc)}
                onInspectPid={(pid) => void selectProcess(pid, true)}
                onRequestStartService={(svc) => void handleStartService(svc)}
                onRequestStopService={(svc) =>
                  setPendingDanger({ kind: 'service_stop', service: svc })
                }
              />
            ) : null}

            {activeView === 'diagnostics' ? (
              <PortDiagnosticsView
                key={`${portLookupQuery}-${diagnosticsPort}`}
                initialQuery={portLookupQuery}
                lookupResult={portLookupResult}
                loadingLookup={loadingPortLookup}
                diagnosticsPort={diagnosticsPort}
                diagnosticsReport={diagnosticsReport}
                loadingDiagnostics={loadingDiagnostics}
                lastReleaseResult={lastReleaseResult}
                onRunLookup={(q) => void runPortLookup(q)}
                onRunDiagnostics={(port) => void runPortDiagnostics(port)}
                onInspectPid={(pid) => void selectProcess(pid, true)}
                onRequestReleasePort={(port, proc, mode, serviceName) =>
                  setPendingDanger({
                    kind: 'port_release',
                    port,
                    pid: proc.pid,
                    name: proc.name,
                    creationTime100ns: proc.creationTime100ns,
                    mode,
                    serviceName,
                    safety: {
                      pid: proc.pid,
                      canTerminate: !proc.isCriticalBlocked && !proc.isSelf,
                      canRequestClose: !proc.isCriticalBlocked && !proc.isSelf,
                      isSelf: proc.isSelf,
                      isCriticalBlocked: proc.isCriticalBlocked,
                      isProtected: proc.isProtected,
                      requiresElevation: proc.requiresElevation,
                      hostedServices: proc.serviceNames,
                      childPids: [],
                      warningKeys:
                        proc.serviceNames.length > 0 ? ['process:safety.hasHostedServices'] : [],
                    },
                  })
                }
              />
            ) : null}

            {activeView === 'watchlist-history' ? (
              <WatchlistAndHistoryView
                snapshot={snapshot}
                watchlist={watchlist}
                operationLogs={operationLogs}
                retentionDays={processConfig.historyRetentionDays}
                onAddWatchlistEntry={addWatchlistEntry}
                onRemoveWatchlistEntry={removeWatchlistEntry}
                onToggleWatchlistNotify={toggleWatchlistNotify}
                onInspectPid={(pid) => void selectProcess(pid, true)}
                onDiagnosePort={(port) => {
                  switchSubView('diagnostics');
                  void runPortDiagnostics(port);
                }}
                onClearOperationLogs={clearOperationLogs}
              />
            ) : null}
          </div>
        </ResizablePanel>

        {inspectorOpen ? (
          <>
            <SplitPaneHandle />
            <ResizablePanel defaultSize="32%" minSize="22%" maxSize="52%">
              <div className="h-full min-h-0 pl-2">
                <ProcessDetailsInspector
                  details={selectedDetails}
                  loading={loadingDetails}
                  iconDataUrl={
                    selectedDetails?.exePath
                      ? (iconsByExePath[selectedDetails.exePath] ?? null)
                      : null
                  }
                  cpuMode={processConfig.cpuDisplayMode}
                  memoryUnit={processConfig.memoryUnit}
                  onClose={() => setInspectorOpen(false)}
                  onSelectPid={(pid) => void selectProcess(pid, true)}
                  onLocateInTree={(pid) => {
                    void selectProcess(pid, true);
                    switchSubView('tree');
                  }}
                  onOpenLocation={(exePath) => void handleOpenFileLocation(exePath)}
                  onAddWatchlist={(details) => {
                    addWatchlistEntry({
                      kind: 'process_instance',
                      label: `${details.summary?.name ?? 'Process'} (PID ${details.pid})`,
                      pid: details.pid,
                      creationTime100ns: details.creationTime100ns,
                      processName: details.summary?.name,
                      exePath: details.exePath,
                      notifyOnChange: true,
                    });
                    toastManager.add({
                      title: t('process:watchlist.addedToast', {
                        label: details.summary?.name ?? String(details.pid),
                      }),
                      type: 'success',
                    });
                  }}
                  onRequestGracefulClose={(details) =>
                    openDangerForProcessSummary(
                      'process_close',
                      {
                        pid: details.pid,
                        name: details.summary?.name ?? `PID ${details.pid}`,
                        creationTime100ns: details.creationTime100ns,
                        serviceNames: details.summary?.serviceNames,
                      },
                      details,
                    )
                  }
                  onRequestTerminate={(details) =>
                    openDangerForProcessSummary(
                      'process_terminate',
                      {
                        pid: details.pid,
                        name: details.summary?.name ?? `PID ${details.pid}`,
                        creationTime100ns: details.creationTime100ns,
                        serviceNames: details.summary?.serviceNames,
                      },
                      details,
                    )
                  }
                  onRequestTerminateTree={(details) =>
                    openDangerForProcessSummary(
                      'process_terminate_tree',
                      {
                        pid: details.pid,
                        name: details.summary?.name ?? `PID ${details.pid}`,
                        creationTime100ns: details.creationTime100ns,
                        serviceNames: details.summary?.serviceNames,
                      },
                      details,
                    )
                  }
                />
              </div>
            </ResizablePanel>
          </>
        ) : null}
      </SplitPane>

      {pendingDanger ? (
        <DangerActionDialog
          open={pendingDanger !== null}
          onOpenChange={(open) => {
            if (!open) setPendingDanger(null);
          }}
          title={
            pendingDanger.kind === 'service_stop'
              ? t('process:confirm.stopServiceTitle')
              : pendingDanger.kind === 'port_release'
                ? t('process:confirm.releasePortTitle', { port: pendingDanger.port })
                : pendingDanger.kind === 'process_close'
                  ? t('process:confirm.closeTitle')
                  : pendingDanger.kind === 'process_terminate_tree'
                    ? t('process:confirm.terminateTreeTitle')
                    : t('process:confirm.terminateTitle')
          }
          description={
            pendingDanger.kind === 'service_stop'
              ? t('process:confirm.stopServiceDesc')
              : pendingDanger.kind === 'port_release'
                ? t('process:confirm.releasePortDesc', {
                    mode: pendingDanger.mode,
                    port: pendingDanger.port,
                  })
                : pendingDanger.kind === 'process_close'
                  ? t('process:confirm.closeDesc')
                  : pendingDanger.kind === 'process_terminate_tree'
                    ? t('process:confirm.terminateTreeDesc')
                    : t('process:confirm.terminateDesc')
          }
          targetLabel={
            pendingDanger.kind === 'service_stop'
              ? `${pendingDanger.service.serviceName} (${pendingDanger.service.displayName})`
              : `${pendingDanger.name} (PID ${pendingDanger.pid})`
          }
          safety={pendingDanger.kind === 'service_stop' ? null : pendingDanger.safety}
          confirmLabel={
            pendingDanger.kind === 'service_stop'
              ? t('process:actions.stopService')
              : pendingDanger.kind === 'port_release'
                ? t('process:actions.releasePort')
                : pendingDanger.kind === 'process_close'
                  ? t('process:actions.gracefulClose')
                  : pendingDanger.kind === 'process_terminate_tree'
                    ? t('process:actions.terminateTree')
                    : t('process:actions.terminate')
          }
          loading={actionBusy}
          onConfirm={handleConfirmDanger}
        />
      ) : null}
    </div>
  );
}
export default ProcessPage;
