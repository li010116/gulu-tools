import { describe, expect, it } from 'vitest';
import { calculate } from '@/modules/launcher/calculate';
import { clean } from '@/modules/launcher/history';
import { parse, config, groups, providers, validUrl } from '@/modules/launcher/providers';
import { DEFAULT_SHORTCUT_CATALOG } from '@/shared/shortcuts';
describe('launcher', () => {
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
