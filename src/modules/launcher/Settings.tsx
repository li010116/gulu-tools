import { CustomCommands } from './CustomCommands';
import { catalog } from '@/shared/ipc/launcher';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toastManager } from '@/components/ui/toast';
import { ArrowDown, ArrowUp, PanelTopOpen, Plus, RotateCcw } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import { useLocaleStore, useSettingsStore, useShortcutStore } from '@/stores';
import { formatFileSize, formatNumber } from '@/i18n/formatters';
import { control, operation, type Kind, type Status } from '@/shared/ipc/launcher';
import { config, kinds, prefix, prefixes, validUrl, type Config, type Engine } from './providers';
import { readMarks, saveMarks } from './history';
import { ActivityList } from './ActivityList';
import './launcher.css';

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
  const [pathType, choosePath] = useState<'exclude' | 'apps' | 'roots'>('roots');
  const [excluded, setExcluded] = useState('');
  const [marks, refresh] = useState(() => readMarks(c.days));

  useEffect(() => {
    const update = () => refresh(readMarks(c.days));
    window.addEventListener('launcher-history', update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener('launcher-history', update);
      window.removeEventListener('storage', update);
    };
  }, [c.days]);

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
      return true;
    } catch {
      error('failed');
      return false;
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
          {(['scope', 'defaultAction'] as const).map((k) => (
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
                  ['open', 'reveal'].map((x) => (
                    <option key={x} value={x}>
                      {t('op.' + x)}
                    </option>
                  ))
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
        <div className="ls-line ls-placement">
          <label>
            {t('position')}
            <select value={c.position} onChange={(e) => void save({ position: e.target.value })}>
              {['cursor', 'current', 'saved'].map((key) => (
                <option key={key} value={key}>
                  {t(key)}
                </option>
              ))}
            </select>
          </label>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void control('toggle').catch(() => error('failed'))}
          >
            <PanelTopOpen />
            {t('popup')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void control('resetPlacement')
                .then(() => toastManager.add({ title: t('placementReset'), type: 'success' }))
                .catch(() => error('failed'))
            }
          >
            <RotateCcw />
            {t('resetPlacement')}
          </Button>
        </div>
        <small>{t('placementTip')}</small>
      </section>

      <section>
        <h3>{t('fileSourcesTitle')}</h3>
        <small>{t('fileSourcesTip')}</small>
        <div className="ls-line">
          <b>{t('localIndexSource')}</b>
          {status && (
            <>
              <span>{t(status.paused ? 'paused' : status.busy ? 'indexing' : 'ready')}</span>
              <span>
                {t('countLabel', {
                  n: formatNumber(status.count, locale),
                  size: formatFileSize(status.bytes, locale),
                })}
              </span>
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
        <small>{t('indexTip')}</small>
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
        <div className="ls-line">
          {flag('windowsSearch')}
          <small role="status">
            {!c.windowsSearch ? (
              t('disabled')
            ) : c.incognito ? (
              t('privatePaused')
            ) : (
              <ConnectionStatus kind="windows" />
            )}
          </small>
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
          <small role="status">
            {c.everything <= 0 ? (
              t('disabled')
            ) : c.incognito ? (
              t('privatePaused')
            ) : (
              <ConnectionStatus key={c.everything} kind="everything" />
            )}
          </small>
        </div>
        <small>{t('everythingTip')}</small>
      </section>

      <section>
        <div className="ls-line">
          <h3 className="flex-1">{t('categoryPriorityTitle')}</h3>
          <Button size="sm" variant="outline" onClick={() => void save({ priority: [...kinds] })}>
            <RotateCcw />
            {t('resetPriority')}
          </Button>
        </div>
        <small>{t('categoryPriorityTip')}</small>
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
        <ActivityList marks={marks} days={c.days} ask={ask} />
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
      <CustomCommands items={c.custom} marks={marks} onSave={(custom) => save({ custom })} />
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
