import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FolderOpen, HardDrive, RefreshCw, Square, X } from 'lucide-react';
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import type { useAreaScan } from './useAreaScan';
import { operation } from '@/shared/ipc/launcher';
import { formatNumber } from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';
import { localFolder, type SearchArea } from './providers';

type Locations = { drives: string[]; folders: string[] };
export function AreaDialog({
  initial,
  overlay,
  extension,
  onApply,
  onClose,
}: {
  initial?: SearchArea;
  overlay: boolean;
  extension: string;
  onApply: (area: SearchArea | undefined, extension: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('launcher');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const [path, edit] = useState(initial?.path || '');
  const [ext, setExt] = useState(extension.replace(/^\./, ''));
  const [shallow, setShallow] = useState(initial?.shallow ?? false);
  const [scan, setScan] = useState(initial?.scan ?? false);
  const [locations, setLocations] = useState<Locations>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  useEffect(() => {
    let live = true;
    void operation<Locations>('locations', '')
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
  const choose = (v: string) => {
    edit(v);
    setError('');
    setScan(localFolder(v).length > 3);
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
  const normalized = localFolder(path);
  const apply = async () => {
    const suffix = ext.trim().replace(/^\./, '');
    if (suffix && !/^[\p{L}\p{N}_+-]+(?:\.[\p{L}\p{N}_+-]+)*$/u.test(suffix)) {
      setError(t('badExtension'));
      return;
    }
    if (!path.trim()) {
      onApply(undefined, suffix);
      return;
    }
    if (!normalized) {
      setError(t('badArea'));
      return;
    }
    setPending(true);
    try {
      await operation('validateArea', normalized);
      onApply({ path: normalized, shallow, scan }, suffix);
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
            <label className="ls-area-line">
              {t('extension')}
              <Input
                className="min-w-0 flex-1"
                value={ext}
                maxLength={40}
                placeholder={t('extensionExample')}
                onChange={(e) => {
                  setExt(e.target.value);
                  setError('');
                }}
              />
            </label>
            {path.trim() && (
              <>
                <label className="ls-area-line">
                  <Checkbox checked={!shallow} onCheckedChange={(v) => setShallow(!v)} />
                  {t('recursive')}
                </label>
                <label className="ls-area-line">
                  <Checkbox checked={scan} onCheckedChange={setScan} />
                  {t('temporaryScan')}
                </label>
                <small className="text-muted-foreground">
                  {scan ? t('scanTip', { limit: formatNumber(100000, locale) }) : t('indexedTip')}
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

export function AreaBar({
  area,
  scan,
  onEdit,
  onScan,
  onClear,
}: {
  area: SearchArea;
  scan: ReturnType<typeof useAreaScan>;
  onEdit: () => void;
  onScan: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation('launcher');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const p = scan.progress;
  const busy = area.scan && !scan.failed && (!p || p.busy);
  return (
    <div className="ls-area-bar">
      <Button variant="ghost" size="sm" className="min-w-0" title={area.path} onClick={onEdit}>
        <FolderOpen />
        <span className="truncate" dir="ltr">
          {area.path}
        </span>
      </Button>
      <span className="truncate text-muted-foreground">
        {area.shallow ? t('directOnly') : t('recursive')}
      </span>
      <span className="ms-auto truncate" role="status">
        {scan.failed
          ? t('failed')
          : !area.scan
            ? t('indexedOnly')
            : !p
              ? t('loading')
              : t(
                  p.capped
                    ? 'areaLimit'
                    : p.stopped
                      ? 'areaStopped'
                      : busy
                        ? 'areaBusy'
                        : 'areaDone',
                  { n: formatNumber(p.count, locale) },
                )}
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
