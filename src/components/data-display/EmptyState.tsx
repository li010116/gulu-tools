'use client';

import { Inbox, SearchX } from 'lucide-react';
import type * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { cn } from '@/shared/utils/cn';

export interface EmptyStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  /** 主标题，默认回退至 `common:states.empty` */
  title?: React.ReactNode;
  /** 描述信息 */
  description?: React.ReactNode;
  /** 图标 */
  icon?: React.ReactNode;
  /** 底部操作区 */
  action?: React.ReactNode;
  /** 紧凑模式适合卡片或面板内嵌 */
  compact?: boolean;
}

/**
 * 空状态组件，基于官方 coss ui Empty 组合。
 */
export function EmptyState({
  title,
  description,
  icon,
  action,
  compact = false,
  className,
  ...props
}: EmptyStateProps): React.ReactElement {
  const { t } = useTranslation('common');

  return (
    <Empty
      className={cn(compact && 'py-(--dt-space-panel)', className)}
      data-slot="empty-state"
      {...props}
    >
      <EmptyHeader>
        <EmptyMedia variant="icon">{icon ?? <Inbox aria-hidden="true" />}</EmptyMedia>
        <EmptyTitle>{title ?? t('states.empty')}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

export interface NoResultsProps extends Omit<EmptyStateProps, 'action'> {
  /** 点击重置筛选条件回调；若提供则自动渲染清除操作按钮 */
  onReset?: () => void;
  /** 自定义重置按钮文案 */
  resetLabel?: string;
  /** 自定义底部操作节点 */
  action?: React.ReactNode;
}

/**
 * 搜索或筛选无结果状态组件。
 */
export function NoResults({
  title,
  description,
  icon,
  onReset,
  resetLabel,
  action,
  compact = true,
  ...props
}: NoResultsProps): React.ReactElement {
  const { t } = useTranslation('common');

  return (
    <EmptyState
      action={
        action ??
        (onReset ? (
          <Button onClick={onReset} size="sm" variant="outline">
            {resetLabel ?? t('actions.clear')}
          </Button>
        ) : undefined)
      }
      compact={compact}
      data-slot="no-results"
      description={description}
      icon={icon ?? <SearchX aria-hidden="true" />}
      title={title ?? t('states.noResults')}
      {...props}
    />
  );
}
