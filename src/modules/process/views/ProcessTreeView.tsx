'use client';

import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  RefreshCw,
  Skull,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/data-display';
import { LoadingState } from '@/components/feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input-extras';
import { Panel } from '@/components/ui/panel';
import { ScrollArea } from '@/components/ui/scroll-area';
import { formatNumber } from '@/i18n/formatters';
import type { ProcessTreeNodeDto } from '@/shared/ipc';
import { cn } from '@/shared/utils/cn';
import type { MemoryUnitMode } from '../types/processTypes';
import { formatMemoryBytes } from '../utils/processFormatters';
import { ProcessIconBadge } from '../components/ProcessBadges';

export interface ProcessTreeViewProps {
  readonly nodes: readonly ProcessTreeNodeDto[];
  readonly loading: boolean;
  readonly iconsByExePath: Readonly<Record<string, string | null>>;
  readonly memoryUnit: MemoryUnitMode;
  readonly selectedPid: number | null;
  readonly onRefreshTree: () => void;
  readonly onInspectPid: (pid: number) => void;
  readonly onRequestTerminateTree: (node: ProcessTreeNodeDto) => void;
  readonly onRequestIcons: (paths: readonly string[]) => void;
}

interface FlatTreeRow {
  readonly node: ProcessTreeNodeDto;
  readonly depth: number;
  readonly hasChildren: boolean;
}

function collectAllParentPids(nodes: readonly ProcessTreeNodeDto[], out: Set<number>): void {
  for (const node of nodes) {
    if (node.children.length > 0) {
      out.add(node.pid);
      collectAllParentPids(node.children, out);
    }
  }
}

function filterTreeAndExpand(
  nodes: readonly ProcessTreeNodeDto[],
  query: string,
  expanded: Set<number>,
): readonly ProcessTreeNodeDto[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;

  const walk = (node: ProcessTreeNodeDto): ProcessTreeNodeDto | null => {
    const matchedChildren = node.children
      .map(walk)
      .filter((c): c is ProcessTreeNodeDto => c !== null);
    const selfMatches = node.name.toLowerCase().includes(q) || String(node.pid).includes(q);
    if (!selfMatches && matchedChildren.length === 0) {
      return null;
    }
    if (matchedChildren.length > 0) {
      expanded.add(node.pid);
    }
    return {
      ...node,
      children: matchedChildren,
    };
  };

  return nodes.map(walk).filter((n): n is ProcessTreeNodeDto => n !== null);
}

