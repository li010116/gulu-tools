import { useId, useRef, useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  GripVertical,
  KeyRound,
  Plus,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Icon } from '@/components/icons';
import { ErrorState } from '@/components/feedback';
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { apiDebugger, type ApiAuth, type ApiField } from '@/shared/ipc/apiDebugger';
import { moveItem, newField, sensitiveKey } from './requestModel';

export function ApiSelect({ className = '', ...props }: ComponentProps<'select'>) {
  return (
    <select
      {...props}
      className={`min-w-0 rounded-md border border-input bg-background px-(--dt-control-px-sm) min-h-(--dt-control-h-sm) text-(--dt-font-size-body) outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${className}`}
    />
  );
}

interface FieldEditorProps {
  title: string;
  rows: ApiField[];
  onChange: (rows: ApiField[]) => void;
  variables?: boolean;
  suggestions?: string[];
  keySuggestions?: string[];
}

export function FieldEditor({
  title,
  rows,
  onChange,
  variables,
  suggestions,
  keySuggestions,
}: FieldEditorProps) {
  const { t } = useTranslation('api');
  const optionId = useId();
  const drag = useRef<number | null>(null);
  const [bulk, setBulk] = useState<string | null>(null);
  const [secret, setSecret] = useState<number | null>(null);
  const patch = (index: number, update: Partial<ApiField>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...update } : row)));
  return (
    <section aria-label={title} className="min-w-0 space-y-(--dt-space-inline)">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium text-(--dt-font-size-body)">{title}</h3>
        <div className="flex gap-1">
          <Button
            size="xs"
            variant="ghost"
            onClick={() =>
              setBulk(
                rows
                  .filter((row) => !row.sensitive && !sensitiveKey(row.key))
                  .map((row) => `${row.enabled ? '' : '# '}${row.key}: ${row.value}`)
                  .join('\n'),
              )
            }
          >
            {t('bulk')}
          </Button>
          <Button
            size="xs"
            variant="outline"
            onClick={() => onChange([...rows, newField()])}
            disabled={rows.length >= 128}
          >
            <Icon icon={Plus} />
            {t('addRow')}
          </Button>
        </div>
      </div>
      <datalist id={`${optionId}-key`}>
        {keySuggestions?.map((key) => (
          <option key={key} value={key} />
        ))}
      </datalist>
      <datalist id={`${optionId}-value`}>
        {suggestions?.map((key) => (
          <option key={key} value={`{{${key}}}`} />
        ))}
      </datalist>
      {rows.length === 0 && (
        <p className="text-(--dt-font-size-caption) text-muted-foreground">{t('emptyFields')}</p>
      )}
      {rows.map((row, i) => (
        <div
          key={i}
          className="api-field-row"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            if (drag.current !== null) {
              event.preventDefault();
              onChange(moveItem(rows, drag.current, i));
              drag.current = null;
            }
          }}
        >
          <span
            className="cursor-grab text-muted-foreground"
            draggable
            onDragStart={(event) => {
              drag.current = i;
              event.dataTransfer.setData('application/x-api-row', String(i));
            }}
            onDragEnd={() => {
              drag.current = null;
            }}
            aria-hidden="true"
          >
            <Icon icon={GripVertical} size={14} />
          </span>
          <input
            type="checkbox"
            checked={row.enabled}
            aria-label={t('enabled')}
            onChange={(event) => patch(i, { enabled: event.target.checked })}
            className="accent-primary"
          />
          <Input
            size="sm"
            aria-label={t('key')}
            placeholder={t('key')}
            list={`${optionId}-key`}
            spellCheck={false}
            value={row.key}
            onChange={(event) => patch(i, { key: event.target.value })}
          />
          {variables && row.sensitive ? (
            <Button size="sm" variant="outline" onClick={() => setSecret(i)}>
              <Icon icon={KeyRound} />
              {row.value ? t('replaceSecret') : t('setSecret')}
            </Button>
          ) : (
            <Input
              size="sm"
              aria-label={t('value')}
              placeholder={t('value')}
              spellCheck={false}
              value={row.value}
              list={`${optionId}-value`}
              type={sensitiveKey(row.key) && !row.value.includes('{{') ? 'password' : 'text'}
              onChange={(event) => patch(i, { value: event.target.value })}
            />
          )}
          <Input
            size="sm"
            aria-label={t('description')}
            placeholder={t('description')}
            className="api-field-description"
            value={row.description}
            onChange={(event) => patch(i, { description: event.target.value })}
          />
          {variables && !row.sensitive && (
            <Button
              size="icon-xs"
              variant="ghost"
              title={t('setSecret')}
              aria-label={t('setSecret')}
              onClick={() => setSecret(i)}
            >
              <Icon icon={KeyRound} />
            </Button>
          )}
          <Button
            size="icon-xs"
            className="api-field-move"
            variant="ghost"
            title={t('moveUp')}
            aria-label={t('moveUp')}
            disabled={i === 0}
            onClick={() => onChange(moveItem(rows, i, i - 1))}
          >
            <Icon icon={ArrowUp} />
          </Button>
          <Button
            size="icon-xs"
            className="api-field-move"
            variant="ghost"
            title={t('moveDown')}
            aria-label={t('moveDown')}
            disabled={i === rows.length - 1}
            onClick={() => onChange(moveItem(rows, i, i + 1))}
          >
            <Icon icon={ArrowDown} />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            title={t('remove')}
            aria-label={t('remove')}
            onClick={() => onChange(rows.filter((_, index) => index !== i))}
          >
            <Icon icon={Trash2} />
          </Button>
        </div>
      ))}
      {bulk !== null && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setBulk(null);
          }}
        >
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>{t('bulk')}</DialogTitle>
            </DialogHeader>
            <Textarea
              value={bulk}
              rows={10}
              aria-label={t('bulk')}
              onChange={(event) => setBulk(event.target.value)}
              className="font-mono"
            />
            <DialogFooter>
              <Button
                onClick={() => {
                  const edits = bulk
                    .split(/\r?\n/)
                    .filter((line) => line.includes(':'))
                    .slice(0, 128)
                    .map((line) => {
                      const disabled = line.startsWith('# ');
                      const index = line.indexOf(':');
                      return {
                        ...newField(
                          line.slice(disabled ? 2 : 0, index).trim(),
                          line.slice(index + 1).trimStart(),
                        ),
                        enabled: !disabled,
                      };
                    });
                  onChange(
                    [
                      ...edits,
                      ...rows.filter((row) => row.sensitive || sensitiveKey(row.key)),
                    ].slice(0, 128),
                  );
                  setBulk(null);
                }}
              >
                {t('apply')}
              </Button>
            </DialogFooter>
          </DialogPopup>
        </Dialog>
      )}
      {secret !== null && rows[secret] && (
        <SecretDialog
          existing={rows[secret].sensitive ? rows[secret].value : ''}
          close={() => setSecret(null)}
          onSave={(id) => patch(secret, { value: id, sensitive: true })}
        />
      )}
    </section>
  );
}

