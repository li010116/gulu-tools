import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/input-extras';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toastManager } from '@/components/ui/toast';
import type { ImportPreviewResponse } from '@/shared/ipc';
import { clipboardService } from '../services/clipboardService';

interface ClipboardBackupDialogsProps {
  readonly exportOpen: boolean;
  readonly importOpen: boolean;
  readonly onExportOpenChange: (open: boolean) => void;
  readonly onImportOpenChange: (open: boolean) => void;
  readonly onImportCommitted: () => Promise<void>;
}

export function ClipboardBackupDialogs({
  exportOpen,
  importOpen,
  onExportOpenChange,
  onImportOpenChange,
  onImportCommitted,
}: ClipboardBackupDialogsProps): ReactElement {
  const { t } = useTranslation(['clipboard', 'common']);

  const [format, setFormat] = useState<'json' | 'txt' | 'csv' | 'zip' | 'encrypted'>('json');
  const [includeSensitive, setIncludeSensitive] = useState(false);
  const [sanitizeCsv, setSanitizeCsv] = useState(true);
  const [exportPass, setExportPass] = useState('');

  const [importPath, setImportPath] = useState('');
  const [importPass, setImportPass] = useState('');
  const [importPreview, setImportPreview] = useState<ImportPreviewResponse | null>(null);
  const [conflictStrategy, setConflictStrategy] = useState<'skip' | 'overwrite' | 'keep_both'>(
    'skip',
  );

  const handleExport = async (): Promise<void> => {
    try {
      const count = await clipboardService.exportWithDialog(
        {
          format,
          includeSensitive,
          sanitizeCsvFormulas: sanitizeCsv,
          passphrase: format === 'encrypted' ? exportPass : undefined,
        },
        t('backup.exportTitle'),
      );
      if (typeof count === 'number') {
        toastManager.add({ type: 'success', title: `${t('actions.exportBackup')}: ${count}` });
        onExportOpenChange(false);
      }
    } catch {
      toastManager.add({
        type: 'error',
        title:
          format === 'encrypted'
            ? t('errors.passphraseRequired')
            : t('errors.writeClipboardFailed'),
      });
    }
  };

  const handlePickImport = async (): Promise<void> => {
    try {
      const res = await clipboardService.pickAndPreviewImport(
        importPass || undefined,
        t('backup.importTitle'),
      );
      if (res) {
        setImportPath(res[0]);
        setImportPreview(res[1]);
      }
    } catch {
      toastManager.add({ type: 'error', title: t('errors.invalidPassphrase') });
    }
  };

  const handleCommitImport = async (): Promise<void> => {
    if (!importPath) {
      return;
    }
    try {
      const res = await clipboardService.commitImport({
        path: importPath,
        passphrase: importPass || undefined,
        conflictStrategy,
      });
      toastManager.add({
        type: 'success',
        title: `${t('actions.importBackup')}: ${res.importedItems}`,
      });
      setImportPreview(null);
      setImportPath('');
      onImportOpenChange(false);
      await onImportCommitted();
    } catch {
      toastManager.add({ type: 'error', title: t('errors.invalidPassphrase') });
    }
  };

  return (
    <>
      <Dialog open={exportOpen} onOpenChange={onExportOpenChange}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('backup.exportTitle')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label>{t('backup.format')}</Label>
              <Select
                value={format}
                onValueChange={(v) =>
                  setFormat((v ?? 'json') as 'json' | 'txt' | 'csv' | 'zip' | 'encrypted')
                }
              >
                <SelectTrigger>
                  <SelectValue>{format.toUpperCase()}</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="json">JSON</SelectItem>
                  <SelectItem value="zip">ZIP</SelectItem>
                  <SelectItem value="encrypted">Encrypted (.dtclip)</SelectItem>
                  <SelectItem value="csv">CSV</SelectItem>
                  <SelectItem value="txt">TXT</SelectItem>
                </SelectPopup>
              </Select>
            </div>

            {format === 'encrypted' ? (
              <div className="space-y-1">
                <Label>{t('backup.passphrase')}</Label>
                <PasswordInput value={exportPass} onValueChange={setExportPass} />
              </div>
            ) : null}

            <label className="flex items-center gap-2 text-xs">
              <Checkbox
                checked={includeSensitive}
                onCheckedChange={(c) => setIncludeSensitive(Boolean(c))}
              />
              <span>{t('backup.includeSensitive')}</span>
            </label>

            {format === 'csv' ? (
              <label className="flex items-center gap-2 text-xs">
                <Checkbox
                  checked={sanitizeCsv}
                  onCheckedChange={(c) => setSanitizeCsv(Boolean(c))}
                />
                <span>{t('backup.sanitizeCsv')}</span>
              </label>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => onExportOpenChange(false)}>
              {t('common:actions.cancel')}
            </Button>
            <Button onClick={() => void handleExport()}>{t('actions.exportBackup')}</Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={onImportOpenChange}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('backup.importTitle')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label>{t('backup.passphrase')}</Label>
              <PasswordInput value={importPass} onValueChange={setImportPass} />
            </div>

            <div className="flex items-center gap-2">
              <Input readOnly value={importPath} placeholder={t('backup.pickFile')} />
              <Button variant="outline" onClick={() => void handlePickImport()}>
                {t('backup.pickFile')}
              </Button>
            </div>

            {importPreview ? (
              <div className="rounded-md border border-border bg-muted/40 p-2.5 text-xs">
                {t('backup.previewSummary', {
                  items: importPreview.itemCount,
                  collections: importPreview.collectionCount,
                  snippets: importPreview.snippetCount,
                })}
              </div>
            ) : null}

            <div className="space-y-1">
              <Label>{t('backup.conflictStrategy')}</Label>
              <Select
                value={conflictStrategy}
                onValueChange={(v) =>
                  setConflictStrategy((v ?? 'skip') as 'skip' | 'overwrite' | 'keep_both')
                }
              >
                <SelectTrigger>
                  <SelectValue>
                    {conflictStrategy === 'skip'
                      ? t('backup.strategySkip')
                      : conflictStrategy === 'overwrite'
                        ? t('backup.strategyOverwrite')
                        : t('backup.strategyKeepBoth')}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="skip">{t('backup.strategySkip')}</SelectItem>
                  <SelectItem value="overwrite">{t('backup.strategyOverwrite')}</SelectItem>
                  <SelectItem value="keep_both">{t('backup.strategyKeepBoth')}</SelectItem>
                </SelectPopup>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => onImportOpenChange(false)}>
              {t('common:actions.cancel')}
            </Button>
            <Button onClick={() => void handleCommitImport()} disabled={!importPreview}>
              {t('actions.importBackup')}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  );
}
