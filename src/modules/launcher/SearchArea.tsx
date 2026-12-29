import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FolderOpen, HardDrive, Plus, RefreshCw, SlidersHorizontal, Square, X } from 'lucide-react';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import type { useAreaScan } from './useAreaScan';
import { operation } from '@/shared/ipc/launcher';
import { formatNumber } from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';
import {
  isSubdirectoryOf,
  shortenPath,
  localFolder,
  parseExtensionList,
  parseSizeBytes,
  parseUtcDateSeconds,
  type SearchArea,
} from './providers';

export interface FilterDraft {
  area?: SearchArea;
  exts: string[];
  excludeDirs: string[];
  nameOnly: boolean;
  category: string;
  minSize: string;
  maxSize: string;
  after: string;
  before: string;
}

export interface LocationsInfo {
  drives: string[];
  folders: string[];
  indexedRoots?: string[];
  exclusions?: string[];
}

export function AreaDialog({
  initial,
  overlay,
  onApply,
  onClose,
}: {
  initial: FilterDraft;
  overlay: boolean;
  onApply: (next: FilterDraft) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('launcher');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const [path, edit] = useState(initial.area?.path || '');
  const [extText, setExtText] = useState(initial.exts.map((e) => e.replace(/^\./, '')).join(', '));
  const [shallow, setShallow] = useState(initial.area?.shallow ?? false);
  const [scan, setScan] = useState(initial.area?.scan ?? false);
  const [excludeDirs, setExcludeDirs] = useState<string[]>(initial.excludeDirs);
  const [excludeInput, setExcludeInput] = useState('');
  const [nameOnly, setNameOnly] = useState(initial.nameOnly);
  const [category, setCategory] = useState(initial.category);
  const [minSize, setMinSize] = useState(initial.minSize);
  const [maxSize, setMaxSize] = useState(initial.maxSize);
  const [after, setAfter] = useState(initial.after);
  const [before, setBefore] = useState(initial.before);
  const [locations, setLocations] = useState<LocationsInfo>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let live = true;
    void operation<LocationsInfo>('locations', '')
      .then((data) => {
        if (live) setLocations(data);
      })
      .catch(() => {
        if (live) setError(t('unavailable'));
      });
    return () => {
      live = false;
    };
  }, [t]);

  const normalized = localFolder(path);

  const choose = (v: string) => {
    edit(v);
    setError('');
    const norm = localFolder(v);
    // Drive roots require explicit user opt-in; specific subfolders default to temporary scan.
    setScan(norm.length > 3);
    if (!norm) {
      setShallow(false);
      setExcludeDirs([]);
    } else {
      setExcludeDirs((prev) => prev.filter((d) => isSubdirectoryOf(d, norm)));
    }
  };

  const pick = async () => {
    setPending(true);
    try {
      const folder = await operation<string | null>('folderPick', t('chooseArea'));
      if (folder) choose(folder);
    } catch {
      setError(t('unavailable'));
    } finally {
      setPending(false);
    }
  };

  const addExclude = () => {
    if (!normalized) {
      setError(t('issue.excludeWithoutIn'));
      return;
    }
    const candidate = localFolder(excludeInput);
    if (!candidate || !isSubdirectoryOf(candidate, normalized)) {
      setError(t('issue.excludeOutOfBounds'));
      return;
    }
    if (!excludeDirs.some((d) => d.toLowerCase() === candidate.toLowerCase())) {
      setExcludeDirs((prev) => [...prev, candidate]);
    }
    setExcludeInput('');
    setError('');
  };

  const apply = async () => {
    let parsedExts: string[] = [];
    if (extText.trim()) {
      const list = parseExtensionList(extText);
      if (!list) {
        setError(t('badExtension'));
        return;
      }
      parsedExts = list;
    }

    const minBytes = minSize.trim() ? parseSizeBytes(minSize) : null;
    if (minSize.trim() && minBytes === null) {
      setError(t('issue.invalidSize'));
      return;
    }
    const maxBytes = maxSize.trim() ? parseSizeBytes(maxSize) : null;
    if (maxSize.trim() && maxBytes === null) {
      setError(t('issue.invalidSize'));
      return;
    }
    if (
      (maxBytes !== null && maxBytes === 0) ||
      (minBytes !== null && maxBytes !== null && minBytes + 1 >= maxBytes)
    ) {
      setError(t('issue.emptySizeRange'));
      return;
    }

    const afterSec = after.trim() ? parseUtcDateSeconds(after) : null;
    if (after.trim() && afterSec === null) {
      setError(t('issue.invalidDate'));
      return;
    }
    const beforeSec = before.trim() ? parseUtcDateSeconds(before) : null;
    if (before.trim() && beforeSec === null) {
      setError(t('issue.invalidDate'));
      return;
    }
    if (afterSec !== null && beforeSec !== null && afterSec >= beforeSec) {
      setError(t('issue.emptyDateRange'));
      return;
    }

    if (!path.trim()) {
      onApply({
        area: undefined,
        exts: parsedExts,
        excludeDirs: [],
        nameOnly,
        category,
        minSize: minSize.trim(),
        maxSize: maxSize.trim(),
        after: after.trim(),
        before: before.trim(),
      });
      return;
    }
    if (!normalized) {
      setError(t('badArea'));
      return;
    }
    const validExcludes = excludeDirs.filter((d) => isSubdirectoryOf(d, normalized));
    setPending(true);
    try {
      await operation('validateArea', normalized);
      onApply({
        area: { path: normalized, shallow, scan, excludeDirs: validExcludes },
        exts: parsedExts,
        excludeDirs: validExcludes,
        nameOnly,
        category,
        minSize: minSize.trim(),
        maxSize: maxSize.trim(),
        after: after.trim(),
        before: before.trim(),
      });
    } catch {
      setError(t('unreadableArea'));
      setPending(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup
        bottomStickOnMobile={false}
        closeProps={{ style: { insetInlineEnd: 'var(--dt-space-3)', insetInlineStart: 'auto' } }}
        finalFocus={() => document.getElementById('ls-query')}
      >
        <DialogHeader>
          <DialogTitle>{t('areaTitle')}</DialogTitle>
          <DialogDescription>{t('areaInfo')}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="ls-area-form">
            <div className="ls-area-line" role="group" aria-label={t('drives')}>
              <Button
                size="sm"
                variant={!path ? 'secondary' : 'outline'}
                aria-pressed={!path}
                onClick={() => choose('')}
              >
                {t('allLocations')}
              </Button>
              {locations?.drives.map((d) => (
                <Button
                  size="sm"
                  variant={normalized === d ? 'secondary' : 'outline'}
                  aria-pressed={normalized === d}
                  key={d}
                  onClick={() => choose(d)}
                >
                  <HardDrive />
                  {d}
                </Button>
              ))}
            </div>
            <label htmlFor="ls-area-path">{t('directory')}</label>
            <div className="ls-area-line">
              <Input
                id="ls-area-path"
                className="min-w-0 flex-1"
                value={path}
                autoComplete="off"
                spellCheck={false}
                placeholder={t('areaExample')}
                onChange={(e) => choose(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && !pending) {
                    e.preventDefault();
                    void apply();
                  }
                }}
              />
              {!overlay && (
                <Button size="sm" variant="outline" disabled={pending} onClick={() => void pick()}>
                  <FolderOpen />
                  {t('chooseArea')}
                </Button>
              )}
            </div>
            {!!locations?.folders.length && (
              <select
                aria-label={t('savedLocations')}
                value=""
                onChange={(e) => choose(e.target.value)}
              >
                <option value="" disabled>
                  {t('savedLocations')}
                </option>
                {[...new Set(locations.folders)].map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            )}
            {normalized && (
              <>
                <label className="ls-area-line">
                  <Checkbox checked={!shallow} onCheckedChange={(v) => setShallow(!v)} />
                  {t('recursive')}
                </label>
                <div className="ls-area-line">
                  <Input
                    className="min-w-0 flex-1"
                    value={excludeInput}
                    autoComplete="off"
                    spellCheck={false}
                    aria-label={t('excludeSubdir')}
                    placeholder={t('excludeSubdirExample')}
                    onChange={(e) => {
                      setExcludeInput(e.target.value);
                      setError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        addExclude();
                      }
                    }}
                  />
                  <Button size="sm" variant="outline" onClick={addExclude}>
                    <Plus />
                    {t('add')}
                  </Button>
                </div>
                {excludeDirs.length > 0 && (
                  <div className="ls-area-line">
                    {excludeDirs.map((dir) => (
                      <Button
                        key={dir}
                        size="sm"
                        variant="ghost"
                        title={dir}
                        onClick={() => setExcludeDirs((prev) => prev.filter((d) => d !== dir))}
                      >
                        -{shortenPath(dir)} ×
                      </Button>
                    ))}
                  </div>
                )}
              </>
            )}
            <label className="ls-area-line">
              {t('extension')}
              <Input
                className="min-w-0 flex-1"
                value={extText}
                maxLength={120}
                placeholder={t('extensionExample')}
                onChange={(e) => {
                  setExtText(e.target.value);
                  setError('');
                }}
              />
            </label>
            <label className="ls-area-line">
              <Checkbox checked={nameOnly} onCheckedChange={(v) => setNameOnly(Boolean(v))} />
              {t('nameOnlyLabel')}
            </label>
            <div className="ls-area-line">
              <select
                aria-label={t('anyType')}
                className="min-w-0 flex-1"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">{t('anyType')}</option>
                {(
                  [
                    'doc',
                    'image',
                    'video',
                    'audio',
                    'archive',
                    'exe',
                    'code',
                    'config',
                    'other',
                  ] as const
                ).map((x) => (
                  <option value={x} key={x}>
                    {t(`types.${x}`)}
                  </option>
                ))}
              </select>
              <Input
                className="w-28"
                aria-label={t('minSizeLabel')}
                placeholder={t('minSizePlaceholder')}
                value={minSize}
                onChange={(e) => {
                  setMinSize(e.target.value);
                  setError('');
                }}
              />
              <Input
                className="w-28"
                aria-label={t('maxSizeLabel')}
                placeholder={t('maxSizePlaceholder')}
                value={maxSize}
                onChange={(e) => {
                  setMaxSize(e.target.value);
                  setError('');
                }}
              />
            </div>
            <div className="ls-area-line">
              <label className="min-w-0 flex-1">
                {t('afterUtc')}
                <Input
                  type="date"
                  value={after}
                  onChange={(e) => {
                    setAfter(e.target.value);
                    setError('');
                  }}
                />
              </label>
              <label className="min-w-0 flex-1">
                {t('beforeUtc')}
                <Input
                  type="date"
                  value={before}
                  onChange={(e) => {
                    setBefore(e.target.value);
                    setError('');
                  }}
                />
              </label>
            </div>
            <small className="text-muted-foreground">{t('utcDateHint')}</small>
            {path.trim() && (
              <>
                <label className="ls-area-line">
                  <Checkbox checked={scan} onCheckedChange={(v) => setScan(Boolean(v))} />
                  {t('temporaryScan')}
                </label>
                <small className="text-muted-foreground">
                  {scan
                    ? t('scanTip', { limit: formatNumber(100000, locale) })
                    : normalized.length <= 3
                      ? t('driveIndexedTip')
                      : t('indexedTip')}
                </small>
              </>
            )}
            {error && (
              <span className="ls-alert" role="alert">
                {error}
              </span>
            )}
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button disabled={pending} onClick={() => void apply()}>
            {t('applyArea')}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

export interface ConditionChip {
  id: string;
  label: string;
  title?: string;
  onRemove: () => void;
}

export function ConditionBar({
  chips,
  onOpenPanel,
  onClearAll,
}: {
  chips: ConditionChip[];
  onOpenPanel: () => void;
  onClearAll: () => void;
}) {
  const { t } = useTranslation('launcher');
  if (chips.length === 0) return null;
  const maxVisible = 4;
  const visible = chips.slice(0, maxVisible);
  const hiddenCount = Math.max(0, chips.length - maxVisible);

  return (
    <div className="ls-conditions" role="group" aria-label={t('filterLabel')}>
      {visible.map((chip) => (
        <span key={chip.id} className="ls-chip" title={chip.title || chip.label}>
          <span className="truncate" dir="auto">
            {chip.label}
          </span>
          <button
            type="button"
            aria-label={t('removeCondition', { label: chip.label })}
            onClick={chip.onRemove}
          >
            <X size={12} />
          </button>
        </span>
      ))}
      {hiddenCount > 0 && (
        <button type="button" className="ls-chip-more" onClick={onOpenPanel}>
          <SlidersHorizontal size={12} />
          {t('moreConditions', { n: hiddenCount })}
        </button>
      )}
      <button type="button" className="ls-chip-clear ms-auto" onClick={onClearAll}>
        {t('clearFilters')}
      </button>
    </div>
  );
}

export function AreaBar({
  area,
  scan,
  sources,
  coveredByIndex,
  onEdit,
  onScan,
  onClear,
}: {
  area: SearchArea;
  scan: ReturnType<typeof useAreaScan>;
  sources: string[];
  coveredByIndex: boolean;
  onEdit: () => void;
  onScan: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation('launcher');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const p = scan.progress;
  const busy = area.scan && !scan.failed && (!p || p.busy);
  const isDriveRoot = area.path.length <= 3;

  const phaseKey = scan.failed
    ? 'failed'
    : !area.scan
      ? isDriveRoot
        ? 'driveIndexedStatus'
        : coveredByIndex
          ? 'indexedCovered'
          : 'indexedOnly'
      : !p
        ? 'loading'
        : p.capped
          ? 'areaLimit'
          : p.stopped
            ? 'areaStopped'
            : busy
              ? 'areaBusy'
              : 'areaDone';

  const statusText =
    phaseKey === 'areaLimit' ||
    phaseKey === 'areaStopped' ||
    phaseKey === 'areaBusy' ||
    phaseKey === 'areaDone'
      ? t(phaseKey, { n: formatNumber(p?.count ?? 0, locale) })
      : t(phaseKey, { sources: sources.join(' · ') });

  return (
    <div className="ls-area-bar">
      <Button variant="ghost" size="sm" className="min-w-0" title={area.path} onClick={onEdit}>
        <FolderOpen />
        <span className="truncate" dir="ltr">
          {t('areaFilter')}
        </span>
      </Button>

      <span className="ms-auto truncate" role="status" aria-live="polite" data-phase={phaseKey}>
        {statusText}
        {p?.skipped ? t('areaExcluded', { n: formatNumber(p.skipped, locale) }) : null}
        {p?.errors ? t('areaSkipped', { n: formatNumber(p.errors, locale) }) : null}
      </span>
      <Button variant="outline" size="sm" onClick={busy ? () => void scan.stop() : onScan}>
        {busy ? <Square /> : <RefreshCw />}
        {busy ? t('stopScan') : area.scan ? t('rescan') : t('startScan')}
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={t('clearArea')}
        title={t('clearArea')}
        onClick={onClear}
      >
        <X />
      </Button>
    </div>
  );
}
