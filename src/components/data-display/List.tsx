'use client';

import * as React from 'react';
import { cn } from '@/shared/utils/cn';

export interface ListProps extends React.HTMLAttributes<HTMLUListElement> {
  /** 是否显示分隔线 */
  divided?: boolean;
  /** 是否显示外框 */
  bordered?: boolean;
}

/**
 * 结构化列表容器，默认适配应用密度规范。
 */
export function List({
  className,
  divided = true,
  bordered = true,
  children,
  ...props
}: ListProps): React.ReactElement {
  return (
    <ul
      className={cn(
        'flex flex-col overflow-hidden bg-card text-card-foreground',
        bordered && 'rounded-md border border-border',
        divided && 'divide-y divide-border/80',
        className,
      )}
      data-slot="list"
      {...props}
    >
      {children}
    </ul>
  );
}

export interface ListItemProps extends Omit<React.LiHTMLAttributes<HTMLLIElement>, 'onSelect'> {
  /** 选中态 */
  selected?: boolean;
  /** 禁用态 */
  disabled?: boolean;
  /** 若提供则条目具备交互与键盘激活能力 */
  onSelect?: () => void;
  /** 左侧图标/媒体 */
  leading?: React.ReactNode;
  /** 次级说明 */
  description?: React.ReactNode;
  /** 右侧附加内容或操作 */
  trailing?: React.ReactNode;
}

/**
 * 列表条目，行高绑定 `--dt-list-item-h`，支持键盘导航与选中状态。
 */
export function ListItem({
  className,
  selected = false,
  disabled = false,
  onSelect,
  leading,
  description,
  trailing,
  children,
  onKeyDown,
  onClick,
  ...props
}: ListItemProps): React.ReactElement {
  const interactive = Boolean(onSelect) && !disabled;

  return (
    <li
      aria-disabled={disabled || undefined}
      aria-selected={selected || undefined}
      className={cn(
        'flex min-h-(--dt-list-item-h) items-center justify-between gap-(--dt-space-inline) px-(--dt-space-panel) py-1.5 text-(--dt-font-size-body) outline-none transition-colors motion-reduce:transition-none',
        interactive &&
          'cursor-pointer hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        selected && 'bg-primary/10 text-foreground',
        disabled && 'pointer-events-none opacity-55',
        className,
      )}
      data-selected={selected || undefined}
      data-slot="list-item"
      onClick={(e) => {
        onClick?.(e);
        if (interactive) {
          onSelect?.();
        }
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (interactive && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onSelect?.();
        }
      }}
      tabIndex={interactive ? 0 : undefined}
      {...props}
    >
      <div className="flex min-w-0 flex-1 items-center gap-(--dt-space-toolbar-gap)">
        {leading && (
          <span
            aria-hidden="true"
            className="inline-flex shrink-0 items-center text-muted-foreground [&_svg]:size-4"
          >
            {leading}
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-medium text-foreground">{children}</span>
          {description && (
            <span className="truncate text-(--dt-font-size-caption) text-muted-foreground">
              {description}
            </span>
          )}
        </div>
      </div>
      {trailing && (
        <div className="flex shrink-0 items-center gap-2 text-(--dt-font-size-secondary) text-muted-foreground">
          {trailing}
        </div>
      )}
    </li>
  );
}

export interface KeyValueItem {
  key: React.ReactNode;
  value: React.ReactNode;
  /** 是否使用等宽字体与等宽数字展示值 */
  mono?: boolean;
}

export interface KeyValueListProps extends React.HTMLAttributes<HTMLDListElement> {
  items: readonly KeyValueItem[];
  /** 排列方向：行内左右对照或上下堆叠 */
  layout?: 'horizontal' | 'stacked';
  bordered?: boolean;
}

/**
 * 键值对与属性检查列表（兼容 Inspector 面板），行高绑定 `--dt-inspector-row-h`。
 */
export function KeyValueList({
  items,
  layout = 'horizontal',
  bordered = true,
  className,
  ...props
}: KeyValueListProps): React.ReactElement {
  return (
    <dl
      className={cn(
        'divide-y divide-border/80 bg-card text-card-foreground',
        bordered && 'rounded-md border border-border',
        className,
      )}
      data-slot="key-value-list"
      {...props}
    >
      {items.map((item, idx) => (
        <div
          className={cn(
            'min-h-(--dt-inspector-row-h) px-(--dt-space-panel) py-1.5',
            layout === 'horizontal'
              ? 'grid grid-cols-[minmax(8rem,36%)_minmax(0,1fr)] items-center gap-(--dt-space-inline)'
              : 'flex flex-col justify-center gap-0.5',
          )}
          key={String(idx)}
        >
          <dt className="truncate text-(--dt-font-size-caption) font-medium text-muted-foreground">
            {item.key}
          </dt>
          <dd
            className={cn(
              'min-w-0 break-words text-(--dt-font-size-body) text-foreground dt-tabular',
              item.mono && 'font-mono text-(--dt-font-size-mono)',
            )}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export { KeyValueList as PropertyList };
export type { KeyValueListProps as PropertyListProps };
