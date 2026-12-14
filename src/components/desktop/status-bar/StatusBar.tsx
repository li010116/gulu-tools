'use client';

import { Activity, Layers, PanelBottom, PanelRight } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/utils/cn';

export interface StatusBarProps {
  readonly activeModuleLabel: string;
  readonly isDesktopRuntime: boolean;
  readonly backgroundTaskCount: number;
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
  const { t } = useTranslation('navigation');

  return (
    <footer
      className={cn(
        'flex h-7 shrink-0 items-center justify-between gap-3 border-t border-(--dt-border-default) bg-(--dt-surface-subtle) px-3 text-[11px] text-muted-foreground select-none',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
          <span
            aria-hidden="true"
            className={cn(
              'size-1.5 rounded-full',
              isDesktopRuntime ? 'bg-(--dt-status-success)' : 'bg-(--dt-status-info)',
            )}
          />
          {activeModuleLabel}
        </span>

        <span aria-hidden="true" className="text-border">
          |
        </span>

        <span>{isDesktopRuntime ? t('statusBar.desktopMode') : t('statusBar.browserMode')}</span>

        <span className="dt-tabular inline-flex items-center gap-1">
          <Activity aria-hidden="true" className="size-3" />
          {t('statusBar.tasksCount', { count: backgroundTaskCount })}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          aria-pressed={bottomPanelOpen}
          className={cn(
            'inline-flex cursor-pointer items-center gap-1 rounded-xs px-1.5 py-0.5 transition-colors hover:bg-(--dt-surface-hover) hover:text-foreground',
            bottomPanelOpen && 'bg-(--dt-brand-primary-soft) text-primary',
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
            'inline-flex cursor-pointer items-center gap-1 rounded-xs px-1.5 py-0.5 transition-colors hover:bg-(--dt-surface-hover) hover:text-foreground',
            inspectorOpen && 'bg-(--dt-brand-primary-soft) text-primary',
          )}
          onClick={onToggleInspector}
          type="button"
        >
          <PanelRight aria-hidden="true" className="size-3" />
          <span>{t('statusBar.inspector')}</span>
        </button>

        <span aria-hidden="true" className="text-border">
          |
        </span>

        <span className="hidden sm:inline">{themeLabel}</span>
        <span className="hidden md:inline">· {densityLabel}</span>
        <span className="font-mono">{localeCode}</span>
        {nativeBackdrop !== 'none' ? (
          <span className="hidden items-center gap-1 font-mono text-primary lg:inline-flex">
            <Layers aria-hidden="true" className="size-3" />
            {nativeBackdrop}
          </span>
        ) : null}
        <span className="dt-tabular font-mono">v{appVersion}</span>
      </div>
    </footer>
  );
}
