import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { translateDynamicKey } from '@/i18n';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type {
  CredentialKind,
  CredentialMetadataDto,
  VisitorConfigDto,
  VisitorType,
} from '@/shared/ipc';
import { parseFrpPort } from '../utils/frpFormatters';
import { SecretField } from './SecretField';

export interface VisitorEditorDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly initial: VisitorConfigDto | null;
  readonly credentials: readonly CredentialMetadataDto[];
  readonly onSaveCredential: (args: {
    id: string;
    label: string;
    kind: CredentialKind;
    secretValue: string;
  }) => Promise<CredentialMetadataDto>;
  readonly onSave: (visitor: VisitorConfigDto) => Promise<void>;
}

function makeDefaultVisitor(): VisitorConfigDto {
  const now = Date.now();
  return {
    id: `vis_${now.toString(36)}`,
    name: '',
    enabled: true,
    visitorType: 'stcp',
    serverName: '',
    serverUser: null,
    secretKeyCredId: null,
    bindAddr: '127.0.0.1',
    bindPort: 6000,
    fallbackTo: null,
    fallbackTimeoutMs: 500,
    keepTunnelOpen: null,
    maxRetriesAnHour: null,
    minRetryInterval: null,
    useEncryption: false,
    useCompression: false,
    unknownFields: {},
  };
}

export function VisitorEditorDialog({
  open,
  onOpenChange,
  ...rest
}: VisitorEditorDialogProps): ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-xl">
        <VisitorEditorDialogContent
          key={`${String(open)}-${rest.initial?.id ?? 'new'}`}
          onOpenChange={onOpenChange}
          {...rest}
        />
      </DialogPopup>
    </Dialog>
  );
}

function VisitorEditorDialogContent({
  onOpenChange,
  initial,
  credentials,
  onSaveCredential,
  onSave,
}: Omit<VisitorEditorDialogProps, 'open'>): ReactElement {
  const { t } = useTranslation('frp');
  const [draft, setDraft] = useState<VisitorConfigDto>(() => initial ?? makeDefaultVisitor());
  const [bindPortInput, setBindPortInput] = useState(() => String(initial?.bindPort ?? 6000));
  const [pendingSecretKey, setPendingSecretKey] = useState('');
  const [saving, setSaving] = useState(false);

  const parsedBindPort = parseFrpPort(bindPortInput);
  const nonLoopback = draft.bindAddr !== '127.0.0.1' && draft.bindAddr !== '::1';

  const handleSave = async () => {
    if (!draft.name.trim() || !draft.serverName.trim() || parsedBindPort === null) return;
    setSaving(true);
    try {
      let secretKeyCredId = draft.secretKeyCredId;
      if (pendingSecretKey.trim()) {
        const saved = await onSaveCredential({
          id:
            secretKeyCredId ||
            `cred_vsk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          label: `${draft.name.trim()} SecretKey`,
          kind: 'visitorSecretKey',
          secretValue: pendingSecretKey.trim(),
        });
        secretKeyCredId = saved.id;
      }
      await onSave({ ...draft, bindPort: parsedBindPort, secretKeyCredId });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{initial ? t('visitors.editTitle') : t('visitors.createTitle')}</DialogTitle>
        <DialogDescription>{t('visitors.editorDesc')}</DialogDescription>
      </DialogHeader>

      <div className="space-y-4 px-6 py-4">
        {nonLoopback ? (
          <Alert variant="warning">
            <AlertTriangle className="size-4" />
            <AlertDescription className="text-xs">
              {t('visitors.nonLoopbackWarning', { addr: draft.bindAddr })}
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t('visitors.fields.name')}</Label>
            <Input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="secret-ssh-visitor"
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t('visitors.fields.type')}</Label>
            <Select
              value={draft.visitorType}
              onValueChange={(v) => setDraft({ ...draft, visitorType: v as VisitorType })}
            >
              <SelectTrigger>
                <SelectValue>{draft.visitorType.toUpperCase()}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="stcp">STCP</SelectItem>
                <SelectItem value="sudp">SUDP</SelectItem>
                <SelectItem value="xtcp">XTCP</SelectItem>
              </SelectPopup>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t('visitors.fields.serverName')}</Label>
            <Input
              value={draft.serverName}
              onChange={(e) => setDraft({ ...draft, serverName: e.target.value })}
              placeholder="secret-ssh"
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t('visitors.fields.serverUser')}</Label>
            <Input
              value={draft.serverUser ?? ''}
              onChange={(e) => setDraft({ ...draft, serverUser: e.target.value || null })}
              placeholder="optional-owner-user"
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t('visitors.fields.bindAddr')}</Label>
            <Input
              value={draft.bindAddr}
              onChange={(e) => setDraft({ ...draft, bindAddr: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t('visitors.fields.bindPort')}</Label>
            <Input
              type="number"
              min={1}
              max={65535}
              value={bindPortInput}
              aria-invalid={parsedBindPort === null ? true : undefined}
              onChange={(e) => setBindPortInput(e.target.value)}
              placeholder="6000"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>{t('visitors.fields.secretKeyCred')}</Label>
          <SecretField
            ariaLabel={t('visitors.fields.secretKeyCred')}
            value={draft.secretKeyCredId}
            onChange={(id) => setDraft({ ...draft, secretKeyCredId: id })}
            credentials={credentials.filter(
              (c) => c.kind === 'visitorSecretKey' || c.kind === 'proxySecretKey',
            )}
            kind="visitorSecretKey"
            defaultLabel={`${draft.name || 'Visitor'} SecretKey`}
            pendingSecret={pendingSecretKey}
            onPendingSecretChange={setPendingSecretKey}
            onSaveCredential={onSaveCredential}
          />
        </div>

        {draft.visitorType === 'xtcp' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{t('visitors.fields.fallbackTo')}</Label>
              <Input
                value={draft.fallbackTo ?? ''}
                onChange={(e) => setDraft({ ...draft, fallbackTo: e.target.value || null })}
                placeholder="stcp-fallback-visitor"
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t('visitors.fields.fallbackTimeoutMs')}</Label>
              <Input
                type="number"
                min={0}
                value={draft.fallbackTimeoutMs ?? ''}
                placeholder="500"
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    fallbackTimeoutMs: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
            </div>
          </div>
        ) : null}
      </div>

      <DialogFooter>
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          {translateDynamicKey('common:actions.cancel')}
        </Button>
        <Button
          disabled={
            saving || !draft.name.trim() || !draft.serverName.trim() || parsedBindPort === null
          }
          onClick={() => void handleSave()}
        >
          {translateDynamicKey('common:actions.save')}
        </Button>
      </DialogFooter>
    </>
  );
}
