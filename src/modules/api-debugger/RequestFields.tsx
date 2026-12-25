import { useId, useRef, useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  GripVertical,
  Ellipsis,
  KeyRound,
  Plus,
  Trash2,
} from 'lucide-react';
import { Menu, MenuTrigger, MenuPopup, MenuItem } from '@/components/ui/menu';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Icon } from '@/components/icons';
import { ErrorState } from '@/components/feedback';
import {
  Dialog,
  DialogPopup,
  DialogPanel,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { apiDebugger, type ApiAuth, type ApiField } from '@/shared/ipc/apiDebugger';
import { toastManager } from '@/components/ui/toast';
import { bulkText, applyBulk, pasteCells } from './fieldRows';
import { moveItem, newField, sensitiveKey } from './requestModel';
import { VariableInput } from './VariableInput';

export function ApiSelect({ className = '', ...props }: ComponentProps<'select'>) {
  return (
    <select
      {...props}
      className={`min-w-0 rounded-md border border-input bg-background px-(--dt-control-px-sm) min-h-(--dt-control-h-sm) text-(--dt-font-size-body) outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${className}`}
    />
  );
}

interface FieldEditorProps {
  id?: string;
  title: string;
  rows: ApiField[];
  onChange: (rows: ApiField[]) => void;
  variables?: boolean;
  suggestions?: string[];
  keySuggestions?: string[];
}

export function FieldEditor({
  id,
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
  const [bulkError, setBulkError] = useState<string>();
  const [secret, setSecret] = useState<number | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const focusCell = (index: number, column = 'key') =>
    grid.current
      ?.querySelector<HTMLInputElement>(`[data-row="${index}"] input[data-column="${column}"]`)
      ?.focus();
  const patch = (index: number, update: Partial<ApiField>) =>
    onChange(
      index === rows.length
        ? [...rows, { ...newField(), ...update }]
        : rows.map((row, i) => (i === index ? { ...row, ...update } : row)),
    );
  const editable = rows.length < 128 ? [...rows, newField()] : rows;
  return (
    <section id={id} aria-label={title} className="api-fields min-w-0 space-y-(--dt-space-inline)">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium text-(--dt-font-size-body)">{title}</h3>
        <div className="flex gap-1">
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              setBulkError(undefined);
              setBulk(bulkText(rows));
            }}
          >
            {t('bulk')}
          </Button>
          <Button
            size="xs"
            variant="outline"
            onClick={() => focusCell(rows.length)}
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
      <div className="api-grid-scroll" ref={grid} role="table" aria-label={title}>
        <div className="api-field-row api-field-head" role="row">
          <span role="columnheader" aria-label={t('enabled')} />
          <span role="columnheader">{t('key')}</span>
          <span role="columnheader">{t('value')}</span>
          <span role="columnheader">{t('description')}</span>
          <span role="columnheader" aria-label={t('requestActions')} />
        </div>
        {editable.map((row, i) => (
          <div
            key={i}
            role="row"
            data-row={i}
            data-empty={i === rows.length}
            data-enabled={row.enabled}
            className="api-field-row"
            onPaste={(event) => {
              if (!(event.target instanceof HTMLInputElement)) return;
              const column = event.target.dataset.column;
              const text = event.clipboardData.getData('text');
              if (!column || !/[\t\n]/.test(text)) return;
              event.preventDefault();
              const result = pasteCells(rows, i, column, text);
              if (typeof result === 'string') toastManager.add({ type: 'error', title: t(result) });
              else onChange(result);
            }}
            onKeyDown={(event) => {
              if (
                event.key !== 'Enter' ||
                event.ctrlKey ||
                event.altKey ||
                event.metaKey ||
                event.nativeEvent.isComposing ||
                !(event.target instanceof HTMLInputElement)
              )
                return;
              const column = event.target.dataset.column;
              if (!column) return;
              event.preventDefault();
              focusCell(i + (event.shiftKey ? -1 : 1), column);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              if (drag.current !== null) {
                event.preventDefault();
                onChange(moveItem(rows, drag.current, Math.min(i, rows.length - 1)));
                drag.current = null;
              }
            }}
          >
            <div role="cell" className="api-row-start">
              {i === rows.length ? (
                <Icon icon={Plus} size={14} />
              ) : (
                <>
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
                </>
              )}
            </div>
            <div role="cell">
              <VariableInput
                keys={suggestions}
                unstyled
                data-column="key"
                size="sm"
                aria-label={t('key')}
                placeholder={t('key')}
                list={`${optionId}-key`}
                spellCheck={false}
                value={row.key}
                onValue={(key) => patch(i, { key })}
              />
            </div>
            <div role="cell">
              {variables && row.sensitive ? (
                <Button
                  data-column="value"
                  size="sm"
                  variant="outline"
                  onClick={() => setSecret(i)}
                >
                  <Icon icon={KeyRound} />
                  {row.value ? t('replaceSecret') : t('setSecret')}
                </Button>
              ) : (
                <VariableInput
                  keys={suggestions}
                  unstyled
                  data-column="value"
                  size="sm"
                  aria-label={t('value')}
                  placeholder={t('value')}
                  spellCheck={false}
                  value={row.value}
                  list={`${optionId}-value`}
                  type={sensitiveKey(row.key) && !row.value.includes('{{') ? 'password' : 'text'}
                  onValue={(value) => patch(i, { value })}
                />
              )}
            </div>
            <div role="cell">
              <Input
                unstyled
                data-column="description"
                size="sm"
                aria-label={t('description')}
                placeholder={t('description')}
                className="api-field-description"
                value={row.description}
                onChange={(event) => patch(i, { description: event.target.value })}
              />
            </div>
            <div role="cell" className="api-row-actions">
              {i < rows.length && (
                <>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={t('remove')}
                    title={t('remove')}
                    onClick={() => onChange(rows.filter((_, index) => index !== i))}
                  >
                    <Icon icon={Trash2} />
                  </Button>
                  <Menu>
                    <MenuTrigger
                      render={
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          title={t('fieldActions')}
                          aria-label={t('fieldActions')}
                        />
                      }
                    >
                      <Icon icon={Ellipsis} />
                    </MenuTrigger>
                    <MenuPopup align="end">
                      {variables && !row.sensitive && (
                        <MenuItem onClick={() => setSecret(i)}>
                          <Icon icon={KeyRound} />
                          {t('setSecret')}
                        </MenuItem>
                      )}
                      <MenuItem
                        disabled={i === 0}
                        onClick={() => onChange(moveItem(rows, i, i - 1))}
                      >
                        <Icon icon={ArrowUp} />
                        {t('moveUp')}
                      </MenuItem>
                      <MenuItem
                        disabled={i === rows.length - 1}
                        onClick={() => onChange(moveItem(rows, i, i + 1))}
                      >
                        <Icon icon={ArrowDown} />
                        {t('moveDown')}
                      </MenuItem>
                      <MenuItem
                        disabled={rows.length >= 128}
                        onClick={() =>
                          onChange([...rows.slice(0, i + 1), { ...row }, ...rows.slice(i + 1)])
                        }
                      >
                        {t('duplicate')}
                      </MenuItem>
                    </MenuPopup>
                  </Menu>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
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
            <DialogPanel className="grid gap-2">
              <p className="text-muted-foreground">{t('bulkHint')}</p>
              <Textarea
                value={bulk}
                rows={10}
                aria-label={t('bulk')}
                onChange={(event) => {
                  setBulk(event.target.value);
                  setBulkError(undefined);
                }}
                className="font-mono"
              />
              {bulkError && (
                <p role="alert" className="text-destructive-foreground">
                  {bulkError}
                </p>
              )}
            </DialogPanel>
            <DialogFooter>
              <Button variant="outline" onClick={() => setBulk(null)}>
                {t('cancel')}
              </Button>
              <Button
                onClick={() => {
                  const edits = applyBulk(rows, bulk);
                  if (typeof edits === 'string') {
                    setBulkError(t(edits));
                    return;
                  }
                  onChange(edits);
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
    <div className="space-y-(--dt-space-inline)">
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
