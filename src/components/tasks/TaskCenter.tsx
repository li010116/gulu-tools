import { Activity, Pause, Play, RotateCcw, Square, Trash2, X } from 'lucide-react';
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
import { Progress, ProgressIndicator, ProgressTrack } from '@/components/ui/progress';
import type { ServiceStatusSnapshotDto, TaskItemSnapshotDto, TaskRunStatus } from '@/shared/ipc';
import { getTaskProgressPercent, isActiveTaskStatus, isTerminalTaskStatus } from '@/shared/tasks';
import { cn } from '@/shared/utils/cn';

export interface TaskCenterDrawerProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly tasks: readonly TaskItemSnapshotDto[];
  readonly services: readonly ServiceStatusSnapshotDto[];
  readonly onCancelTask: (taskId: string) => Promise<void> | void;
  readonly onPauseTask: (taskId: string) => Promise<void> | void;
  readonly onResumeTask: (taskId: string) => Promise<void> | void;
  readonly onRetryTask: (taskId: string) => Promise<void> | void;
  readonly onClearCompleted: () => Promise<void> | void;
}

function mapTaskStatusToSemantic(status: TaskRunStatus): IconStatus {
  switch (status) {
    case 'queued':
      return 'idle';
    case 'running':
    case 'pausing':
    case 'cancelling':
      return 'running';
    case 'paused':
      return 'paused';
    case 'completed':
      return 'success';
    case 'failed':
      return 'error';
    case 'cancelled':
    case 'interrupted':
      return 'warning';
    default:
      return 'idle';
  }
}

function mapStatusBadgeVariant(
  status: TaskRunStatus,
): 'info' | 'warning' | 'success' | 'error' | 'secondary' {
  switch (status) {
    case 'running':
    case 'pausing':
    case 'cancelling':
      return 'info';
    case 'paused':
    case 'cancelled':
    case 'interrupted':
      return 'warning';
    case 'completed':
      return 'success';
    case 'failed':
      return 'error';
    default:
      return 'secondary';
  }
}

