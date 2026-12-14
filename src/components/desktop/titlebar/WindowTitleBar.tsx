'use client';

import { TerminalSquare } from 'lucide-react';
import {
  useEffect,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuPopup,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/shared/utils/cn';
import { AlwaysOnTopButton, WindowControls } from '../window-controls/WindowControls';

export interface WindowTitleBarProps {
  readonly appName: string;
  readonly windowTitle?: string;
  readonly focused?: boolean;
  readonly maximized?: boolean;
  readonly alwaysOnTop?: boolean;
  readonly showMaximize?: boolean;
  readonly showMinimize?: boolean;
  readonly showPin?: boolean;
  readonly nativeBackdropActive?: boolean;
  readonly onStartDrag?: () => void;
  readonly onMinimize?: () => void;
  readonly onToggleMaximize?: () => void;
  readonly onClose?: () => void;
  readonly onToggleAlwaysOnTop?: () => void;
  readonly leadingSlot?: ReactNode;
  readonly centerSlot?: ReactNode;
  readonly actionsSlot?: ReactNode;
  readonly className?: string;
}

/**
 * Windows-native-inspired custom desktop titlebar:
 * - Clean drag region with double-click maximize/restore.
 * - Active/inactive window dimming synced with OS focus state.
 * - Right-click / Alt+Space system menu fallback for keyboard accessibility.
 * - Separates interactive buttons cleanly from drag hit targets.
 */
export function WindowTitleBar({
  appName,
  windowTitle,
  focused = true,
  maximized = false,
  alwaysOnTop = false,
  showMaximize = true,
  showMinimize = true,
  showPin = true,
  nativeBackdropActive = false,
  onStartDrag,
  onMinimize,
  onToggleMaximize,
  onClose,
  onToggleAlwaysOnTop,
  leadingSlot,
  centerSlot,
  actionsSlot,
  className,
}: WindowTitleBarProps): ReactElement {
  const { t } = useTranslation('navigation');
  const [systemMenuOpen, setSystemMenuOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey && event.code === 'Space') {
        event.preventDefault();
        setSystemMenuOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleDragMouseDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.detail >= 2) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [role="button"], [data-no-drag]')) {
      return;
    }
    onStartDrag?.();
  };

  return (
    <TooltipProvider delay={300}>
      <ContextMenu onOpenChange={setSystemMenuOpen} open={systemMenuOpen}>
        <header
          className={cn(
            'relative z-(--dt-z-header) flex h-9 shrink-0 items-center justify-between bg-transparent select-none transition-colors duration-(--dt-duration-fast)',
            !focused && 'text-muted-foreground',
            className,
          )}
          data-native-backdrop={nativeBackdropActive ? 'true' : undefined}
          data-window-focused={focused ? 'true' : 'false'}
        >
          {/* Left + Center Drag Region */}
          <ContextMenuTrigger
            render={
              <div
                className="flex h-full min-w-0 flex-1 items-center gap-2.5 px-3"
                data-tauri-drag-region
                onDoubleClick={() => {
                  if (showMaximize) {
                    onToggleMaximize?.();
                  }
                }}
                onMouseDown={handleDragMouseDown}
              >
                {leadingSlot}
                <div className="flex min-w-0 items-center gap-2">
                  <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-(--dt-action-primary-bg) text-(--dt-action-primary-fg) shadow-2xs">
                    <TerminalSquare aria-hidden="true" className="size-3" />
                  </span>
                  <span
                    className={cn(
                      'truncate text-(--dt-font-size-caption) font-semibold tracking-tight',
                      focused ? 'text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {appName}
                  </span>
                  {windowTitle && windowTitle !== appName ? (
                    <>
                      <span aria-hidden="true" className="text-muted-foreground/50">
                        /
                      </span>
                      <span className="truncate text-(--dt-font-size-caption) text-muted-foreground">
                        {windowTitle}
                      </span>
                    </>
                  ) : null}
                </div>

                {centerSlot ? (
                  <div
                    className="mx-auto flex min-w-0 max-w-md flex-1 justify-center px-2"
                    data-no-drag="true"
                  >
                    {centerSlot}
                  </div>
                ) : (
                  <div className="flex-1" data-tauri-drag-region />
                )}
              </div>
            }
          />

          {/* Non-draggable Interactive Controls */}
          <div className="flex h-full shrink-0 items-center gap-0.5 ps-1" data-no-drag="true">
            {actionsSlot}
            {showPin && onToggleAlwaysOnTop ? (
              <AlwaysOnTopButton active={alwaysOnTop} onClick={onToggleAlwaysOnTop} />
            ) : null}
            {actionsSlot || (showPin && onToggleAlwaysOnTop) ? (
              <span aria-hidden="true" className="mx-1 h-3.5 w-px bg-(--dt-border-subtle)" />
            ) : null}
            <WindowControls
              canMaximize={showMaximize}
              canMinimize={showMinimize}
              maximized={maximized}
              onClose={() => onClose?.()}
              onMinimize={() => onMinimize?.()}
              onToggleMaximize={() => onToggleMaximize?.()}
            />
          </div>
        </header>

        <ContextMenuPopup>
          {showMaximize && onToggleMaximize ? (
            <ContextMenuItem onClick={onToggleMaximize}>
              {maximized ? t('window.restore') : t('window.maximize')}
            </ContextMenuItem>
          ) : null}
          {showMinimize && onMinimize ? (
            <ContextMenuItem onClick={onMinimize}>{t('window.minimize')}</ContextMenuItem>
          ) : null}
          {showPin && onToggleAlwaysOnTop ? (
            <ContextMenuItem onClick={onToggleAlwaysOnTop}>
              {alwaysOnTop ? t('window.unpinTop') : t('window.pinTop')}
            </ContextMenuItem>
          ) : null}
          <ContextMenuSeparator />
          {onClose ? (
            <ContextMenuItem onClick={onClose} variant="destructive">
              {t('window.close')}
            </ContextMenuItem>
          ) : null}
        </ContextMenuPopup>
      </ContextMenu>
    </TooltipProvider>
  );
}
