import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogPopup,
  DialogPanel,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { ErrorState } from '@/components/feedback';
import type { ApiTab, ApiWorkspace, ApiFolder } from '@/shared/ipc/apiDebugger';
import { ApiSelect } from './RequestFields';
import { useApiWorkspace } from './useApiWorkspace';
import { newCollection, requestLabel } from './requestModel';

function folderPath(folder: ApiFolder, folders: ApiFolder[]) {
  const parts = [folder.name];
  const seen = new Set([folder.id]);
  let parent = folder.parentId;
  while (parent && !seen.has(parent)) {
    seen.add(parent);
    const next = folders.find((item) => item.id === parent);
    if (!next) break;
    parts.unshift(next.name);
    parent = next.parentId;
  }
  return parts.join(' / ');
}

export function SaveRequestDialog({ tab, data }: { tab: ApiTab; data: ApiWorkspace }) {
  const { t } = useTranslation('api');
  const nameInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(tab.request.name);
  const [collectionId, setCollectionId] = useState(tab.request.collectionId);
  const [folderId, setFolderId] = useState(tab.request.folderId);
  const [newName, setNewName] = useState('');
  const creating = collectionId === 'new-collection';
  const [busy, setBusy] = useState(false);
  const error = useApiWorkspace((state) => state.error);
  const collection = data.collections.find((item) => item.id === collectionId);
  const close = () => useApiWorkspace.setState({ saveDialogId: undefined });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogPopup initialFocus={nameInput}>
        <DialogHeader>
          <DialogTitle>{t('save')}</DialogTitle>
        </DialogHeader>
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy || (creating && !newName.trim())) return;
            setBusy(true);
            let target = collectionId;
            if (creating) {
              const created = newCollection(newName.trim());
              useApiWorkspace
                .getState()
                .change((old) => ({ ...old, collections: [...old.collections, created] }));
              target = created.id;
              setCollectionId(target);
            }
            void useApiWorkspace
              .getState()
              .save({ name: name.trim(), collectionId: target, folderId })
              .finally(() => setBusy(false));
          }}
        >
          <DialogPanel className="grid gap-(--dt-space-panel)">
            <label className="grid gap-1">
              {t('name')}
              <Input
                ref={nameInput}
                onFocus={(event) => event.target.select()}
                value={name}
                placeholder={
                  tab.request.url
                    ? requestLabel(tab.request) + ' ' + tab.request.url
                    : t('untitled')
                }
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="grid gap-1">
              {t('collection')}
              <ApiSelect
                value={collectionId}
                onChange={(event) => {
                  setCollectionId(event.target.value);
                  setFolderId('');
                }}
              >
                <option value="">{t('unfiled')}</option>
                {data.collections.length < 200 && (
                  <option value="new-collection">+ {t('newCollection')}</option>
                )}
                {data.collections.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </ApiSelect>
            </label>
            {creating && (
              <label className="grid gap-1">
                {t('newCollection')}
                <Input
                  required
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                />
              </label>
            )}
            {collection && (
              <label className="grid gap-1">
                {t('folder')}
                <ApiSelect value={folderId} onChange={(event) => setFolderId(event.target.value)}>
                  <option value="">{t('rootFolder')}</option>
                  {collection.folders.map((item) => (
                    <option key={item.id} value={item.id}>
                      {folderPath(item, collection.folders)}
                    </option>
                  ))}
                </ApiSelect>
              </label>
            )}
            {error && <ErrorState error={error} />}
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={creating && !newName.trim()} loading={busy}>
              {t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