export function TaskCenterDrawer({
  open,
  onOpenChange,
  tasks,
  services,
  onCancelTask,
  onPauseTask,
  onResumeTask,
  onRetryTask,
  onClearCompleted,
}: TaskCenterDrawerProps): ReactElement {
  const { t } = useTranslation(['desktopIntegration', 'common']);
  const [filter, setFilter] = useState<'all' | 'active'>('all');

  const activeCount = useMemo(
    () => tasks.filter((item) => isActiveTaskStatus(item.status)).length,
    [tasks],
  );
  const hasTerminal = useMemo(
    () => tasks.some((item) => isTerminalTaskStatus(item.status)),
    [tasks],
  );

  const visibleTasks = useMemo(
    () => (filter === 'active' ? tasks.filter((item) => isActiveTaskStatus(item.status)) : tasks),
    [filter, tasks],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup position="right" showCloseButton={false} className="max-w-lg">
        <DialogHeader className="min-w-0">
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="flex items-center gap-2">
              <Activity aria-hidden="true" className="size-4 text-(--dt-brand-primary)" />
              <span>{t('desktopIntegration:tasks.center.title')}</span>
              {activeCount > 0 ? (
                <Badge size="sm" variant="info">
                  {activeCount}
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
          <DialogDescription>{t('desktopIntegration:tasks.center.description')}</DialogDescription>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Button
                size="xs"
                variant={filter === 'all' ? 'default' : 'outline'}
                onClick={() => setFilter('all')}
              >
                {t('desktopIntegration:tasks.center.filterAll')} ({tasks.length})
              </Button>
              <Button
                size="xs"
                variant={filter === 'active' ? 'default' : 'outline'}
                onClick={() => setFilter('active')}
              >
                {t('desktopIntegration:tasks.center.filterActive')} ({activeCount})
              </Button>
            </div>

            {hasTerminal ? (
              <Button size="xs" variant="ghost" onClick={() => void onClearCompleted()}>
                <Trash2 aria-hidden="true" className="size-3.5" />
                {t('desktopIntegration:tasks.actions.clearCompleted')}
              </Button>
            ) : null}
          </div>
        </DialogHeader>

        <DialogPanel scrollFade={false}>
          <div className="flex flex-col gap-4">
            <section className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h3 className="font-medium text-(--dt-font-size-caption) uppercase tracking-wider text-muted-foreground">
                  {t('desktopIntegration:tasks.services.heading')}
                </h3>
                <span className="text-(--dt-font-size-caption) tabular-nums text-muted-foreground">
                  {services.length}
                </span>
              </div>

              {services.length === 0 ? (
                <div className="rounded-lg border border-dashed border-(--dt-border-subtle) px-3 py-2.5 text-(--dt-font-size-caption) text-muted-foreground">
                  {t('desktopIntegration:tasks.services.empty')}
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {services.map((service) => (
                    <div
                      key={service.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-(--dt-border-subtle) bg-(--dt-bg-surface) px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-(--dt-font-size-body)">
                          {service.name}
                        </div>
                        {service.detail ? (
                          <div className="truncate text-(--dt-font-size-caption) text-muted-foreground">
                            {service.detail}
                          </div>
                        ) : null}
                      </div>
                      <Badge
                        size="sm"
                        variant={
                          service.status === 'running'
                            ? 'success'
                            : service.status === 'error'
                              ? 'error'
                              : 'secondary'
                        }
                      >
                        {t(`desktopIntegration:tasks.serviceStatus.${service.status}`)}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="font-medium text-(--dt-font-size-caption) uppercase tracking-wider text-muted-foreground">
                {t('desktopIntegration:tasks.center.tasksHeading')}
              </h3>

              {visibleTasks.length === 0 ? (
                <EmptyState
                  compact
                  description={t('desktopIntegration:tasks.center.emptyDescription')}
                  title={t('desktopIntegration:tasks.center.emptyTitle')}
                />
              ) : (
                <div className="flex flex-col gap-2.5">
                  {visibleTasks.map((task) => {
                    const percent = getTaskProgressPercent(task);
                    const isIndeterminate = task.indeterminate && isActiveTaskStatus(task.status);

                    return (
                      <div
                        key={task.id}
                        className="flex flex-col gap-2 rounded-lg border border-(--dt-border-subtle) bg-(--dt-bg-surface) p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2">
                            <StatusIcon
                              className="mt-0.5 shrink-0"
                              size="sm"
                              status={mapTaskStatusToSemantic(task.status)}
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate font-medium text-(--dt-font-size-body)">
                                  {task.title}
                                </span>
                                {task.isDevSample ? (
                                  <Badge size="sm" variant="outline">
                                    {t('desktopIntegration:tasks.devSample.badge')}
                                  </Badge>
                                ) : null}
                              </div>
                              <p className="text-(--dt-font-size-caption) text-muted-foreground">
                                {task.description}
                              </p>
                            </div>
                          </div>

                          <Badge size="sm" variant={mapStatusBadgeVariant(task.status)}>
                            {t(`desktopIntegration:tasks.status.${task.status}`)}
                          </Badge>
                        </div>

                        {percent !== null ? (
                          <div className="flex items-center gap-2">
                            <Progress className="flex-1" value={percent}>
                              <ProgressTrack>
                                <ProgressIndicator style={{ width: `${percent}%` }} />
                              </ProgressTrack>
                            </Progress>
                            <span className="w-10 text-right text-(--dt-font-size-caption) tabular-nums text-muted-foreground">
                              {percent}%
                            </span>
                          </div>
                        ) : isIndeterminate ? (
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-input">
                              <div className="h-full w-2/5 animate-pulse rounded-full bg-(--dt-brand-primary)" />
                            </div>
                            <span className="text-(--dt-font-size-caption) text-muted-foreground">
                              {t('desktopIntegration:tasks.status.indeterminate')}
                            </span>
                          </div>
                        ) : null}

                        {task.errorMessage ? (
                          <p
                            className={cn(
                              'rounded border border-(--dt-status-error)/30 bg-(--dt-status-error)/8 px-2 py-1 text-(--dt-font-size-caption) text-(--dt-status-error)',
                            )}
                          >
                            {task.errorMessage}
                          </p>
                        ) : null}

                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {task.status === 'running' && task.canPause ? (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() => void onPauseTask(task.id)}
                            >
                              <Pause aria-hidden="true" className="size-3" />
                              {t('desktopIntegration:tasks.actions.pause')}
                            </Button>
                          ) : null}

                          {task.status === 'paused' ? (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() => void onResumeTask(task.id)}
                            >
                              <Play aria-hidden="true" className="size-3" />
                              {t('desktopIntegration:tasks.actions.resume')}
                            </Button>
                          ) : null}

                          {task.canCancel && isActiveTaskStatus(task.status) ? (
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() => void onCancelTask(task.id)}
                            >
                              <Square aria-hidden="true" className="size-3" />
                              {t('desktopIntegration:tasks.actions.cancel')}
                            </Button>
                          ) : null}

                          {task.canRetry &&
                          (task.status === 'failed' || task.status === 'cancelled') ? (
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() => void onRetryTask(task.id)}
                            >
                              <RotateCcw aria-hidden="true" className="size-3" />
                              {t('desktopIntegration:tasks.actions.retry')}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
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
