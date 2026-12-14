/**
 * @source Devl Official Component — Overflow Breadcrumb
 * @url https://devl.dev/components/overflow-breadcrumb
 * Adapted for Desktop Tools Density Tokens and i18n.
 */
'use client';

import { ChevronRightIcon, EllipsisIcon, FolderIcon, PencilIcon } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { type KeyboardEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { i18n } from '@/i18n';
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '@/components/ui/menu';
import { cn } from '@/shared/utils/cn';

export interface Crumb {
  id: string;
  label: string;
  icon?: ReactNode;
}

export interface OverflowBreadcrumbProps {
  segments: Crumb[];
  onNavigate?: (crumb: Crumb, index: number) => void;
  onRename?: (label: string) => void;
  maxCurrentWidth?: number;
  className?: string;
}

const SEP = 20;
const MORE = 28;

export function OverflowBreadcrumb({
  segments,
  onNavigate,
  onRename,
  maxCurrentWidth = 200,
  className,
}: OverflowBreadcrumbProps) {
  const reduce = useReducedMotion();
  const navRef = useRef<HTMLElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [sizes, setSizes] = useState<number[]>([]);
  const [editing, setEditing] = useState(false);

  useLayoutEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Measure every crumb once, offstage, so collapsing never depends on what is currently shown.
  const segmentSignature = segments.map((s) => s.label).join('\u0000');
  useLayoutEffect(() => {
    const row = measureRef.current;
    if (!row) return;
    setSizes(Array.from(row.children, (c) => (c as HTMLElement).offsetWidth));
  }, [segmentSignature]);

  const n = segments.length;
  const lastIndex = n - 1;
  let shown = segments.map((_, i) => i);
  if (sizes.length === n && width > 0 && n > 2) {
    const current = Math.min(sizes[lastIndex] ?? 0, maxCurrentWidth) + (onRename ? 18 : 0);
    const all = current + sizes.slice(0, lastIndex).reduce((a, b) => a + b + SEP, 0);
    if (all > width) {
      let budget = width - current - MORE - SEP;
      const keep = new Set<number>([lastIndex]);
      if ((sizes[0] ?? 0) + SEP <= budget) {
        keep.add(0);
        budget -= (sizes[0] ?? 0) + SEP;
      }
      for (let i = lastIndex - 1; i >= 1; i--) {
        const sizeVal = sizes[i] ?? 0;
        if (sizeVal + SEP > budget) break;
        keep.add(i);
        budget -= sizeVal + SEP;
      }
      shown = [...keep].sort((a, b) => a - b);
    }
  }
  const hidden = segments.map((_, i) => i).filter((i) => i !== lastIndex && !shown.includes(i));
  const moreAt = hidden.length ? (shown[0] === 0 ? 1 : 0) : -1;

  type Slot = { key: string; kind: 'crumb'; index: number } | { key: string; kind: 'more' };
  const slots: Slot[] = shown.flatMap((i) => {
    const seg = segments[i];
    return seg ? [{ key: seg.id, kind: 'crumb' as const, index: i }] : [];
  });
  if (moreAt >= 0) slots.splice(moreAt, 0, { key: '__more', kind: 'more' });

  const ease = [0.23, 1, 0.32, 1] as const;
  const item = {
    layout: reduce ? false : ('position' as const),
    initial: reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.96, transition: { duration: 0.1 } },
    transition: { duration: 0.18, ease },
  };

  return (
    <nav
      aria-label={i18n.t('common:breadcrumb.ariaLabel')}
      className={cn('relative min-w-0', className)}
      ref={navRef}
    >
      <div
        aria-hidden
        className="pointer-events-none invisible absolute inset-x-0 top-0 h-0 overflow-hidden"
      >
        <div className="flex w-max whitespace-nowrap" ref={measureRef}>
          {segments.map((s) => (
            <span
              className="flex h-7 items-center gap-1.5 px-1.5 font-medium text-sm [&_svg]:size-4"
              key={s.id}
            >
              {s.icon}
              {s.label}
            </span>
          ))}
        </div>
      </div>
      <ol className="flex min-w-0 items-center">
        <AnimatePresence initial={false} mode="popLayout">
          {slots.map((slot, k) => {
            const sep = k > 0 && (
              <ChevronRightIcon
                aria-hidden
                className="mx-0.5 size-4 shrink-0 text-muted-foreground/60"
              />
            );
            if (slot.kind === 'more') {
              return (
                <motion.li className="flex shrink-0 items-center" key={slot.key} {...item}>
                  {sep}
                  <Menu>
                    <MenuTrigger
                      aria-label={i18n.t('common:breadcrumb.showMore', { count: hidden.length })}
                      className="relative flex h-(--dt-control-h-xs) w-(--dt-control-h-xs) cursor-pointer items-center justify-center rounded-md before:absolute before:-inset-y-1 before:inset-x-0 text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-accent data-popup-open:text-foreground"
                    >
                      <EllipsisIcon className="size-4" />
                    </MenuTrigger>
                    <MenuPopup
                      align="start"
                      className="min-w-48 transition-[scale,opacity] duration-150 ease-out data-ending-style:opacity-0 data-starting-style:scale-[0.96] data-starting-style:opacity-0"
                      sideOffset={6}
                    >
                      {hidden.map((i, depth) => {
                        const seg = segments[i];
                        if (!seg) return null;
                        return (
                          <MenuItem key={seg.id} onClick={() => onNavigate?.(seg, i)}>
                            <span
                              className="flex items-center gap-2"
                              style={{ paddingInlineStart: depth * 10 }}
                            >
                              {seg.icon ?? <FolderIcon className="size-4 text-muted-foreground" />}
                              {seg.label}
                            </span>
                          </MenuItem>
                        );
                      })}
                    </MenuPopup>
                  </Menu>
                </motion.li>
              );
            }
            const s = segments[slot.index];
            if (!s) return null;
            const isLast = slot.index === lastIndex;
            return (
              <motion.li
                className={cn('flex items-center', isLast ? 'min-w-0' : 'shrink-0')}
                key={slot.key}
                {...item}
              >
                {sep}
                {isLast ? (
                  <CurrentCrumb
                    crumb={s}
                    editing={editing}
                    maxWidth={maxCurrentWidth}
                    onEdit={onRename ? setEditing : undefined}
                    onRename={(label) => {
                      setEditing(false);
                      if (label && label !== s.label) onRename?.(label);
                    }}
                  />
                ) : (
                  <button
                    className="relative flex h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 before:absolute before:-inset-y-1 before:inset-x-0 font-medium text-muted-foreground text-sm outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4"
                    onClick={() => onNavigate?.(s, slot.index)}
                    type="button"
                  >
                    {s.icon}
                    {s.label}
                  </button>
                )}
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ol>
    </nav>
  );
}

function CrumbRenameInput({
  initialValue,
  maxWidth,
  onFinish,
}: {
  initialValue: string;
  maxWidth: number;
  onFinish: (commit: boolean, draftValue: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(initialValue);
  const cancelled = useRef(false);

  useLayoutEffect(() => {
    cancelled.current = false;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const commitOrCancel = (commit: boolean) => {
    if (cancelled.current) return;
    cancelled.current = true;
    onFinish(commit, draft);
  };

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitOrCancel(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      commitOrCancel(false);
    }
  };

  return (
    <input
      aria-label={i18n.t('common:breadcrumb.pageName')}
      className="h-(--dt-control-h-xs) min-w-16 rounded-md border bg-background px-1.5 font-medium text-foreground text-(--dt-font-size-body) outline-none ring-ring/30 [field-sizing:content] focus:border-ring focus:ring-2"
      maxLength={60}
      onBlur={() => commitOrCancel(true)}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={onKey}
      ref={inputRef}
      style={{ maxWidth }}
      value={draft}
    />
  );
}

function CurrentCrumb({
  crumb,
  editing,
  maxWidth,
  onEdit,
  onRename,
}: {
  crumb: Crumb;
  editing: boolean;
  maxWidth: number;
  onEdit?: (on: boolean) => void;
  onRename: (label: string) => void;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);

  if (editing) {
    return (
      <CrumbRenameInput
        initialValue={crumb.label}
        maxWidth={maxWidth}
        onFinish={(commit, draftValue) => {
          onRename(commit ? draftValue.trim() : crumb.label);
          requestAnimationFrame(() => buttonRef.current?.focus());
        }}
      />
    );
  }

  const content = (
    <>
      {crumb.icon}
      <span className="truncate">{crumb.label}</span>
    </>
  );

  if (!onEdit) {
    return (
      <span
        aria-current="page"
        className="flex h-7 min-w-0 items-center gap-1.5 px-1.5 font-medium text-foreground text-sm [&_svg]:size-4"
        style={{ maxWidth }}
      >
        {content}
      </span>
    );
  }

  return (
    <button
      aria-current="page"
      aria-label={`${crumb.label}, ${i18n.t('common:actions.rename')}`}
      className="group/cur relative flex h-(--dt-control-h-xs) min-w-0 cursor-text before:absolute before:-inset-y-1 before:inset-x-0 items-center gap-1.5 rounded-md px-1.5 font-medium text-foreground text-(--dt-font-size-body) outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4"
      onClick={() => onEdit(true)}
      ref={buttonRef}
      style={{ maxWidth: maxWidth + 22 }}
      title={i18n.t('common:actions.rename')}
      type="button"
    >
      {content}
      <PencilIcon className="size-3! shrink-0 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover/cur:opacity-100 group-focus-visible/cur:opacity-100" />
    </button>
  );
}
