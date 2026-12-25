import { useState, type DragEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, FileUp, Lock, ShieldAlert } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/input-extras';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { toastManager } from '@/components/ui/toast';
import { translateDynamicKey } from '@/i18n';
import type { ImportPreviewDto } from '@/shared/ipc';
import { useFrpStore } from '../stores/useFrpStore';
import { formatFrpErrorMessage } from '../utils/frpFormatters';

export interface ImportExportDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly initialMode: 'import' | 'export';
  readonly activeProfileId: string | null;
}

export function ImportExportDialog({
  open,
  onOpenChange,
  initialMode,
  activeProfileId,
}: ImportExportDialogProps): ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-2xl">
        <ImportExportDialogContent
          key={`${String(open)}-${initialMode}`}
          onOpenChange={onOpenChange}
          initialMode={initialMode}
          activeProfileId={activeProfileId}
        />
      </DialogPopup>
    </Dialog>
  );
}

function ImportExportDialogContent({
  onOpenChange,
  initialMode,
  activeProfileId,
}: Omit<ImportExportDialogProps, 'open'>): ReactElement {
  const { t } = useTranslation('frp');
  const previewImportSource = useFrpStore((s) => s.previewImportSource);
  const pickAndPreviewImportFile = useFrpStore((s) => s.pickAndPreviewImportFile);
  const commitImport = useFrpStore((s) => s.commitImport);
  const exportProfile = useFrpStore((s) => s.exportProfile);
  const selectInstance = useFrpStore((s) => s.selectInstance);

  const [mode, setMode] = useState<'import' | 'export'>(initialMode);
  const [dragging, setDragging] = useState(false);
  const [sourceText, setSourceText] = useState('');
  const [profileNameOverride, setProfileNameOverride] = useState('');
  const [saveServer, setSaveServer] = useState(true);
  const [preview, setPreview] = useState<ImportPreviewDto | null>(null);
  const [bundlePassword, setBundlePassword] = useState('');

  const [exportKind, setExportKind] = useState<'safe' | 'native' | 'encrypted'>('safe');
  const [includeSecretsNative, setIncludeSecretsNative] = useState(false);
  const [exportPassword, setExportPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const handlePreviewPaste = async () => {
    if (!sourceText.trim()) return;
    setBusy(true);
    try {
      const p = await previewImportSource(sourceText);
      setPreview(p);
      setProfileNameOverride(p.profile.name);
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handlePickFile = async () => {
    setBusy(true);
    try {
      const p = await pickAndPreviewImportFile(bundlePassword || undefined);
      if (p) {
        if (!p.normalizedTomlPreview) {
          toastManager.add({ title: t('importExport.encryptedImported'), type: 'success' });
          onOpenChange(false);
        } else {
          setPreview(p);
          setSourceText(p.normalizedTomlPreview);
          setProfileNameOverride(p.profile.name);
        }
      }
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleDropFile = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const content = await file.text();
      setSourceText(content);
      const p = await previewImportSource(content, undefined, file.name);
      setPreview(p);
      setProfileNameOverride(p.profile.name);
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleCommitImport = async () => {
    if (!sourceText.trim()) return;
    setBusy(true);
    try {
      const created = await commitImport({
        source: sourceText,
        profileNameOverride: profileNameOverride.trim() || undefined,
        saveServer,
      });
      selectInstance(created.id, 'tunnels');
      toastManager.add({ title: t('importExport.importSuccess'), type: 'success' });
      onOpenChange(false);
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    if (!activeProfileId) return;
    setBusy(true);
    try {
      const res = await exportProfile({
        profileId: activeProfileId,
        mode: exportKind,
        includeSecrets: exportKind === 'native' && includeSecretsNative,
        bundlePassword: exportKind === 'encrypted' ? exportPassword : undefined,
      });
      if (res) {
        toastManager.add({
          title: t('importExport.exportSuccess'),
          description: res.filePath,
          type: 'success',
        });
        onOpenChange(false);
      }
    } catch (err) {
      toastManager.add({ title: formatFrpErrorMessage(err), type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('importExport.title')}</DialogTitle>
        <DialogDescription>{t('importExport.desc')}</DialogDescription>
      </DialogHeader>

      <div className="max-h-[68vh] space-y-4 overflow-y-auto px-6 py-4">
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={mode === 'import' ? 'default' : 'outline'}
            onClick={() => setMode('import')}
          >
            {t('importExport.tabs.import')}
          </Button>
          <Button
            size="sm"
            variant={mode === 'export' ? 'default' : 'outline'}
            disabled={!activeProfileId}
            onClick={() => setMode('export')}
          >
            {t('importExport.tabs.export')}
          </Button>
        </div>

        {mode === 'import' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void handlePickFile()}
              >
                <FileUp className="size-3.5" />
                {t('importExport.pickFile')}
              </Button>
              <div className="w-56">
                <PasswordInput
                  value={bundlePassword}
                  onValueChange={setBundlePassword}
                  placeholder={t('importExport.bundlePasswordOptional')}
                />
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => void handleDropFile(e)}
              className={`rounded-[var(--dt-radius-md)] border border-dashed p-1.5 transition-colors ${
                dragging
                  ? 'border-[var(--dt-brand-primary)] bg-[var(--dt-brand-primary-soft)]'
                  : 'border-[var(--dt-border-subtle)]'
              }`}
            >
              <Textarea
                rows={7}
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                placeholder={t('importExport.pastePlaceholder')}
                className="border-0 font-mono text-xs shadow-none focus-visible:ring-0"
              />
            </div>

            <div className="flex justify-end">
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || !sourceText.trim()}
                onClick={() => void handlePreviewPaste()}
              >
                {t('importExport.previewButton')}
              </Button>
            </div>

            {preview ? (
              <div className="space-y-2.5 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] p-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{preview.detectedFormat.toUpperCase()}</Badge>
                  {preview.detectedLegacyIni ? (
                    <Badge variant="warning">{t('importExport.legacyIniMigrated')}</Badge>
                  ) : null}
                  <Badge variant="secondary">
                    {t('importExport.proxiesCount', { count: preview.profile.proxies.length })}
                  </Badge>
                  <Badge variant="secondary">
                    {t('importExport.secretsExtracted', {
                      count: preview.extractedSecretFields.length,
                    })}
                  </Badge>
                </div>

                {preview.unmigratedIniKeys.length > 0 ? (
                  <Alert variant="warning">
                    <AlertTriangle className="size-4" />
                    <AlertTitle>{t('importExport.unmigratedIniTitle')}</AlertTitle>
                    <AlertDescription className="font-mono text-[11px]">
                      {preview.unmigratedIniKeys.join(', ')}
                    </AlertDescription>
                  </Alert>
                ) : null}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">{t('importExport.profileNameLabel')}</Label>
                    <Input
                      value={profileNameOverride}
                      onChange={(e) => setProfileNameOverride(e.target.value)}
                    />
                  </div>
                  <label className="flex items-center justify-between pt-5">
                    <span>{t('importExport.alsoSaveServer')}</span>
                    <Switch checked={saveServer} onCheckedChange={setSaveServer} />
                  </label>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(['safe', 'native', 'encrypted'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setExportKind(k)}
                  className={`rounded-[var(--dt-radius-md)] border p-3 text-left transition ${
                    exportKind === k
                      ? 'border-[var(--dt-brand-primary)] bg-[var(--dt-brand-primary-soft)]'
                      : 'border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)]'
                  }`}
                >
                  <div className="text-xs font-semibold">
                    {t(`importExport.exportModes.${k}.title`)}
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--dt-text-muted)]">
                    {t(`importExport.exportModes.${k}.desc`)}
                  </div>
                </button>
              ))}
            </div>

            {exportKind === 'native' ? (
              <div className="space-y-2 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] p-3">
                <label className="flex items-center justify-between text-xs">
                  <span>{t('importExport.includePlaintextSecrets')}</span>
                  <Switch
                    checked={includeSecretsNative}
                    onCheckedChange={setIncludeSecretsNative}
                  />
                </label>
                {includeSecretsNative ? (
                  <Alert variant="warning">
                    <ShieldAlert className="size-4" />
                    <AlertDescription className="text-xs">
                      {t('importExport.plaintextExportRisk')}
                    </AlertDescription>
                  </Alert>
                ) : null}
              </div>
            ) : null}

            {exportKind === 'encrypted' ? (
              <div className="space-y-2 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] p-3">
                <div className="flex items-center gap-2 text-xs text-[var(--dt-text-secondary)]">
                  <Lock className="size-3.5 text-[var(--dt-brand-primary)]" />
                  <span>{t('importExport.portableCipherSpec')}</span>
                </div>
                <PasswordInput
                  value={exportPassword}
                  onValueChange={setExportPassword}
                  placeholder={t('importExport.exportPasswordPlaceholder')}
                />
              </div>
            ) : null}
          </div>
        )}
      </div>

      <DialogFooter>
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          {translateDynamicKey('common:actions.cancel')}
        </Button>
        {mode === 'import' ? (
          <Button disabled={busy || !sourceText.trim()} onClick={() => void handleCommitImport()}>
            {t('importExport.commitImport')}
          </Button>
        ) : (
          <Button
            disabled={
              busy || !activeProfileId || (exportKind === 'encrypted' && exportPassword.length < 8)
            }
            onClick={() => void handleExport()}
          >
            {t('importExport.exportNow')}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