export function ProcessTreeView({
  nodes,
  loading,
  iconsByExePath,
  memoryUnit,
  selectedPid,
  onRefreshTree,
  onInspectPid,
  onRequestTerminateTree,
  onRequestIcons,
}: ProcessTreeViewProps): ReactElement {
  const { t, i18n } = useTranslation(['process', 'common']);
  const locale = i18n.language;

  const [searchQuery, setSearchQuery] = useState('');
  const [expandedPids, setExpandedPids] = useState<Set<number> | null>(null);

  const defaultExpandedPids = useMemo(() => {
    const initial = new Set<number>();
    for (const root of nodes) {
      if (root.children.length > 0) {
        initial.add(root.pid);
      }
    }
    return initial;
  }, [nodes]);

  const activeExpandedPids = expandedPids ?? defaultExpandedPids;

  const { visibleRows } = useMemo(() => {
    const effectiveExpanded = new Set(activeExpandedPids);
    const effectiveNodes = searchQuery.trim()
      ? filterTreeAndExpand(nodes, searchQuery, effectiveExpanded)
      : nodes;

    const flat: FlatTreeRow[] = [];
    const flatten = (list: readonly ProcessTreeNodeDto[], depth: number) => {
      for (const node of list) {
        const hasChildren = node.children.length > 0;
        flat.push({ node, depth, hasChildren });
        if (hasChildren && effectiveExpanded.has(node.pid)) {
          flatten(node.children, depth + 1);
        }
      }
    };
    flatten(effectiveNodes, 0);
    return { visibleRows: flat };
  }, [activeExpandedPids, nodes, searchQuery]);

  useEffect(() => {
    const paths = visibleRows
      .map((r) => r.node.exePath)
      .filter((p): p is string => Boolean(p))
      .slice(0, 60);
    if (paths.length > 0) onRequestIcons(paths);
  }, [onRequestIcons, visibleRows]);

  const toggleExpand = (pid: number) => {
    setExpandedPids((prev) => {
      const next = new Set(prev ?? defaultExpandedPids);
      if (next.has(pid)) next.delete(pid);
      else next.add(pid);
      return next;
    });
  };

  const expandAll = () => {
    const next = new Set<number>();
    collectAllParentPids(nodes, next);
    setExpandedPids(next);
  };

  const collapseAll = () => setExpandedPids(new Set());

  return (
    <Panel className="flex min-h-0 flex-1 flex-col overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--dt-border-subtle) px-3 py-2">
        <div className="flex items-center gap-2">
          <div className="w-64">
            <SearchInput
              size="sm"
              value={searchQuery}
              onValueChange={setSearchQuery}
              placeholder={t('process:tree.searchPlaceholder')}
              aria-label={t('process:tree.searchPlaceholder')}
            />
          </div>
          <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
            {t('process:tree.visibleCount', { count: visibleRows.length })}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="xs" variant="outline" onClick={expandAll}>
            <ChevronsUpDown className="size-3.5" aria-hidden="true" />
            {t('process:tree.expandAll')}
          </Button>
          <Button size="xs" variant="outline" onClick={collapseAll}>
            <ChevronsDownUp className="size-3.5" aria-hidden="true" />
            {t('process:tree.collapseAll')}
          </Button>
          <Button size="xs" variant="outline" onClick={onRefreshTree}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            {t('common:actions.refresh')}
          </Button>
        </div>
      </div>

      {loading && nodes.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <LoadingState />
        </div>
      ) : visibleRows.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState title={t('process:tree.emptyTitle')} />
        </div>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <div className="divide-y divide-(--dt-border-subtle)/60 text-xs">
            {visibleRows.map(({ node, depth, hasChildren }) => {
              const isExpanded = activeExpandedPids.has(node.pid) || Boolean(searchQuery.trim());
              const isSelected = selectedPid === node.pid;
              return (
                <div
                  key={node.pid}
                  onClick={() => onInspectPid(node.pid)}
                  className={cn(
                    'flex h-(--dt-table-row-h) cursor-pointer items-center justify-between gap-2 px-3 transition-colors',
                    isSelected ? 'bg-primary/12' : 'hover:bg-muted/45',
                  )}
                >
                  <div
                    className="flex min-w-0 flex-1 items-center gap-1.5"
                    style={{ paddingLeft: `${depth * 18}px` }}
                  >
                    {hasChildren ? (
                      <button
                        type="button"
                        aria-label={isExpanded ? 'Collapse' : 'Expand'}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExpand(node.pid);
                        }}
                        className="inline-flex size-5 shrink-0 items-center justify-center rounded hover:bg-muted"
                      >
                        {isExpanded ? (
                          <ChevronDown className="size-3.5" />
                        ) : (
                          <ChevronRight className="size-3.5" />
                        )}
                      </button>
                    ) : (
                      <span className="inline-block size-5 shrink-0" />
                    )}

                    <ProcessIconBadge
                      iconDataUrl={node.exePath ? iconsByExePath[node.exePath] : undefined}
                      alt={node.name}
                    />
                    <span className="truncate font-medium text-foreground">{node.name}</span>
                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                      {node.pid}
                    </span>
                    {node.parentStatus === 'pidReusedOrUnverified' ? (
                      <Badge size="sm" variant="warning">
                        {t('process:tree.pidReuseWarning')}
                      </Badge>
                    ) : null}
                    {node.listeningPortCount > 0 ? (
                      <Badge size="sm" variant="success" className="font-mono">
                        {`${node.listeningPortCount}p`}
                      </Badge>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <span className="w-16 text-right font-mono tabular-nums text-muted-foreground">
                      {node.cpuTotalPercent !== null
                        ? `${formatNumber(node.cpuTotalPercent, locale, { maximumFractionDigits: 1 })}%`
                        : '—'}
                    </span>
                    <span className="w-20 text-right font-mono tabular-nums text-muted-foreground">
                      {formatMemoryBytes(node.workingSetBytes, memoryUnit, locale)}
                    </span>
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={node.isCriticalBlocked || node.isSelf}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRequestTerminateTree(node);
                      }}
                    >
                      <Skull className="size-3.5 text-destructive" aria-hidden="true" />
                      {t('process:actions.terminateTree')}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </Panel>
  );
}
