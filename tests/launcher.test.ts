import { describe, expect, it } from 'vitest';
import { calculate } from '@/modules/launcher/calculate';
import {
  clean,
  favoritesInOrder,
  findAliasConflict,
  frequent,
  reorder,
  splitMarks,
} from '@/modules/launcher/history';
import {
  bestMatches,
  changeFileFilter,
  changeScope,
  compareHits,
  config,
  groups,
  hitId,
  isCurrentBatch,
  localFolder,
  parse,
  providers,
  registerProvider,
  removeSpan,
  resolveMultipleInText,
  runProvider,
  selectActiveRow,
  selectProviders,
  validUrl,
  type SearchProvider,
} from '@/modules/launcher/providers';
import {
  blank,
  checkShortcut,
  cleanCommand,
  prepareImport,
  storedCommands,
} from '@/modules/launcher/custom';
import {
  dispatchLauncherRoute,
  isAllowedLauncherRoute,
  LauncherLocateError,
} from '@/modules/launcher/action';
import {
  beginTimingSession,
  clearLauncherTimingSamples,
  commitTimingSession,
  getLauncherTimingSamples,
  noteTimingBatch,
  summarizeLatency,
} from '@/modules/launcher/diagnostics';
import {
  LAUNCHER_LOCAL_ROUTE_EVENT,
  emitLauncherRouteAck,
  launcherEventTarget,
  type Hit,
  type LauncherRouteRequest,
} from '@/shared/ipc/launcher';
import { DEFAULT_SHORTCUT_CATALOG } from '@/shared/shortcuts';
describe('launcher', () => {
  it('keeps valid display choices and falls back to the cursor for unknown values', () => {
    expect(config({ position: 'current' }).position).toBe('current');
    expect(config({ position: 'saved' }).position).toBe('saved');
    expect(config({ position: 'unknown' }).position).toBe('cursor');
  });
  it('stages valid commands with new ids and ignores duplicate or unsafe targets', () => {
    const ids = new Set(['module.openMonitor']);
    const file = { ...blank, id: 'old', target: 'C:\\Docs\\file.txt', name: 'Doc' };
    const action = {
      type: 'command',
      target: 'module.openMonitor',
      name: 'Monitor',
      enabled: true,
      id: 'reuse',
      alias: 'mon',
    };
    const result = prepareImport(
      [
        action,
        action,
        { ...file, target: 'c:/docs/file.txt' },
        null,
        { ...file, name: 'Other', target: 'C:\\Docs\\..\\item.exe' },
        { ...action, type: 'web', target: 'file:///C:/test' },
        { ...action, type: 'web', target: 'https://user:pwd@example.org' },
        { ...action, target: 'not.available' },
        { ...action, type: 'system', target: 'display' },
        { ...action, type: 'system', target: 'invalid' },
      ],
      [file],
      ids,
    );
    expect(result.items).toHaveLength(2);
    expect(result.invalid).toBe(6);
    expect(result.duplicates).toBe(2);
    expect(result.items[0]).toMatchObject({ enabled: false, alias: 'mon' });
    expect(result.items[0]?.id).not.toBe('reuse');
    expect(result.items[1]?.enabled).toBe(false);
    expect(() => prepareImport([], [], ids)).toThrow();
    expect(() => prepareImport(Array(201).fill(action), [], ids)).toThrow();
    expect(storedCommands([{ ...file, enabled: 'false' }, file])).toEqual([
      { ...file, enabled: false },
    ]);
  });
  it('reports shortcut owners and allows reuse after disabling or editing the same command', () => {
    const a = { ...blank, id: 'first', name: 'First', target: 'C:\\Docs', hotkey: 'ctrl+shift+y' };
    const key = 'Shift+Ctrl+Y';
    expect(checkShortcut(key, [a], {}, [])).toMatchObject({ owner: 'First' });
    expect(checkShortcut(key, [{ ...a, enabled: false }], {}, [])).toBeUndefined();
    expect(checkShortcut(key, [a], {}, [], { command: a.id })).toBeUndefined();
    expect(
      checkShortcut(key, [], { item: { alias: 'my file', hotkey: a.hotkey } }, []),
    ).toMatchObject({ owner: 'my file' });
    expect(
      checkShortcut(key, [], {}, [
        { enabled: true, accelerator: a.hotkey, descriptor: { titleKey: 'app.open' } },
      ]),
    ).toMatchObject({ titleKey: 'app.open' });
    expect(cleanCommand(a, new Set())?.hotkey).toBe('Ctrl+Shift+Y');
    for (const reserved of ['Alt+1', 'Alt+9', 'Escape', 'A'])
      expect(checkShortcut(reserved, [], {}, [])?.key).toBe('badShortcut');
  });
  it('keeps global and clipboard accelerators separate', () => {
    const lookup = (id: string) => DEFAULT_SHORTCUT_CATALOG.find((d) => d.id === id);
    expect(lookup('global.launcher')).toMatchObject({
      implemented: true,
      defaultEnabled: true,
      defaultAccelerator: 'Alt+Space',
    });
    expect(lookup('global.clipboard')?.defaultAccelerator).toBe('Ctrl+Alt+V');
  });
  it('handles scoped terms, quotes, units, dates and case-insensitive paths', () => {
    const { q } = parse(
      'file:"演示" in:"C:\\Work Files" ext:PDF size>1MiB before:2026-03-01',
      config({}),
      {},
      12,
    );
    expect(q).toMatchObject({
      id: 12,
      text: '演示',
      scope: 'file',
      directory: 'c:\\work files',
      exact: true,
      ext: '.pdf',
      min: 1048577,
      before: Date.parse('2026-03-01') / 1000,
    });
    expect(parse('pid:1234', config({}), {}, 2).q.scope).toBe('process');
  });
  it('normalizes local drive roots and quoted paths without accepting traversal or network paths', () => {
    expect(localFolder('g:')).toBe('G:\\');
    expect(localFolder('"d:/My Files/资料/"')).toBe('D:\\My Files\\资料');
    for (const bad of [
      'C:relative',
      '../x',
      '\\\\server\\share',
      'D:\\..\\private',
      'D:\\a:stream',
      'G:\\.. \\test',
      'C:\\*',
    ])
      expect(localFolder(bad)).toBe('');
  });
  it('combines an applied area with independent filter controls and an editable query', () => {
    const area = { path: 'G:\\Work Space', shallow: true, scan: true };
    const c = config({});
    const filters = changeFileFilter(changeFileFilter('', 'ext:', 'TSX'), 'type:', 'code');
    for (const term of ['index', 'hello world', '']) {
      expect(parse(term, c, {}, 1, area, filters).q).toMatchObject({
        text: term,
        directory: 'g:\\work space',
        shallow: true,
        category: 'code',
        ext: '.tsx',
      });
    }
    expect(parse('file:report in:d:', c, {}, 2, area).q).toMatchObject({
      text: 'report',
      directory: 'd:\\',
    });
    expect(parse('>test', c, {}, 3, area, filters).q).toMatchObject({
      text: 'test',
      directory: '',
      ext: '',
    });
    expect(changeFileFilter('folder:book in:"D:\\My Folder"', 'in:')).toBe('folder:book');
    expect(changeScope('file:book in:"D:\\My Folder" ext:pdf', 'file:', 'command')).toBe('>book');
  });
  it('restricts location filters to filesystem providers', () => {
    const c = config({});
    const ctx = { ...parse('123+456 in:C:', c, {}, 1), c, signal: new AbortController().signal };
    expect(
      providers()
        .filter((p) => p.supports(ctx))
        .map((p) => p.id),
    ).toEqual(['paths']);
  });
  it('never includes clipboard in general queries and keeps Everything opt-in', () => {
    const allowed = (text: string, raw: unknown) => {
      const c = config(raw);
      const ctx = { ...parse(text, c, {}, 3), c, signal: new AbortController().signal };
      return providers()
        .filter((p) => p.supports(ctx))
        .map((p) => p.id);
    };
    expect(allowed('clip:secret', {})).toEqual([]);
    expect(allowed('secret', { clipboard: true })).not.toContain('clip');
    expect(allowed('clip:note', { clipboard: true })).toEqual(['clip']);
    expect(allowed('file:note', {})).not.toContain('Everything');
    expect(allowed('file:note', { everything: 8080, incognito: true })).not.toContain('Everything');
    expect(allowed('file:note', { everything: 8080 })).toContain('Everything');
    const win = { windowsSearch: true };
    expect(allowed('note', win)).not.toContain('Windows Search');
    expect(allowed('file:note', {})).not.toContain('Windows Search');
    expect(allowed('folder:note', win)).toContain('Windows Search');
    expect(allowed('file:note', { ...win, incognito: true })).not.toContain('Windows Search');
    expect(allowed('ext:pdf', win)).toContain('Windows Search');
    expect(allowed('ext:pdf', { ...win, disabled: ['file'] })).not.toContain('Windows Search');
    expect(allowed('file:note', win)).toContain('Windows Search');
    expect(allowed('file:', win)).not.toContain('Windows Search');
    expect(allowed('note size>1MiB', win)).not.toContain('web');
  });
  it('keeps quoted names and paths while editing file filters and changing category', () => {
    const raw = 'file:"report 1.pdf" in:"C:\\My Files" type:image ext:pdf';
    const doc = changeFileFilter(raw, 'type:', 'doc');
    expect(doc).not.toContain('type:image');
    const all = changeScope(doc, 'file:', '');
    expect(parse(all, config({}), {}, 1).q).toMatchObject({
      text: 'report 1.pdf',
      category: 'doc',
      ext: '.pdf',
      directory: 'c:\\my files',
      exact: true,
    });
    expect(changeScope(all, '', 'file')).toEqual(doc);
    expect(changeFileFilter(doc, 'clear')).toBe('file:"report 1.pdf"');
    expect(changeFileFilter('file:size>1MiB type:doc', 'size>', '10MiB')).toEqual(
      'file:type:doc size>10MiB',
    );
  });
  it('merges Windows file paths case-insensitively, preferring local matches on ties', () => {
    const entry = {
      kind: 'file' as const,
      target: 'C:\\Work\\Notes.txt',
      name: 'Notes.txt',
      detail: '',
    };
    const external = { ...entry, detail: 'Windows Search', target: entry.target.toLowerCase() };
    expect(
      groups(
        [
          { entry: external, score: 50 },
          { entry, score: 50 },
        ],
        config({}),
      ),
    ).toEqual([['file', [{ entry, score: 50 }]]]);
  });
  it('builds encoded web targets locally without opening them', async () => {
    const c = config({});
    const ctx = { ...parse('gh:one & two', c, {}, 4), c, signal: new AbortController().signal };
    const hits = await providers()
      .find((p) => p.id === 'web')
      ?.run(ctx);
    expect(hits?.[0]?.entry.target).toBe('https://github.com/search?q=one%20%26%20two');
    expect(validUrl('file:///C:/tmp')).toBe(false);
    expect(validUrl('https://example:secret@localhost/')).toBe(false);
    expect(config({ defaultAction: 'admin' }).defaultAction).toBe('open');
  });
  it('deduplicates targets and orders equal scores by provider', () => {
    const c = config({ priority: ['folder', 'file'] });
    const file = {
      entry: { name: 'readme', kind: 'file' as const, detail: '', target: 'a' },
      score: 22,
    };
    const folder = {
      entry: { name: 'src', kind: 'folder' as const, detail: '', target: 'b' },
      score: 22,
    };
    expect(groups([file, file, folder], c).map(([k, v]) => [k, v.length])).toEqual([
      ['folder', 1],
      ['file', 1],
    ]);
  });
  it('surfaces stronger results across categories without letting a path or history dominate', () => {
    const c = config({ priority: ['file', 'command', 'app'] });
    const app = { name: '微信', target: 'app', kind: 'app' as const, detail: '' };
    const doc = { name: '微信样例.txt', target: 'file', kind: 'file' as const, detail: '' };
    const other = { ...doc, target: 'more', name: 'notes.txt' };
    const hits = [
      { entry: doc, score: 523 },
      { entry: app, score: 735 },
      { entry: other, score: 198 },
    ];
    expect(bestMatches(groups(hits, c), c)).toEqual([app, doc]);
    expect(bestMatches(groups([...hits].reverse(), c), c)).toEqual([app, doc]);
    expect(bestMatches(groups(hits.slice(1), c), c)).toEqual([]);
    const tied = [{ entry: doc, score: 735 }, ...hits];
    expect(bestMatches(groups(tied, c), c)).toEqual([doc, app]);
    expect(bestMatches(groups(tied, config({ disabled: ['file'] })), c)).toEqual([]);
  });
  it('keeps short names first on ties and respects per-kind limits in best matches', () => {
    const c = config({ limits: { app: 1 } });
    const app = { name: 'Git', target: 'git', kind: 'app' as const, detail: '' };
    const other = { ...app, name: 'A Git Client', target: 'other' };
    const folder = { name: 'git', target: 'folder', kind: 'folder' as const, detail: '' };
    const sorted = groups(
      [other, folder, app].map((entry) => ({ entry, score: 540 })),
      c,
    );
    expect(bestMatches(sorted, c)).toEqual([app, folder]);
    expect(sorted[0]?.[1].map((h) => h.entry)).toEqual([app, other]);
  });
  it('reserves just one top slot per process name and keeps each PID accessible', () => {
    const c = config({});
    const app = { name: 'Command Prompt', target: 'cmd', kind: 'app' as const, detail: '' };
    const proc = { name: 'cmd.exe', target: 'pid1', kind: 'process' as const, detail: 'PID 1' };
    const sorted = groups(
      [
        { entry: app, score: 740 },
        { entry: proc, score: 540 },
        { entry: { ...proc, target: 'pid2', detail: 'PID 2' }, score: 540 },
        { entry: { ...proc, name: 'gitcmd.exe', target: 'pid3', detail: 'PID 3' }, score: 425 },
      ],
      c,
    );
    expect(bestMatches(sorted, c)).toEqual([app, proc]);
    expect(sorted.find(([kind]) => kind === 'process')?.[1]).toHaveLength(3);
  });
  it('keeps external references out of ranking and suppresses restoration in private mode', () => {
    const marks = {
      a: { fav: true, reference: 'a-ref', count: 2, last: 11 },
      b: { hidden: true, reference: 'b-ref' },
    };
    const normal = splitMarks(marks, false);
    expect(JSON.parse(normal.saved)).toEqual([['a', 'a-ref']]);
    expect(normal.ranking.a).toEqual({ fav: true, count: 2, last: 11 });
    const hidden = splitMarks(marks, true);
    expect(hidden.saved).toBe('[]');
    expect(hidden.ranking.a).toEqual({ fav: true, count: 0, last: 0 });
    expect(clean(marks, 0, 12).a).toEqual({ fav: true, reference: 'a-ref', count: 0 });
    expect(clean({ a: { reference: 'ref', last: 11 } }, 0, 12)).toEqual({});
  });
  it('moves a favorite by one position even when the existing ranks are tied', () => {
    const marks = {
      z: { fav: true },
      b: { fav: true },
      c: { fav: true },
      a: { fav: true, hidden: true },
      other: { pin: true },
    };
    const next = reorder(marks, 'z', -1);
    expect(favoritesInOrder(next).map(([key]) => key)).toEqual(['b', 'z', 'c']);
    expect(reorder(next, 'b', -1)).toBe(next);
    expect(favoritesInOrder(reorder(next, 'z', 1)).map(([key]) => key)).toEqual(['b', 'c', 'z']);
    expect(next.a).toEqual(marks.a);
    expect(next.other).toEqual(marks.other);
  });
  it('surfaces frequently used applications and folders only', () => {
    const entries = (['file', 'folder', 'app', 'app'] as const).map((kind, i) => ({
      kind,
      name: kind,
      detail: '',
      target: String(i),
    }));
    const marks = { '0': { count: 9 }, '1': { count: 3 }, '2': { count: 8 }, '3': { count: 2 } };
    expect(frequent(entries, marks).map((e) => e.target)).toEqual(['2', '1']);
  });
  it('expires usage without removing explicit choices', () => {
    expect(
      clean(
        { a: { last: 10, count: 1 }, b: { last: 12, fav: true, count: 5 }, c: { alias: 'wx' } },
        1,
        200000000,
      ),
    ).toEqual({ b: { fav: true, count: 0 }, c: { alias: 'wx', count: 0 } });
  });
  it.each([
    ['128*64', '8192'],
    ['(2+3)^2', '25'],
    ['sqrt(81)+20%', '9.2'],
    ['2^3^2', '512'],
    ['255 hex', 'FF'],
    ['0b101 dec', '5'],
    ['1 GiB to MiB', '1024'],
    ['1 km to m', '1000'],
    ['32 F to C', '0'],
    ['2024-02-28 + 1d', '2024-02-29'],
    ['date 1700000000', '2023-11-14T22:13:20.000Z'],
    ['base64 Hello', 'SGVsbG8='],
    ['unbase64 5Lit5paH', '中文'],
    ['url a b', 'a%20b'],
  ])('calculates %s safely', (expression, result) => expect(calculate(expression)).toBe(result));
  it('rejects code, invalid units, non-finite and deep expressions', () => {
    for (const s of [
      'alert(1)',
      '1/0',
      '1 m to kb',
      '('.repeat(60) + '1' + ')'.repeat(60),
      'sqrt(-1)',
    ])
      expect(calculate(s)).toBeUndefined();
  });

  // --- P2 Batch A: Tiered ranking, same-name disambiguation, alias conflicts, selection lock ---

  it('orders hits strictly by match tier before intra-tier preference boosts', () => {
    const c = config({ priority: ['file', 'app'] });
    const appInitials: Hit = {
      id: 'app:c:\\apps\\wechat.exe',
      entry: { kind: 'app', name: '微信', target: 'C:\\Apps\\WeChat.exe', detail: '' },
      score: 735,
      tier: 3,
      relevance: 735,
      prefBoost: 0,
      reason: 'fullInitials',
      source: 'local',
    };
    const pinnedPathFile: Hit = {
      id: 'file:c:\\wx\\notes.txt',
      entry: { kind: 'file', name: 'notes.txt', target: 'C:\\wx\\notes.txt', detail: '' },
      score: 198,
      tier: 6,
      relevance: 150,
      prefBoost: 48,
      reason: 'pathMatch',
      source: 'local',
    };
    expect(compareHits(appInitials, pinnedPathFile, c)).toBeLessThan(0);
    const grouped = groups([pinnedPathFile, appInitials], c);
    expect(grouped[0]?.[0]).toBe('app');
    expect(grouped[0]?.[1][0]?.reason).toBe('fullInitials');
  });

  it('keeps same-name apps and multi-binding ports distinct while merging file sources safely', () => {
    const c = config({});
    const appV1: Hit = {
      id: 'app:c:\\apps\\v1\\demo.exe',
      entry: { kind: 'app', name: 'Demo', target: 'C:\\Apps\\v1\\Demo.exe', detail: '' },
      score: 840,
      tier: 2,
      relevance: 840,
      reason: 'exactName',
      source: 'local',
    };
    const appV2: Hit = {
      id: 'app:c:\\apps\\v2\\demo.exe',
      entry: { kind: 'app', name: 'Demo', target: 'C:\\Apps\\v2\\Demo.exe', detail: '' },
      score: 840,
      tier: 2,
      relevance: 840,
      reason: 'exactName',
      source: 'local',
    };
    const appGroup = groups([appV2, appV1], c).find(([k]) => k === 'app')?.[1] ?? [];
    expect(appGroup).toHaveLength(2);
    expect(appGroup.map((h) => h.entry.target)).toEqual([
      'C:\\Apps\\v1\\Demo.exe',
      'C:\\Apps\\v2\\Demo.exe',
    ]);

    const portV4: Hit = {
      id: 'port:tcp:127.0.0.1:8080:100:1',
      entry: {
        kind: 'port',
        name: '8080',
        target: '/process?port=8080&protocol=tcp&addr=127.0.0.1&pid=100&ct=1',
        detail: 'TCP 127.0.0.1 · node · PID 100',
      },
      score: 845,
      tier: 2,
      reason: 'exactPort',
      source: 'port',
    };
    const portV6: Hit = {
      id: 'port:tcp:[::1]:8080:100:1',
      entry: {
        kind: 'port',
        name: '8080',
        target: '/process?port=8080&protocol=tcp&addr=%5B%3A%3A1%5D&pid=100&ct=1',
        detail: 'TCP [::1] · node · PID 100',
      },
      score: 845,
      tier: 2,
      reason: 'exactPort',
      source: 'port',
    };
    expect(groups([portV4, portV6], c).find(([k]) => k === 'port')?.[1]).toHaveLength(2);

    const localFile: Hit = {
      id: 'file:c:\\work\\spec.md',
      entry: { kind: 'file', name: 'spec.md', target: 'C:\\Work\\spec.md', detail: '' },
      score: 750,
      tier: 3,
      source: 'local',
    };
    const winFile: Hit = {
      id: 'file:c:\\work\\spec.md',
      entry: {
        kind: 'file',
        name: 'spec.md',
        target: 'c:\\work\\spec.md',
        detail: 'Windows Search',
      },
      score: 750,
      tier: 3,
      source: 'Windows Search',
    };
    const merged = groups([winFile, localFile], c)[0]?.[1][0];
    expect(merged?.entry.detail).toBe('');
    expect(merged?.sources).toEqual(['local', 'Windows Search']);
  });

  it('detects alias conflicts across marks and enabled custom commands', () => {
    const cmd = { ...blank, id: 'c1', name: 'Work Note', target: 'C:\\note.md', alias: 'wn' };
    expect(
      findAliasConflict('WN', 'C:\\other.exe', { 'C:\\a.exe': { alias: 'chat' } }, [cmd]),
    ).toEqual({ owner: 'Work Note', target: 'C:\\note.md' });
    expect(
      findAliasConflict('chat', 'C:\\other.exe', { 'C:\\a.exe': { alias: 'chat' } }, []),
    ).toEqual({ owner: 'a.exe', target: 'C:\\a.exe' });
    expect(
      findAliasConflict('chat', 'C:\\a.exe', { 'C:\\a.exe': { alias: 'chat' } }, []),
    ).toBeUndefined();
    expect(
      findAliasConflict('wn', 'C:\\other.exe', {}, [{ ...cmd, enabled: false }]),
    ).toBeUndefined();
  });

  it('rejects stale batches and keeps the selected result across 100 interleaved updates', () => {
    const c = config({});
    let activeQueryId = 0;
    let committedQueryId = 0;
    let rows: Hit[] = [];
    let misExecutions = 0;
    let staleBackfills = 0;

    for (let step = 0; step < 100; step++) {
      // Start a new query
      activeQueryId++;
      const expectedQueryId = activeQueryId;
      let lockedId = '';

      // Stale batch from previous query arrives late — must be rejected
      const batch = {
        providerId: 'paths',
        queryId: committedQueryId,
        status: 'ok' as const,
        hits: rows,
      };
      if (isCurrentBatch(batch, activeQueryId)) staleBackfills++;
      expect(isCurrentBatch({ ...batch, queryId: activeQueryId }, activeQueryId)).toBe(true);
      expect(
        isCurrentBatch({ ...batch, queryId: activeQueryId, status: 'cancelled' }, activeQueryId),
      ).toBe(false);

      // Pressing Enter before activeQueryId is committed must NOT execute old rows
      const canExecuteBeforeCommit = selectActiveRow(
        rows.map((r) => ({ id: hitId(r) })),
        activeQueryId,
        committedQueryId,
      );
      if (canExecuteBeforeCommit) misExecutions++;

      // Two batches arrive in alternating order for activeQueryId
      const highTier: Hit = {
        id: `app:c:\\apps\\q${expectedQueryId}.exe`,
        entry: {
          kind: 'app',
          name: `App${expectedQueryId}`,
          target: `C:\\Apps\\q${expectedQueryId}.exe`,
          detail: '',
        },
        score: 840,
        tier: 2,
        source: 'local',
      };
      const lowTier: Hit = {
        id: `file:c:\\docs\\q${expectedQueryId}.txt`,
        entry: {
          kind: 'file',
          name: `Doc${expectedQueryId}.txt`,
          target: `C:\\Docs\\q${expectedQueryId}.txt`,
          detail: '',
        },
        score: 425,
        tier: 5,
        source: 'local',
      };

      const firstBatch = step % 2 === 0 ? [lowTier] : [highTier];
      const secondBatch = step % 2 === 0 ? [highTier] : [lowTier];

      // First batch commits
      committedQueryId = expectedQueryId;
      rows = groups(firstBatch, c).flatMap(([, list]) => list);

      // Exercise both arrival orders with and without an explicit selection.
      const shouldLock = step % 3 === 0;
      if (shouldLock && rows[0]) {
        lockedId = hitId(rows[0]);
      }

      // Second batch merges into same query
      rows = groups([...firstBatch, ...secondBatch], c).flatMap(([, list]) => list);
      const display = rows.map((hit) => ({ id: hitId(hit), hit }));
      const selected = selectActiveRow(
        display,
        activeQueryId,
        committedQueryId,
        lockedId || undefined,
      )?.hit;
      expect(selectActiveRow(display, activeQueryId, committedQueryId, 'missing')).toBeUndefined();

      if (shouldLock) {
        if (!selected || hitId(selected) !== lockedId) misExecutions++;
      } else {
        if (!selected || hitId(selected) !== hitId(highTier)) misExecutions++;
      }
    }

    expect(misExecutions).toBe(0);
    expect(staleBackfills).toBe(0);
  });

  // --- P2 Batch B: Quote-aware parser, multi-ext, -in:, depth:1, name:, invalid blocking ---

  it('parses multi-ext, -in:, depth:1, name:, strict size & UTC dates with quote awareness', () => {
    const c = config({});
    const r1 = parse(
      'file:合同 in:"D:\\My Projects" -in:"D:\\My Projects\\Archive" ext:pdf,.docx depth:1',
      c,
      {},
      1,
    );
    expect(r1.issues).toEqual([]);
    expect(r1.q).toMatchObject({
      text: '合同',
      scope: 'file',
      directory: 'd:\\my projects',
      excludeDirs: ['d:\\my projects\\archive'],
      exts: ['.pdf', '.docx'],
      ext: '.pdf',
      shallow: true,
    });

    const r2 = parse('file:name:report ext:pdf size>1MiB size<20MiB', c, {}, 2);
    expect(r2.issues).toEqual([]);
    expect(r2.q).toMatchObject({
      text: 'report',
      nameOnly: true,
      exts: ['.pdf'],
      min: 1048577,
      maxExclusive: 20 * 1048576,
    });

    // Quoted operators are treated as literal text, not filters
    const r3 = parse('file:"in:C:\\Work" "ext:pdf"', c, {}, 3);
    expect(r3.issues).toEqual([]);
    expect(r3.q.directory).toBe('');
    expect(r3.q.exts).toEqual([]);
    expect(r3.q.text).toBe('in:C:\\Work ext:pdf');

    // Non-path scopes never interpret body as file filters
    const r4 = parse('api:登录 in:C:\\Work ext:pdf', c, {}, 4);
    expect(r4.issues).toEqual([]);
    expect(r4.q.directory).toBe('');
    expect(r4.q.text).toBe('登录 in:C:\\Work ext:pdf');

    // Removing in: also drops depth:1 and -in:
    const stripped = changeFileFilter(
      'file:合同 in:D:\\Work -in:D:\\Work\\Archive depth:1 ext:pdf',
      'in:',
    );
    expect(stripped).toBe('file:合同 ext:pdf');
    expect(changeFileFilter('file:name:"a b" ext:ts ext:tsx', 'name:')).toBe(
      'file:"a b" ext:ts ext:tsx',
    );
    expect(changeFileFilter('file:readme ext:ts ext:tsx', 'ext:')).toBe('file:readme');
  });

  it('reports structured issues and blocks execution on invalid or contradictory filters', () => {
    const c = config({});
    expect(parse('file:"unclosed.pdf', c, {}, 1).issues.map((i) => i.code)).toContain(
      'unclosedQuote',
    );
    const multiIn = parse('file: in:C:\\A in:D:\\B', c, {}, 2);
    expect(multiIn.issues[0]?.code).toBe('multipleIn');
    expect(multiIn.issues[0]?.choices).toEqual(['C:\\A', 'D:\\B']);
    expect(resolveMultipleInText('file: in:C:\\A in:D:\\B', 'D:\\B')).toBe('file:in:D:\\B');

    expect(parse('file: -in:D:\\Work\\Sub', c, {}, 3).issues.map((i) => i.code)).toContain(
      'excludeWithoutIn',
    );
    expect(parse('file: in:D:\\Work -in:D:\\Work', c, {}, 4).issues.map((i) => i.code)).toContain(
      'excludeOutOfBounds',
    );
    expect(
      parse('file: in:D:\\Work -in:D:\\Work2\\Sub', c, {}, 5).issues.map((i) => i.code),
    ).toContain('excludeOutOfBounds');
    expect(parse('file: in:D:\\Work depth:2', c, {}, 6).issues.map((i) => i.code)).toContain(
      'invalidDepth',
    );
    expect(parse('file: size>20MiB size<10MiB', c, {}, 7).issues.map((i) => i.code)).toContain(
      'emptySizeRange',
    );
    expect(parse('file: size<0', c, {}, 8).issues.map((i) => i.code)).toContain('emptySizeRange');
    expect(parse('file: after:2026-02-30', c, {}, 9).issues.map((i) => i.code)).toContain(
      'invalidDate',
    );
    expect(
      parse('file: after:2026-03-01 before:2026-03-01', c, {}, 10).issues.map((i) => i.code),
    ).toContain('emptyDateRange');

    for (const token of ['before:1970-01-01', 'after:1969-12-31']) {
      expect(parse('file: ' + token, c, {}, 11).issues.map((i) => i.code)).toContain('invalidDate');
    }
    // Removing a span preserves cursor position cleanly
    const edit = removeSpan('file:report ext:pdf size>1MiB', 12, 19, 6);
    expect(edit).toEqual({ text: 'file:report size>1MiB', cursor: 6 });

    // Invalid query disables all providers
    const invalidCtx = {
      ...parse('file: size>20MiB size<10MiB', c, {}, 11),
      c,
      signal: new AbortController().signal,
    };
    expect(selectProviders(invalidCtx).active).toEqual([]);
  });

  // --- P2 Batch C: Provider lifecycle, capability guards, cancellation & locate confirmation ---

  it('enforces unique provider IDs, instance-scoped unregistration, and in-flight cancellation', async () => {
    let aborted = false;
    const p1: SearchProvider = {
      id: 'test-p2-provider',
      kinds: ['file'],
      supports: () => true,
      run: ({ signal }) =>
        new Promise<Hit[]>((resolve) => {
          signal.addEventListener('abort', () => {
            aborted = true;
            resolve([]);
          });
        }),
    };
    const dispose1 = registerProvider(p1);
    expect(() => registerProvider(p1)).toThrow();

    const c = config({});
    const ctx = { ...parse('file:demo', c, {}, 1), c, signal: new AbortController().signal };
    const pending = runProvider(p1, ctx);
    dispose1();
    const batch = await pending;
    expect(aborted).toBe(true);
    expect(batch.status).toBe('cancelled');

    // Re-registering with the same ID is unaffected by calling the stale disposer again
    const p2: SearchProvider = { ...p1, run: async () => [] };
    const dispose2 = registerProvider(p2);
    dispose1();
    expect(providers().some((p) => p.id === 'test-p2-provider')).toBe(true);
    dispose2();
    expect(providers().some((p) => p.id === 'test-p2-provider')).toBe(false);
  });

  it('maps provider timeout and cancellation statuses without failing local results', async () => {
    const c = config({});
    const controller = new AbortController();
    const ctx = { ...parse('file:demo', c, {}, 2), c, signal: controller.signal };

    const timeoutProvider: SearchProvider = {
      id: 'test-timeout-provider',
      supports: () => true,
      run: async () => {
        throw { code: 'TIMEOUT' };
      },
    };
    const resTimeout = await runProvider(timeoutProvider, ctx);
    expect(resTimeout.status).toBe('timeout');

    controller.abort();
    const resCancelled = await runProvider(timeoutProvider, ctx);
    expect(resCancelled.status).toBe('cancelled');
  });

  it('confirms cross-module locate results and rejects missing, exited, revoked or invalid routes', async () => {
    expect(isAllowedLauncherRoute('/process?pid=123&ct=999')).toBe(true);
    expect(isAllowedLauncherRoute('/api?request=req_1')).toBe(true);
    expect(isAllowedLauncherRoute('/frp?profile=p1&proxy=px1')).toBe(true);
    expect(isAllowedLauncherRoute('/clipboard?section=snippets&item=s1')).toBe(true);
    expect(isAllowedLauncherRoute('/../etc/passwd')).toBe(false);
    expect(isAllowedLauncherRoute('javascript:alert(1)')).toBe(false);

    await expect(dispatchLauncherRoute('https://evil.example', { timeoutMs: 100 })).rejects.toThrow(
      LauncherLocateError,
    );

    const bus = launcherEventTarget();
    const onRouteOk = (event: Event) => {
      const req = (event as CustomEvent<LauncherRouteRequest>).detail;
      emitLauncherRouteAck({ requestId: req.requestId, ok: true });
    };
    bus.addEventListener(LAUNCHER_LOCAL_ROUTE_EVENT, onRouteOk, { once: true });
    await expect(
      dispatchLauncherRoute('/process?pid=1234&ct=999', { kind: 'process', timeoutMs: 500 }),
    ).resolves.toBeUndefined();

    const onRouteExited = (event: Event) => {
      const req = (event as CustomEvent<LauncherRouteRequest>).detail;
      emitLauncherRouteAck({ requestId: req.requestId, ok: false, reason: 'exited' });
    };
    bus.addEventListener(LAUNCHER_LOCAL_ROUTE_EVENT, onRouteExited, { once: true });
    await expect(
      dispatchLauncherRoute('/process?pid=9999&ct=1', { kind: 'process', timeoutMs: 500 }),
    ).rejects.toMatchObject({ reason: 'exited', code: 'NOT_FOUND' });

    const onRouteRevoked = (event: Event) => {
      const req = (event as CustomEvent<LauncherRouteRequest>).detail;
      emitLauncherRouteAck({ requestId: req.requestId, ok: false, reason: 'revoked' });
    };
    bus.addEventListener(LAUNCHER_LOCAL_ROUTE_EVENT, onRouteRevoked, { once: true });
    await expect(
      dispatchLauncherRoute('/clipboard?item=secret', { kind: 'clip', timeoutMs: 500 }),
    ).rejects.toMatchObject({ reason: 'revoked', code: 'PERMISSION_DENIED' });
  });

  // --- P2 Batch D: Privacy-safe diagnostics & latency summaries ---

  it('records privacy-safe numeric diagnostics only when developer mode is enabled', () => {
    clearLauncherTimingSamples();
    const s1 = beginTimingSession(1, 'main', 'file', 12);
    noteTimingBatch(s1, false, true);
    expect(
      commitTimingSession(s1, false, {
        candidateCount: 10,
        zeroResult: false,
        indexCount: 10000,
        status: 'ok',
      }),
    ).toBeNull();
    expect(getLauncherTimingSamples()).toHaveLength(0);

    const s2 = beginTimingSession(2, 'launcher', 'app', 0);
    noteTimingBatch(s2, true, false);
    const saved = commitTimingSession(s2, true, {
      candidateCount: 3,
      zeroResult: false,
      indexCount: 10000,
      status: 'ok',
    });
    expect(saved).not.toBeNull();
    expect(getLauncherTimingSamples()).toHaveLength(1);
    expect(Object.keys(saved!)).not.toContain('text');
    expect(Object.keys(saved!)).not.toContain('path');
    expect(summarizeLatency([10, 20, 30, 40, 100])).toEqual({ count: 5, p50: 30, p95: 100 });
    clearLauncherTimingSamples();
  });
});
