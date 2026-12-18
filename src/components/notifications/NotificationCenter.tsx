import { Bell, BellOff, Check, CheckCheck, Info, Moon, Trash2, X } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/data-display';
import { StatusIcon, type IconStatus } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { translateDynamicKey } from '@/i18n';
import { formatRelativeTime } from '@/i18n/formatters';
import type { NotificationLevel, NotificationRecord } from '@/shared/notifications';
import { cn } from '@/shared/utils/cn';

export interface NotificationBellProps {
  readonly unreadCount: number;
  readonly dndActive: boolean;
  readonly active?: boolean;
  readonly onClick: () => void;
  readonly className?: string;
}

export function NotificationBell({
  unreadCount,
  dndActive,
  active = false,
  onClick,
  className,
}: NotificationBellProps): ReactElement {
  const { t } = useTranslation('desktopIntegration');
  const label = dndActive
    ? t('notifications.bell.dndTooltip', { count: unreadCount })
    : t('notifications.bell.tooltip', { count: unreadCount });

  return (
    <button
      aria-label={label}
      aria-pressed={active}
      className={cn(
        'relative inline-flex h-[calc(var(--dt-statusbar-h)-4px)] items-center gap-1 rounded px-1.5 text-(--dt-font-size-caption) transition-colors hover:bg-accent/70 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--dt-focus-ring)',
        active && 'bg-accent text-foreground',
        className,
      )}
      title={label}
      type="button"
      onClick={onClick}
    >
      {dndActive ? (
        <BellOff aria-hidden="true" className="size-3.5 text-(--dt-status-warning)" />
      ) : (
        <Bell aria-hidden="true" className="size-3.5" />
      )}
      {unreadCount > 0 ? (
        <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-(--dt-brand-primary) px-1 text-[10px] font-semibold leading-tight text-(--dt-action-primary-fg) tabular-nums">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      ) : null}
    </button>
  );
}

export interface NotificationCenterDrawerProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly items: readonly NotificationRecord[];
  readonly dndActive: boolean;
  readonly onToggleDnd: () => Promise<void> | void;
  readonly onMarkRead: (id: string) => void;
  readonly onMarkUnread: (id: string) => void;
  readonly onMarkAllRead: () => void;
  readonly onRemove: (id: string) => void;
  readonly onClearAll: () => void;
  readonly onExecuteAction?: (item: NotificationRecord) => Promise<void> | void;
}

function renderNotificationLevelIcon(level: NotificationLevel): ReactElement {
  if (level === 'info') {
    return <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-(--dt-status-info)" />;
  }
  const status: IconStatus =
    level === 'success' ? 'success' : level === 'warning' ? 'warning' : 'error';
  return <StatusIcon className="mt-0.5 shrink-0" size="sm" status={status} />;
}

export function NotificationCenterDrawer({
  open,
  onOpenChange,
  items,
  dndActive,
  onToggleDnd,
  onMarkRead,
  onMarkUnread,
  onMarkAllRead,
  onRemove,
  onClearAll,
  onExecuteAction,
}: NotificationCenterDrawerProps): ReactElement {
  const { t, i18n } = useTranslation(['desktopIntegration', 'common']);
  const [readFilter, setReadFilter] = useState<'all' | 'unread'>('all');
  const [levelFilter, setLevelFilter] = useState<NotificationLevel | 'all'>('all');

  const unreadCount = useMemo(() => items.filter((i) => !i.read).length, [items]);
  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (readFilter === 'unread' && item.read) return false;
      if (levelFilter !== 'all' && item.level !== levelFilter) return false;
      return true;
    });
  }, [items, levelFilter, readFilter]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup position="right" showCloseButton={false} className="max-w-lg">
        <DialogHeader className="min-w-0">
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="flex items-center gap-2">
              <Bell aria-hidden="true" className="size-4 text-(--dt-brand-primary)" />
              <span>{t('desktopIntegration:notifications.center.title')}</span>
              {unreadCount > 0 ? (
                <Badge size="sm" variant="info">
                  {unreadCount}
                </Badge>
              ) : null}
            </DialogTitle>
            <DialogClose
              aria-label={t('common:actions.close')}
              render={<Button size="icon-xs" variant="ghost" />}
            >
              <X aria-hidden="true" className="size-4" />
            </DialogClose>
          </div>
          <DialogDescription>
            {t('desktopIntegration:notifications.center.description')}
          </DialogDescription>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Button
                size="xs"
                variant={readFilter === 'all' ? 'default' : 'outline'}
                onClick={() => setReadFilter('all')}
              >
                {t('desktopIntegration:notifications.center.filterAll')} ({items.length})
              </Button>
              <Button
                size="xs"
                variant={readFilter === 'unread' ? 'default' : 'outline'}
                onClick={() => setReadFilter('unread')}
              >
                {t('desktopIntegration:notifications.center.filterUnread')} ({unreadCount})
              </Button>
            </div>

            <div className="flex items-center gap-1">
              <Button
                size="xs"
                variant={dndActive ? 'secondary' : 'outline'}
                onClick={() => void onToggleDnd()}
              >
                <Moon aria-hidden="true" className="size-3.5" />
                {dndActive
                  ? t('desktopIntegration:notifications.dnd.activeBadge')
                  : t('desktopIntegration:notifications.dnd.quickToggle')}
              </Button>
              {unreadCount > 0 ? (
                <Button size="xs" variant="ghost" onClick={onMarkAllRead}>
                  <CheckCheck aria-hidden="true" className="size-3.5" />
                  {t('desktopIntegration:notifications.actions.markAllRead')}
                </Button>
              ) : null}
              {items.length > 0 ? (
                <Button size="xs" variant="ghost" onClick={onClearAll}>
                  <Trash2 aria-hidden="true" className="size-3.5" />
                  {t('desktopIntegration:notifications.actions.clearAll')}
                </Button>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 pt-1">
            {(['all', 'info', 'success', 'warning', 'error'] as const).map((lvl) => (
              <Button
                key={lvl}
                size="xs"
                variant={levelFilter === lvl ? 'secondary' : 'ghost'}
                onClick={() => setLevelFilter(lvl)}
              >
                {t(`desktopIntegration:notifications.levels.${lvl}`)}
              </Button>
            ))}
          </div>
        </DialogHeader>

        <DialogPanel scrollFade={false}>
          {filtered.length === 0 ? (
            <EmptyState
              compact
              description={t('desktopIntegration:notifications.center.emptyDescription')}
              title={t('desktopIntegration:notifications.center.emptyTitle')}
            />
          ) : (
            <div className="flex flex-col gap-2">
              {filtered.map((item) => (
                <article
                  key={item.id}
                  className={cn(
                    'flex flex-col gap-1.5 rounded-lg border p-3 transition-colors',
                    item.read
                      ? 'border-(--dt-border-subtle) bg-(--dt-bg-surface)/70'
                      : 'border-(--dt-brand-primary)/35 bg-(--dt-brand-primary)/5',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      {renderNotificationLevelIcon(item.level)}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h4 className="truncate font-medium text-(--dt-font-size-body)">
                            {item.title}
                          </h4>
                          {item.count > 1 ? (
                            <Badge size="sm" variant="secondary">
                              ×{item.count}
                            </Badge>
                          ) : null}
                          <Badge size="sm" variant="outline">
                            {item.moduleId}
                          </Badge>
                        </div>
                        <p className="mt-0.5 break-words text-(--dt-font-size-secondary) text-muted-foreground">
                          {i18n.exists(item.message)
                            ? translateDynamicKey(item.message)
                            : item.message}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button
                        aria-label={
                          item.read
                            ? t('desktopIntegration:notifications.actions.markUnread')
                            : t('desktopIntegration:notifications.actions.markRead')
                        }
                        size="icon-xs"
                        title={
                          item.read
                            ? t('desktopIntegration:notifications.actions.markUnread')
                            : t('desktopIntegration:notifications.actions.markRead')
                        }
                        variant="ghost"
                        onClick={() => (item.read ? onMarkUnread(item.id) : onMarkRead(item.id))}
                      >
                        <Check aria-hidden="true" className="size-3.5" />
                      </Button>
                      <Button
                        aria-label={t('common:actions.remove')}
                        size="icon-xs"
                        title={t('common:actions.remove')}
                        variant="ghost"
                        onClick={() => onRemove(item.id)}
                      >
                        <X aria-hidden="true" className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[11px] text-muted-foreground">
                      {formatRelativeTime(item.updatedAtMs, i18n.language)}
                    </span>

                    {(item.actionCommandId || item.actionRoute) && onExecuteAction ? (
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => void onExecuteAction(item)}
                      >
                        {item.actionLabel ?? t('desktopIntegration:notifications.actions.open')}
                      </Button>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          )}
        </DialogPanel>

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            {t('common:actions.close')}
          </DialogClose>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
