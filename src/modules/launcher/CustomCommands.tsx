import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Download, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SearchInput } from '@/components/ui/input-extras';
import { HotkeyRecorder } from '@/components/shortcuts/HotkeyRecorder';
import { ConfirmDialog, DangerDialog } from '@/components/ui/confirm-dialog';
import { useLocaleStore, useShortcutStore } from '@/stores';
import { translateDynamicKey as tr } from '@/i18n';
import { formatNumber } from '@/i18n/formatters';
import { operation, type Marks } from '@/shared/ipc/launcher';
import { commands } from './providers';
import { normalizeAccelerator } from '@/shared/shortcuts';
import { blank, checkShortcut, cleanCommand, prepareImport, systems, type Custom } from './custom';

interface Props {
  items: Custom[];
  marks: Marks;
  onSave: (items: Custom[]) => Promise<boolean>;
}
export function CustomCommands({ items, marks, onSave }: Props) {
  const { t: translate } = useTranslation('launcher');
  const t = translate as unknown as (key: string, opts?: Record<string, unknown>) => string;
  const locale = useLocaleStore((s) => s.formattingLocale);
  const count = (n: number) => formatNumber(n, locale);
  const input = useRef<HTMLInputElement>(null);
  const [action, form] = useState<Custom>();
  const [remove, ask] = useState<Custom>();
  const [enable, review] = useState<Custom>();
  const [pending, preview] = useState<ReturnType<typeof prepareImport>>();
  const [busy, setBusy] = useState(false);
  const [problem, error] = useState('');
  const [term, filter] = useState('');
  const [limit, setLimit] = useState(15);
  const [scope, choose] = useState('all');
  const available = commands();
  const titles = new Map(available.map((c) => [c.id, tr(c.titleKey)]));
  const ids = new Set(titles.keys());
  const describe = (a: Custom) => {
    if (a.type === 'command') return titles.get(a.target) || a.target;
    if (a.type === 'system' && systems.includes(a.target)) return t('sys.' + a.target);
    return a.target;
  };
  const bindings = useShortcutStore.getState().getAllEffectiveBindings();
  const filtered = items.filter(
    (a) =>
      (scope === 'all' || a.enabled === (scope === 'enabled')) &&
      [a.name, a.alias, a.keywords, a.group, a.description, a.hotkey, a.target].some((v) =>
        v.toLowerCase().includes(term.trim().toLowerCase()),
      ),
  );
  const conflict = (a: Custom) => {
    if (!a.hotkey) return '';
    const issue = checkShortcut(a.hotkey, items, marks, bindings, { command: a.id });
    return issue
      ? t(issue.key, { owner: issue.titleKey ? tr(issue.titleKey) : issue.owner, hotkey: a.hotkey })
      : '';
  };
  const incoming = new Map<string, string>();
  const staged = pending?.items.map((a) => {
    const key = normalizeAccelerator(a.hotkey);
    const previous = key && incoming.get(key);
    if (key && !previous) incoming.set(key, a.name);
    const warning =
      conflict(a) || (previous ? t('sharedImportKey', { owner: previous, hotkey: a.hotkey }) : '');
    return { a, warning };
  });
  const save = async (next: Custom[]) => {
    if (busy) return false;
    setBusy(true);
    error('');
    try {
      const ok = await onSave(next);
      if (!ok) error(t('failed'));
      return ok;
    } finally {
      setBusy(false);
    }
  };
  const submit = async (draft: Custom) => {
    const item = cleanCommand(draft, ids);
    if (!item) {
      error(t('invalidTarget'));
      return;
    }
    const issue = item.enabled && conflict(item);
    if (issue) {
      error(issue);
      return;
    }
    if (await save(draft.id ? items.map((x) => (x.id === item.id ? item : x)) : [item, ...items]))
      form(undefined);
  };
  const readFile = async (file: File) => {
    error('');
    try {
      if (file.size > 524288) throw Error();
      const data: unknown = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
      preview(prepareImport(data, items, ids));
    } catch {
      error(t('badImport'));
    }
  };
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' }),
    );
    a.download = 'launcher.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  return (
    <section className="ls-custom">
      <div className="ls-line">
        <h3 className="flex-1">
          {t('kind.custom')} · {count(items.length)}
        </h3>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !!action || !!pending}
          onClick={() => input.current?.click()}
        >
          <Upload />
          {t('import')}
        </Button>
        <input
          ref={input}
          type="file"
          hidden
          accept=".json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void readFile(file);
          }}
        />
        <Button size="sm" variant="outline" disabled={!items.length} onClick={download}>
          <Download />
          {t('export')}
        </Button>
        <Button
          size="sm"
          disabled={busy || !!pending || !!action}
          onClick={() => {
            error('');
            filter('');
            form(blank);
          }}
        >
          <Plus />
          {t('add')}
        </Button>
      </div>
      <small>
        {t('review')} {t('shortcutTip')}
      </small>
      {problem && (
        <p role="alert" className="ls-alert">
          {problem}
        </p>
      )}
      {pending && (
        <div className="ls-command-review">
          <strong>
            {t('importSummary', {
              ready: count(pending.items.length),
              invalid: count(pending.invalid),
              duplicate: count(pending.duplicates),
            })}
          </strong>
          <div className="ls-import-list">
            {staged?.map(({ a, warning }) => (
              <div key={a.id} className="ls-command-row">
                <strong>{a.name}</strong> {a.hotkey && <kbd>{a.hotkey}</kbd>}
                <small className="block break-all" title={a.target}>
                  {describe(a)}
                </small>
                {warning && <p className="ls-alert">{warning}</p>}
              </div>
            ))}
          </div>
          <div className="ls-line">
            <Button
              disabled={busy || !pending.items.length}
              onClick={async () => {
                if (await save([...pending.items, ...items])) {
                  preview(undefined);
                  choose('disabled');
                  filter('');
                  setLimit(15);
                }
              }}
            >
              {t('importDisabled')}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => preview(undefined)}>
              {t('cancel')}
            </Button>
          </div>
        </div>
      )}
      {action && (
        <>
          <div className="ls-fields">
            <select
              aria-label={t('kind.custom')}
              value={action.type}
              onChange={(e) =>
                form({ ...action, type: e.target.value as Custom['type'], target: '' })
              }
            >
              {['path', 'web', 'command', 'system'].map((k) => (
                <option key={k} value={k}>
                  {t(k === 'path' ? k : k === 'system' ? 'kind.setting' : 'kind.' + k)}
                </option>
              ))}
            </select>
            {(['name', 'alias', 'description', 'keywords', 'group', 'icon'] as const).map((k) => (
              <Input
                key={k}
                maxLength={k === 'icon' ? 4 : 150}
                value={action[k]}
                aria-label={t(k)}
                placeholder={t(k)}
                onChange={(e) => form({ ...action, [k]: e.target.value })}
              />
            ))}
            <HotkeyRecorder
              scope="context"
              value={action.hotkey}
              onCapture={(hotkey) => form({ ...action, hotkey })}
              onClear={() => form({ ...action, hotkey: '' })}
              onRecordingChange={(v) => useShortcutStore.getState().setRecording(v)}
            />
            {action.type === 'command' || action.type === 'system' ? (
              <select
                aria-label={t('target')}
                value={action.target}
                onChange={(e) => form({ ...action, target: e.target.value })}
              >
                <option value="">{t('target')}</option>
                {action.type === 'command'
                  ? available.map((x) => (
                      <option key={x.id} value={x.id}>
                        {tr(x.titleKey)}
                      </option>
                    ))
                  : systems.map((x) => (
                      <option key={x} value={x}>
                        {t('sys.' + x)}
                      </option>
                    ))}
              </select>
            ) : (
              <Input
                value={action.target}
                aria-label={t('target')}
                placeholder={t('target')}
                onChange={(e) => form({ ...action, target: e.target.value })}
              />
            )}
          </div>
          <div className="ls-line">
            {action.type === 'path' &&
              (['file', 'folder'] as const).map((k) => (
                <Button
                  variant="outline"
                  key={k}
                  onClick={async () => {
                    const target = await operation<string | null>(k + 'Pick', t('target'));
                    if (target) form({ ...action, target });
                  }}
                >
                  {t('kind.' + k)}
                </Button>
              ))}
            <Button disabled={busy} onClick={() => void submit(action)}>
              {t('save')}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                error('');
                form(undefined);
              }}
            >
              {t('cancel')}
            </Button>
          </div>
        </>
      )}
      {!action && !pending && items.length > 0 && (
        <>
          <div className="ls-line">
            <SearchInput
              className="min-w-0 flex-1"
              placeholder={t('findCommand')}
              aria-label={t('findCommand')}
              onSearch={(s) => {
                filter(s);
                setLimit(15);
              }}
            />
            <select
              aria-label={t('commandStatus')}
              value={scope}
              onChange={(e) => {
                choose(e.target.value);
                setLimit(15);
              }}
            >
              {['all', 'enabled', 'disabled'].map((x) => (
                <option key={x} value={x}>
                  {t(x)}
                </option>
              ))}
            </select>
          </div>
          {!filtered.length && <small>{t('empty')}</small>}
          {filtered.slice(0, limit).map((o) => (
            <div key={o.id} className="ls-line ls-command-row">
              <div className="min-w-0 flex-1">
                <strong className="block truncate">
                  {[o.icon, o.name, o.alias, o.group].filter(Boolean).join(' · ')}
                </strong>
                <small className="block truncate" title={o.target}>
                  {describe(o)}
                </small>
              </div>
              {o.hotkey && <kbd>{o.hotkey}</kbd>}
              <label>
                <input
                  type="checkbox"
                  disabled={busy}
                  aria-label={t('enableCommand', { name: o.name })}
                  checked={o.enabled}
                  onChange={() => {
                    error('');
                    if (o.enabled)
                      void save(items.map((x) => (x === o ? { ...o, enabled: false } : x)));
                    else if (!cleanCommand(o, ids)) error(t('invalidTarget'));
                    else if (conflict(o)) error(conflict(o));
                    else review(o);
                  }}
                />
                {t('enabled')}
              </label>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  error('');
                  filter('');
                  form(o);
                }}
              >
                {t('edit')}
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => ask(o)}>
                {t('remove')}
              </Button>
            </div>
          ))}
          {filtered.length > limit && (
            <Button variant="outline" onClick={() => setLimit((n) => n + 15)}>
              {t('more')}
            </Button>
          )}
        </>
      )}
      <ConfirmDialog
        open={!!enable}
        onOpenChange={(open) => {
          if (!open) review(undefined);
        }}
        loading={busy}
        title={t('enableCommand', { name: enable?.name })}
        confirmLabel={t('enabled')}
        description={
          <span className="break-all">
            {enable && describe(enable)}
            {enable && describe(enable) !== enable.target && (
              <>
                <br />
                {enable.target}
              </>
            )}
            {enable?.hotkey && (
              <>
                <br />
                <kbd>{enable.hotkey}</kbd>
              </>
            )}
          </span>
        }
        onConfirm={async () => {
          if (enable) await submit({ ...enable, enabled: true });
        }}
      />
      <DangerDialog
        open={!!remove}
        onOpenChange={(open) => {
          if (!open) ask(undefined);
        }}
        loading={busy}
        title={t('remove')}
        description={remove?.name}
        onConfirm={async () => {
          if (remove) await save(items.filter((x) => x.id !== remove.id));
        }}
      />
    </section>
  );
}
