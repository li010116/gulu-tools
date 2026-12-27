import { HotkeyRecorder } from '@/components/shortcuts/HotkeyRecorder';
import { catalog } from '@/shared/ipc/launcher';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp, ArrowDown, Plus } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import { useSettingsStore, useShortcutStore, useLocaleStore } from '@/stores';
import { formatFileSize, formatNumber } from '@/i18n/formatters';
import { control, operation, type Status, type Kind } from '@/shared/ipc/launcher';
import { normalizeAccelerator, validateShortcutBinding } from '@/shared/shortcuts';
import {
  config,
  commands,
  kinds,
  systems,
  prefix,
  prefixes,
  validUrl,
  type Config,
  type Engine,
  type Custom,
} from './providers';
import { readMarks, saveMarks } from './history';
import './launcher.css';
const blank = {
  name: '',
  type: 'path' as const,
  target: '',
  alias: '',
  description: '',
  group: '',
  keywords: '',
  icon: '',
  hotkey: '',
  enabled: true,
  id: '',
};
const toggle = (list: Kind[], kind: Kind) =>
  list.includes(kind) ? list.filter((k) => k !== kind) : [...list, kind];
function ConnectionStatus({ kind }: { kind: 'windows' | 'everything' }) {
  const { t } = useTranslation('launcher');
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    void catalog(kind, '', controller.signal)
      .then(() => {
        if (!controller.signal.aborted) setStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('unavailable');
      });
    return () => controller.abort();
  }, [kind]);
  return t(status);
}
export default function SearchSettings() {
  const { t: translate } = useTranslation('launcher');
  const t = translate as unknown as (key: string, opts?: Record<string, unknown>) => string;
  const locale = useLocaleStore((s) => s.formattingLocale);
  const raw = useSettingsStore((s) => s.moduleSettings.launcher);
  const c = useMemo(() => config(raw), [raw]);
  const hot = useShortcutStore((s) => s.globalStatuses['global.launcher']);
  const navigate = useNavigate();
  const [problem, error] = useState('');
  const [status, setStatus] = useState<Status>();
  const [remove, ask] = useState<{ title: string; run: () => void }>();
  const [engine, web] = useState<Engine>();
  const [at, setAt] = useState(-1);
  const [action, form] = useState<Custom>();
  const [pathType, choosePath] = useState<'exclude' | 'apps' | 'roots'>('roots');
  const [excluded, setExcluded] = useState('');
  const [marks, refresh] = useState(() => readMarks(c.days));
  const sync = () =>
    void control('status')
      .then(setStatus)
      .catch(() => error('unavailable'));
  useEffect(() => {
    sync();
    const id = setInterval(sync, 2000);
    return () => clearInterval(id);
  }, []);
  const save = async (patch: Partial<Config>, job?: 'refresh' | 'clear') => {
    error('');
    try {
      await useSettingsStore.getState().updateModuleConfig('launcher', { ...c, ...patch });
      if (job) {
        await control(job);
        sync();
      }
      if (patch.days) refresh(saveMarks(patch.days));
    } catch {
      error('failed');
    }
  };
  const pick = async (key: 'roots' | 'apps' | 'exclude') => {
    const path = await operation<string | null>('folderPick', t(key));
    if (path && !c[key].includes(path) && path.length > 3)
      void save({ [key]: [...c[key], path] }, 'refresh');
  };
  const flag = (
    k:
      | 'windowsSearch'
      | 'pinyin'
      | 'fuzzy'
      | 'preview'
      | 'clipboard'
      | 'recent'
      | 'favorites'
      | 'incognito',
  ) => (
    <label key={k} id={'setting-launcher-' + k}>
      <input type="checkbox" checked={c[k]} onChange={() => void save({ [k]: !c[k] })} />
      {t(k)}
    </label>
  );
  const valid = (a: Custom) => {
    if (!a.name.trim() || !a.target || a.target.includes('\0')) return false;
    if (
      a.hotkey &&
      (!validateShortcutBinding(a.hotkey, 'context').valid ||
        Object.values(marks).some((m) => m.hotkey && m.hotkey === normalizeAccelerator(a.hotkey)) ||
        useShortcutStore
          .getState()
          .getAllEffectiveBindings()
          .some((b) => b.enabled && b.accelerator === normalizeAccelerator(a.hotkey)) ||
        c.custom.some(
          (x) =>
            x.id !== a.id &&
            x.hotkey &&
            normalizeAccelerator(x.hotkey) === normalizeAccelerator(a.hotkey),
        ))
    )
      return false;
    return a.type === 'path'
      ? /^[a-z]:[\\/]/i.test(a.target)
      : a.type === 'web'
        ? validUrl(a.target)
        : a.type === 'command'
          ? commands().some((x) => x.id === a.target)
          : systems.includes(a.target);
  };
  const submit = (a: Custom) => {
    if (!valid(a)) {
      error('invalid');
      return;
    }
    const x = { ...a, id: a.id || crypto.randomUUID() };
    void save({ custom: [...c.custom.filter((o) => o.id !== x.id), x] });
    form(undefined);
  };
  const down = (msg: string, run: () => void) => (
    <Button size="sm" variant="ghost" onClick={() => ask({ title: msg, run })}>
      {t('remove')}
    </Button>
  );
  return (
    <div className="ls-settings">
      {problem && (
        <p className="ls-alert" role="alert">
          {t(problem)}
        </p>
      )}
      <section>
        <h3>{t('basic')}</h3>
        <div className="ls-line">
          <Button variant="outline" onClick={() => void navigate('/settings?section=shortcuts')}>
            {t('hotkey')} <kbd>{hot?.accelerator || '—'}</kbd>
          </Button>
          {hot?.enabled && !hot.registered && <span className="ls-alert">{t('conflict')}</span>}
          {(['position', 'scope', 'defaultAction'] as const).map((k) => (
            <label key={k}>
              {t(k)}
              <select value={c[k]} onChange={(e) => void save({ [k]: e.target.value })}>
                {k === 'scope' ? (
                  <>
                    <option value="">{t('all')}</option>
                    {kinds.map((x) => (
                      <option key={x} value={prefix(x)}>
                        {t('kind.' + x)}
                      </option>
                    ))}
                  </>
                ) : (
                  (k === 'position' ? ['cursor', 'saved', 'current'] : ['open', 'reveal']).map(
                    (x) => (
                      <option key={x} value={x}>
                        {t(k === 'position' ? x : 'op.' + x)}
                      </option>
                    ),
                  )
                )}
              </select>
            </label>
          ))}
          {flag('pinyin')}
          {flag('fuzzy')}
          {flag('preview')}
          {flag('recent')}
          {flag('favorites')}
        </div>
      </section>
      <section>
        <h3>{t('index')}</h3>
        <small>{t('indexTip')}</small>
        <div className="ls-line">
          {flag('windowsSearch')}
          {c.windowsSearch && (
            <small role="status">
              {c.incognito ? t('privatePaused') : <ConnectionStatus kind="windows" />}
            </small>
          )}
        </div>
        <small>{t('windowsTip')}</small>
        <div className="ls-line">
          <label>
            Everything HTTP · 127.0.0.1
            <input
              type="number"
              min={0}
              max={65535}
              defaultValue={c.everything}
              onBlur={(e) =>
                void save({ everything: Math.min(65535, Math.max(0, Math.floor(+e.target.value))) })
              }
            />
          </label>
          {c.everything > 0 && (
            <small role="status">
              {c.incognito ? (
                t('privatePaused')
              ) : (
                <ConnectionStatus key={c.everything} kind="everything" />
              )}
            </small>
          )}
        </div>
        <small>{t('everythingTip')}</small>
        <div className="ls-line">
          {status && (
            <>
              <b>{t(status.paused ? 'paused' : status.busy ? 'indexing' : 'ready')}</b>
              {t('countLabel', {
                n: formatNumber(status.count, locale),
                size: formatFileSize(status.bytes, locale),
              })}
              {(status.errors > 0 || status.capped) && <small>{t('warning')}</small>}
            </>
          )}
          <Button variant="outline" onClick={() => void save({ paused: !c.paused }, 'refresh')}>
            {t(c.paused ? 'resume' : 'pause')}
          </Button>
          <Button variant="outline" onClick={() => void save({ paused: false }, 'refresh')}>
            {t('rebuild')}
          </Button>
          <Button
            variant="ghost"
            onClick={() =>
              ask({ title: t('clear'), run: () => void save({ paused: true }, 'clear') })
            }
          >
            {t('clear')}
          </Button>
        </div>
        {(['roots', 'apps', 'exclude'] as const).map((k) => (
          <div key={k} className="ls-line">
            <Button size="sm" variant="outline" onClick={() => void pick(k)}>
              <Plus />
              {t(k)}
            </Button>
            {c[k].map((p) => (
              <Button
                size="sm"
                key={p}
                variant="ghost"
                title={t('remove')}
                onClick={() =>
                  ask({
                    title: p,
                    run: () => void save({ [k]: c[k].filter((x) => x !== p) }, 'refresh'),
                  })
                }
              >
                {p} ×
              </Button>
            ))}
          </div>
        ))}
        <div className="ls-line">
          <select
            aria-label={t('index')}
            value={pathType}
            onChange={(e) => choosePath(e.target.value as typeof pathType)}
          >
            {['roots', 'apps', 'exclude'].map((k) => (
              <option value={k} key={k}>
                {t(k)}
              </option>
            ))}
          </select>
          <Input
            className="max-w-xs"
            placeholder={t(pathType)}
            value={excluded}
            onChange={(e) => setExcluded(e.target.value)}
          />
          <Button
            disabled={!excluded.trim()}
            onClick={() => {
              const path = excluded.trim();
              if (
                pathType !== 'exclude' &&
                (!/^[a-z]:[\\/].+/i.test(path) || path.split(/[\\/]/).includes('..'))
              ) {
                error('invalid');
                return;
              }
              void save({ [pathType]: [...new Set([...c[pathType], path])] }, 'refresh');
              setExcluded('');
            }}
          >
            {t('add')}
          </Button>
        </div>
      </section>
      <section>
        <h3>{t('sources')}</h3>
        {c.priority.map((k, i) => (
          <div key={k} className="ls-line">
            <label className="flex-1">
              <input
                type="checkbox"
                checked={!c.disabled.includes(k)}
                onChange={() => void save({ disabled: toggle(c.disabled, k) })}
              />
              {t('kind.' + k)} <kbd>{prefix(k)}</kbd>
            </label>
            <label>
              {t('limit')}
              <input
                type="number"
                min={1}
                max={90}
                defaultValue={c.limits?.[k] || c.limit}
                onBlur={(e) =>
                  void save({
                    limits: {
                      ...c.limits,
                      [k]: Math.min(90, Math.max(1, Math.round(+e.target.value))),
                    },
                  })
                }
              />
            </label>
            {!['clip', 'calc', 'web', 'process', 'port'].includes(k) && (
              <label>
                <input
                  type="checkbox"
                  checked={c.skip.includes(k)}
                  onChange={() => void save({ skip: toggle(c.skip, k) })}
                />
                {t('skip')}
              </label>
            )}
            {[-1, 1].map((dir) => (
              <Button
                variant="outline"
                key={dir}
                size="icon-sm"
                aria-label={t(dir === 1 ? 'down' : 'up')}
                disabled={!c.priority[i + dir]}
                onClick={() => {
                  const priority = [...c.priority];
                  priority.splice(i, 1);
                  priority.splice(i + dir, 0, k);
                  void save({ priority });
                }}
              >
                {dir === 1 ? <ArrowDown /> : <ArrowUp />}
              </Button>
            ))}
          </div>
        ))}
      </section>
      <section>
        <h3>{t('privacy')}</h3>
        <small>{t('historyTip')}</small>
        <div className="ls-line">
          {flag('incognito')}
          {flag('clipboard')}
          <label>
            {t('days')}
            <input
              type="number"
              defaultValue={c.days}
              min={1}
              max={365}
              onBlur={(e) => void save({ days: Math.min(365, Math.max(1, +e.target.value)) })}
            />
          </label>
          <Button
            variant="outline"
            onClick={() =>
              ask({
                title: t('clearHistory'),
                run: () => refresh(saveMarks(c.days, undefined, {}, true)),
              })
            }
          >
            {t('clearHistory')}
          </Button>
        </div>
        {Object.entries(marks)
          .filter(([, m]) => m.hidden || m.alias)
          .map(([id, m]) => (
            <div key={id} className="ls-line">
              <span className="flex-1 truncate">
                {m.alias} {id}
              </span>
              <Button
                variant="outline"
                onClick={() => refresh(saveMarks(c.days, id, { hidden: false, alias: '' }))}
              >
                {t('restore')}
              </Button>
            </div>
          ))}
      </section>
      <section>
        <h3>{t('kind.web')}</h3>
        {c.engines.map((o, i) => (
          <div className="ls-line" key={o.key}>
            <span className="flex-1 truncate" title={o.url}>
              <kbd>{o.key}:</kbd> {o.name}
            </span>
            {i > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void save({ engines: [o, ...c.engines.filter((x) => x !== o)] })}
              >
                {t('primary')}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                web(o);
                setAt(i);
              }}
            >
              {t('edit')}
            </Button>
            {down(o.name, () => void save({ engines: c.engines.filter((x) => x !== o) }))}
          </div>
        ))}
        {engine ? (
          <>
            <div className="ls-fields">
              {(['name', 'key', 'url'] as const).map((k) => (
                <Input
                  key={k}
                  placeholder={t(k)}
                  aria-label={t(k)}
                  value={engine[k]}
                  onChange={(e) => web({ ...engine, [k]: e.target.value })}
                />
              ))}
            </div>
            <div className="ls-line">
              <Button
                onClick={() => {
                  if (
                    !engine.name ||
                    !/^[a-z][\w-]*$/.test(engine.key) ||
                    prefixes.includes(engine.key + ':') ||
                    c.engines.some((x, i) => i !== at && x.key === engine.key) ||
                    !engine.url.includes('{q}') ||
                    !validUrl(engine.url)
                  ) {
                    error('invalid');
                    return;
                  }
                  const engines = [...c.engines];
                  engines[at < 0 ? engines.length : at] = engine;
                  void save({ engines });
                  web(undefined);
                }}
              >
                {t('save')}
              </Button>
              <Button variant="ghost" onClick={() => web(undefined)}>
                {t('cancel')}
              </Button>
            </div>
          </>
        ) : (
          <Button
            variant="outline"
            onClick={() => {
              setAt(-1);
              web({ name: '', key: '', url: '' });
            }}
          >
            {t('add')}
          </Button>
        )}
      </section>
      <section>
        <h3>{t('kind.custom')}</h3>
        <small>
          {t('review')} {t('shortcutTip')}
        </small>
        {c.custom.map((o) => (
          <div key={o.id} className="ls-line">
            <span className="min-w-0 flex-1 truncate" title={o.target}>
              {o.icon} {o.name} · {o.target}
            </span>
            <label>
              <input
                type="checkbox"
                checked={o.enabled}
                onChange={() =>
                  o.enabled
                    ? void save({
                        custom: c.custom.map((x) => (x === o ? { ...o, enabled: false } : x)),
                      })
                    : submit({ ...o, enabled: true })
                }
              />
              {t('enabled')}
            </label>
            <Button size="sm" variant="outline" onClick={() => form(o)}>
              {t('edit')}
            </Button>
            {down(o.name, () => void save({ custom: c.custom.filter((x) => x !== o) }))}
          </div>
        ))}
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
                    ? commands().map((x) => (
                        <option key={x.id} value={x.id}>
                          {t(x.titleKey)}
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
              <Button onClick={() => submit(action)}>{t('save')}</Button>
              <Button variant="ghost" onClick={() => form(undefined)}>
                {t('cancel')}
              </Button>
            </div>
          </>
        )}
        <div className="ls-line">
          <Button variant="outline" onClick={() => form(blank)}>
            {t('add')}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              const a = document.createElement('a');
              a.href = URL.createObjectURL(
                new Blob([JSON.stringify(c.custom, null, 2)], { type: 'application/json' }),
              );
              a.download = 'launcher.json';
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 10000);
            }}
          >
            {t('export')}
          </Button>
          <label>
            {t('import')}
            <input
              type="file"
              accept=".json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                e.target.value = '';
                try {
                  if (file.size > 524288) throw Error();
                  const data = JSON.parse(await file.text());
                  if (!Array.isArray(data) || !data.length || data.length > 200) throw Error();
                  const items = data.map((x) => {
                    const a = { ...blank };
                    for (const k of Object.keys(blank))
                      if (typeof x[k] === 'string') Object.assign(a, { [k]: x[k] });
                    if (
                      !['web', 'path', 'system', 'command'].includes(a.type) ||
                      !a.name ||
                      !a.target
                    )
                      throw Error();
                    return { ...a, id: crypto.randomUUID(), enabled: false };
                  });
                  void save({ custom: [...c.custom, ...items] });
                } catch {
                  error('invalid');
                }
              }}
            />
          </label>
        </div>
      </section>
      <DangerDialog
        open={!!remove}
        title={t('remove')}
        description={remove?.title}
        onOpenChange={(x) => {
          if (!x) ask(undefined);
        }}
        onConfirm={() => {
          remove?.run();
          ask(undefined);
        }}
      />
    </div>
  );
}
