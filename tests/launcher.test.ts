import { describe, expect, it } from 'vitest';
import { calculate } from '@/modules/launcher/calculate';
import { clean, splitMarks, frequent, reorder, favoritesInOrder } from '@/modules/launcher/history';
import {
  bestMatches,
  localFolder,
  changeFileFilter,
  changeScope,
  parse,
  config,
  groups,
  providers,
  validUrl,
} from '@/modules/launcher/providers';
import {
  blank,
  prepareImport,
  checkShortcut,
  storedCommands,
  cleanCommand,
} from '@/modules/launcher/custom';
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
});
