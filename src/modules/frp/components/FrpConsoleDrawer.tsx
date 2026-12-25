import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  History,
  PictureInPicture2,
  RefreshCw,
  Stethoscope,
  Terminal,
} from 'lucide-react';
import { navigateToModule } from '@/app/navigation';
import { LogStream } from '@/components/logs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { toastManager } from '@/components/ui/toast';
import { translateDynamicKey } from '@/i18n';
import { invokeWindowOpen, isTauriRuntime } from '@/shared/ipc';
import { cn } from '@/shared/utils/cn';
import { useFrpStore } from '../stores/useFrpStore';
import { formatFrpDateTime, formatFrpErrorMessage } from '../utils/frpFormatters';
import { DiagnosticResultPanel } from './DiagnosticResultPanel';

export function FrpConsoleDrawer(): ReactElement {
  const { t } = useTranslation('frp');
  const navigate = useNavigate();

  const consoleOpen = useFrpStore((s) => s.consoleOpen);
  const consoleTab = useFrpStore((s) => s.consoleTab);
  const workspaceSection = useFrpStore((s) => s.workspaceSection);
  const profiles = useFrpStore((s) => s.profiles);
  const selectedProfileId = useFrpStore((s) => s.selectedProfileId);
  const logs = useFrpStore((s) => s.logs);
  const diagnostics = useFrpStore((s) => s.diagnostics);
  const diagnosticsRunning = useFrpStore((s) => s.diagnosticsRunning);
  const operations = useFrpStore((s) => s.operations);
  const externalProcesses = useFrpStore((s) => s.externalProcesses);

  const setConsoleOpen = useFrpStore((s) => s.setConsoleOpen);
  const setConsoleTab = useFrpStore((s) => s.setConsoleTab);
  const refreshLogs = useFrpStore((s) => s.refreshLogs);
  const clearLogs = useFrpStore((s) => s.clearLogs);
  const exportLogs = useFrpStore((s) => s.exportLogs);
  const runDiagnostics = useFrpStore((s) => s.runDiagnostics);
  const scanExternalProcesses = useFrpStore((s) => s.scanExternalProcesses);

  const [scopeAll, setScopeAll] = useState(false);

  const activeProfile = profiles.find((p) => p.id === selectedProfileId) ?? profiles[0] ?? null;
  const effectiveProfileFilter =
    !scopeAll && workspaceSection === 'instance' && activeProfile ? activeProfile.id : undefined;

  useEffect(() => {
    if (!consoleOpen || consoleTab !== 'logs') return;
    void refreshLogs(effectiveProfileFilter);
  }, [consoleOpen, consoleTab, effectiveProfileFilter, refreshLogs]);

  const filteredLogs = useMemo(
    () =>
      logs.filter((entry) => !effectiveProfileFilter || entry.profileId === effectiveProfileFilter),
    [logs, effectiveProfileFilter],
  );

  const logItems = useMemo(
    () =>
      filteredLogs.map((l) => ({
        id: l.seq,
        tsMs: l.tsMs,
        level: l.level,
        source: l.source,
        tag: l.proxyName ?? profiles.find((p) => p.id === l.profileId)?.name ?? l.profileId,
        message: l.message,
        hintLabel: l.diagnosticHintId
          ? translateDynamicKey(`frp:rules.${l.diagnosticHintId}.short`, {
              defaultValue: l.diagnosticHintId,
            })
          : null,
      })),
    [filteredLogs, profiles],
  );

  const errorCount = useMemo(
    () => filteredLogs.filter((l) => l.level === 'error').length,
    [filteredLogs],
  );
  const latestLog = filteredLogs.at(-1) ?? null;

  const popOutLogsWindow = async () => {
    if (!isTauriRuntime()) return;
    try {
      await invokeWindowOpen({
        kind: 'utility',
        route: '/frp-logs',
        title: t('logs.popoutWindowTitle'),
        width: 960,
        height: 620,
      });
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    }
  };

  return (
    <section
      aria-label={t('console.ariaLabel')}
      className="flex shrink-0 flex-col border-t border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)]"
    >
      {/* 吸底状态与切换栏（始终可见） */}
      <div className="flex h-9 items-center justify-between gap-2 px-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <Button
            size="icon-xs"
            variant="ghost"
            aria-expanded={consoleOpen}
            aria-label={consoleOpen ? t('console.collapse') : t('console.expand')}
            onClick={() => setConsoleOpen(!consoleOpen)}
          >
            {consoleOpen ? (
              <ChevronDown className="size-3.5" />
            ) : (
              <ChevronUp className="size-3.5" />
            )}
          </Button>

          <button
            type="button"
            onClick={() => {
              if (consoleOpen && consoleTab === 'logs') {
                setConsoleOpen(false);
              } else {
                setConsoleTab('logs');
              }
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-[var(--dt-radius-sm)] px-2 py-1 text-xs transition-colors',
              consoleOpen && consoleTab === 'logs'
                ? 'bg-[var(--dt-brand-primary-soft)] font-medium text-[var(--dt-brand-primary)]'
                : 'text-[var(--dt-text-secondary)] hover:bg-[var(--dt-bg-subtle)]',
            )}
          >
            <Terminal className="size-3.5" />
            <span>{t('console.tabs.logs')}</span>
            {errorCount > 0 ? (
              <Badge variant="error" className="px-1 py-0 text-[10px] tabular-nums">
                {errorCount}
              </Badge>
            ) : null}
          </button>

          <button
            type="button"
            onClick={() => {
              if (consoleOpen && consoleTab === 'diagnostics') {
                setConsoleOpen(false);
              } else {
                setConsoleTab('diagnostics');
              }
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-[var(--dt-radius-sm)] px-2 py-1 text-xs transition-colors',
              consoleOpen && consoleTab === 'diagnostics'
                ? 'bg-[var(--dt-brand-primary-soft)] font-medium text-[var(--dt-brand-primary)]'
                : 'text-[var(--dt-text-secondary)] hover:bg-[var(--dt-bg-subtle)]',
            )}
          >
            <Stethoscope className="size-3.5" />
            <span>{t('console.tabs.diagnostics')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (consoleOpen && consoleTab === 'activity') {
                setConsoleOpen(false);
              } else {
                setConsoleTab('activity');
              }
            }}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-[var(--dt-radius-sm)] px-2 py-1 text-xs transition-colors',
              consoleOpen && consoleTab === 'activity'
                ? 'bg-[var(--dt-brand-primary-soft)] font-medium text-[var(--dt-brand-primary)]'
                : 'text-[var(--dt-text-secondary)] hover:bg-[var(--dt-bg-subtle)]',
            )}
          >
            <History className="size-3.5" />
            <span>{t('console.tabs.activity')}</span>
          </button>

          {!consoleOpen && latestLog ? (
            <button
              type="button"
              onClick={() => setConsoleTab('logs')}
              className="ml-2 hidden min-w-0 max-w-md items-center gap-1.5 truncate font-mono text-[11px] text-[var(--dt-text-muted)] hover:text-[var(--dt-text-primary)] lg:inline-flex"
              title={latestLog.message}
            >
              <span className="truncate">{latestLog.message}</span>
            </button>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {consoleOpen && consoleTab === 'logs' && activeProfile ? (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => setScopeAll((v) => !v)}
              title={t('console.toggleScopeHint')}
            >
              {effectiveProfileFilter
                ? t('console.scopeCurrent', { name: activeProfile.name })
                : t('logs.allProfiles')}
            </Button>
          ) : null}
          <Button
            size="xs"
            variant="ghost"
            onClick={() => navigateToModule(navigate, 'monitor', { focus: 'diagnostics' })}
          >
            <ExternalLink className="size-3" />
            <span className="hidden sm:inline">{t('logs.openNetworkMonitor')}</span>
          </Button>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => void popOutLogsWindow()}
            title={t('logs.popout')}
          >
            <PictureInPicture2 className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* 展开内容区 */}
      {consoleOpen ? (
        <div className="h-[268px] overflow-auto border-t border-[var(--dt-border-subtle)] bg-[var(--dt-bg-canvas)] p-2.5">
          {consoleTab === 'logs' ? (
            <LogStream
              entries={logItems}
              height={210}
              emptyTitle={t('logs.emptyTitle')}
              emptyDescription={t('logs.emptyDesc')}
              searchPlaceholder={t('logs.searchPlaceholder')}
              onRefresh={() => void refreshLogs(effectiveProfileFilter)}
              onClear={() => void clearLogs(effectiveProfileFilter)}
              onExport={async () => {
                const path = await exportLogs(effectiveProfileFilter);
                if (path) {
                  toastManager.add({
                    title: t('logs.exportedToast'),
                    description: path,
                    type: 'success',
                  });
                }
              }}
            />
          ) : null}

          {consoleTab === 'diagnostics' ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[var(--dt-text-muted)]">
                    {t('console.targetInstance')}:
                  </span>
                  <Badge variant="outline">
                    {activeProfile?.name ?? t('profiles.selectPrompt')}
                  </Badge>
                </div>
                <Button
                  size="xs"
                  disabled={!activeProfile || diagnosticsRunning}
                  onClick={async () => {
                    if (!activeProfile) return;
                    try {
                      await runDiagnostics(activeProfile.id);
                    } catch (err) {
                      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
                    }
                  }}
                >
                  <Stethoscope className="size-3.5" />
                  {diagnosticsRunning ? t('diagnostics.running') : t('diagnostics.runNow')}
                </Button>
              </div>
              <DiagnosticResultPanel report={diagnostics} />
            </div>
          ) : null}

          {consoleTab === 'activity' ? (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
              <div className="space-y-2 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] p-3 lg:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">
                    {t('monitoring.externalProcessesTitle')}
                  </span>
                  <Button size="xs" variant="ghost" onClick={() => void scanExternalProcesses()}>
                    <RefreshCw className="size-3" />
                    {translateDynamicKey('common:actions.refresh')}
                  </Button>
                </div>
                {externalProcesses.length === 0 ? (
                  <p className="text-xs text-[var(--dt-text-muted)]">
                    {t('monitoring.noExternalProcesses')}
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--dt-border-subtle)] text-xs">
                    {externalProcesses.map((ep) => (
                      <div key={ep.pid} className="flex items-center justify-between gap-2 py-1.5">
                        <span className="truncate font-mono text-[11px]">
                          PID {ep.pid} · {ep.exePath ?? ep.name}
                        </span>
                        <Badge variant="outline" className="shrink-0 text-[10px]">
                          {t('monitoring.readOnlyExternal')}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] p-3 lg:col-span-7">
                <div className="text-xs font-semibold">{t('history.operationsTitle')}</div>
                {operations.length === 0 ? (
                  <p className="text-xs text-[var(--dt-text-muted)]">{t('history.empty')}</p>
                ) : (
                  <div className="divide-y divide-[var(--dt-border-subtle)] text-xs">
                    {operations.slice(0, 20).map((op) => (
                      <div
                        key={op.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                      >
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="text-[10px] uppercase">
                            {op.targetKind}
                          </Badge>
                          <span className="font-medium">{op.targetName}</span>
                          <Badge variant="secondary" className="text-[10px]">
                            {op.action}
                          </Badge>
                          <span className="truncate text-[var(--dt-text-muted)]">{op.detail}</span>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--dt-text-muted)]">
                          {formatFrpDateTime(op.createdAtMs)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
