'use client';

import { Activity, AlertTriangle, Layers, PanelBottom, PanelRight } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { NotificationBell } from '@/components/notifications';
import { cn } from '@/shared/utils/cn';

export interface StatusBarProps {
  readonly activeModuleLabel: string;
  readonly isDesktopRuntime: boolean;
  readonly backgroundTaskCount: number;
  readonly onOpenTaskCenter?: () => void;
  readonly unreadNotificationCount?: number;
  readonly dndActive?: boolean;
  readonly onOpenNotificationCenter?: () => void;
  readonly shortcutWarningCount?: number;
  readonly onOpenShortcutsSettings?: () => void;
  readonly inspectorOpen: boolean;
  readonly bottomPanelOpen: boolean;
  readonly onToggleInspector: () => void;
  readonly onToggleBottomPanel: () => void;
  readonly themeLabel: string;
  readonly densityLabel: string;
  readonly localeCode: string;
  readonly nativeBackdrop?: string;
  readonly appVersion: string;
  readonly className?: string;
}

/**
 * Concise desktop status bar displaying genuine module context, runtime status,
 * layout panel toggles, and environment version without decorative clutter.
 */
export function StatusBar({
  activeModuleLabel,
  isDesktopRuntime,
  backgroundTaskCount,
  onOpenTaskCenter,
  unreadNotificationCount = 0,
  dndActive = false,
  onOpenNotificationCenter,
  shortcutWarningCount = 0,
  onOpenShortcutsSettings,
  inspectorOpen,
  bottomPanelOpen,
  onToggleInspector,
  onToggleBottomPanel,
  themeLabel,
  densityLabel,
  localeCode,
  nativeBackdrop = 'none',
  appVersion,
  className,
}: StatusBarProps): ReactElement {
  const { t } = useTranslation(['navigation', 'desktopIntegration']);

  return (
    <footer
      className={cn(
        'flex h-6 shrink-0 items-center justify-between gap-3 bg-transparent px-3 text-[11px] text-muted-foreground/85 select-none',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 font-medium text-foreground/90">
          <span
            aria-hidden="true"
            className={cn(
              'size-1.5 rounded-full',
              isDesktopRuntime ? 'bg-(--dt-status-success)' : 'bg-(--dt-status-info)',
            )}
          />
          {activeModuleLabel}
        </span>

        <span aria-hidden="true" className="text-muted-foreground/35">
          ·
        </span>

        <span>{isDesktopRuntime ? t('statusBar.desktopMode') : t('statusBar.browserMode')}</span>

        <button
          className={cn(
            'dt-tabular inline-flex cursor-pointer items-center gap-1 rounded-sm px-1.5 py-0.5 transition-colors hover:bg-(--dt-surface-hover) hover:text-foreground',
            backgroundTaskCount > 0 && 'font-medium text-(--dt-brand-primary)',
          )}
          type="button"
          onClick={onOpenTaskCenter}
        >
          <Activity aria-hidden="true" className="size-3" />
          {t('statusBar.tasksCount', { count: backgroundTaskCount })}
        </button>

        {shortcutWarningCount > 0 ? (
          <button
            className="inline-flex cursor-pointer items-center gap-1 rounded-sm px-1.5 py-0.5 text-(--dt-status-warning) transition-colors hover:bg-(--dt-surface-hover)"
            type="button"
            onClick={onOpenShortcutsSettings}
          >
            <AlertTriangle aria-hidden="true" className="size-3" />
            <span>
              {t('desktopIntegration:shortcuts.statusBarWarning', {
                count: shortcutWarningCount,
              })}
            </span>
          </button>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {onOpenNotificationCenter ? (
          <NotificationBell
            dndActive={dndActive}
            unreadCount={unreadNotificationCount}
            onClick={onOpenNotificationCenter}
          />
        ) : null}
        <button
          aria-pressed={bottomPanelOpen}
          className={cn(
            'inline-flex cursor-pointer items-center gap-1 rounded-sm px-1.5 py-0.5 transition-colors hover:bg-(--dt-surface-hover) hover:text-foreground',
            bottomPanelOpen &&
              'bg-(--dt-surface-base) font-medium text-foreground shadow-2xs ring-1 ring-(--dt-border-subtle)',
          )}
          onClick={onToggleBottomPanel}
          type="button"
        >
          <PanelBottom aria-hidden="true" className="size-3" />
          <span>{t('statusBar.bottomPanel')}</span>
        </button>

        <button
          aria-pressed={inspectorOpen}
          className={cn(
            'inline-flex cursor-pointer items-center gap-1 rounded-sm px-1.5 py-0.5 transition-colors hover:bg-(--dt-surface-hover) hover:text-foreground',
            inspectorOpen &&
              'bg-(--dt-surface-base) font-medium text-foreground shadow-2xs ring-1 ring-(--dt-border-subtle)',
          )}
          onClick={onToggleInspector}
          type="button"
        >
          <PanelRight aria-hidden="true" className="size-3" />
          <span>{t('statusBar.inspector')}</span>
        </button>

        <span aria-hidden="true" className="text-muted-foreground/35">
          ·
        </span>

        <span className="hidden sm:inline">{themeLabel}</span>
        <span className="hidden md:inline">· {densityLabel}</span>
        <span className="font-mono">{localeCode}</span>
        {nativeBackdrop !== 'none' ? (
          <span className="hidden items-center gap-1 font-mono text-foreground/85 lg:inline-flex">
            <Layers aria-hidden="true" className="size-3" />
            {nativeBackdrop}
          </span>
        ) : null}
        <span className="dt-tabular font-mono">v{appVersion}</span>
      </div>
    </footer>
  );
}