function SecretDialog({
  existing,
  close,
  onSave,
}: {
  existing: string;
  close: () => void;
  onSave: (id: string) => void;
}) {
  const { t } = useTranslation('api');
  const [value, setValue] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{t('setSecret')}</DialogTitle>
        </DialogHeader>
        <p className="text-muted-foreground">{t('secretHint')}</p>
        <div className="flex gap-1">
          <Input
            aria-label={t('value')}
            type={visible ? 'text' : 'password'}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            autoComplete="off"
          />
          <Button
            size="icon"
            variant="outline"
            title={t('visibility')}
            aria-label={t('visibility')}
            aria-pressed={visible}
            onClick={() => setVisible(!visible)}
          >
            <Icon icon={visible ? EyeOff : Eye} />
          </Button>
        </div>
        {error !== undefined && <ErrorState error={error} />}
        <DialogFooter>
          <Button
            disabled={!value}
            loading={busy}
            onClick={() => {
              const id = existing || crypto.randomUUID();
              setBusy(true);
              void apiDebugger.secret(id, value).then(
                () => {
                  onSave(id);
                  close();
                },
                (error: unknown) => {
                  setError(error);
                  setBusy(false);
                },
              );
            }}
          >
            {t('save')}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

const AUTH_KINDS = ['inherit', 'none', 'bearer', 'basic', 'header', 'query', 'oauth'] as const;
export function AuthEditor({
  auth,
  onChange,
  suggestions,
}: {
  auth: ApiAuth;
  onChange: (auth: ApiAuth) => void;
  suggestions?: string[];
}) {
  const { t } = useTranslation('api');
  const list = useId();
  const input = AUTH_KINDS.indexOf(auth.kind) >= 2;
  return (
    <div className="space-y-(--dt-space-control)">
      <label className="grid max-w-lg gap-1">
        {t('auth')}
        <ApiSelect
          value={auth.kind}
          onChange={(event) => onChange({ ...auth, kind: event.target.value as ApiAuth['kind'] })}
        >
          {AUTH_KINDS.map((value) => (
            <option key={value} value={value}>
              {t(`authKind.${value}`)}
            </option>
          ))}
        </ApiSelect>
      </label>
      {input && (
        <>
          {auth.kind !== 'bearer' && auth.kind !== 'oauth' && (
            <label className="grid max-w-lg gap-1">
              {t(auth.kind === 'basic' ? 'username' : 'key')}
              <Input
                value={auth.key}
                onChange={(event) => onChange({ ...auth, key: event.target.value })}
                autoComplete="off"
              />
            </label>
          )}
          <label className="grid max-w-lg gap-1">
            {t('credentialReference')}
            <Input
              value={auth.reference}
              list={list}
              onChange={(event) => onChange({ ...auth, reference: event.target.value })}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <datalist id={list}>
            {suggestions?.map((key) => (
              <option key={key} value={`{{${key}}}`} />
            ))}
          </datalist>
          <p className="text-(--dt-font-size-caption) text-muted-foreground">{t('authHint')}</p>
        </>
      )}
    </div>
  );
}
