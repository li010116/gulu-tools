// A bounded grammar: operators, numeric literals and two unary functions only.
function arithmetic(raw: string) {
  const src = raw.replace(/\s+/g, '').replaceAll('²', '^2').replaceAll('√', 'sqrt');
  let i = 0;
  function expr(priority = 0, depth = 0): number {
    if (depth > 40) throw Error();
    const ch = src[i];
    let value: number;
    if (ch === '(') {
      i++;
      value = expr(0, depth + 1);
      if (src[i++] !== ')') throw Error();
    } else if (ch === '-' || ch === '+') {
      i++;
      value = (ch === '-' ? -1 : 1) * expr(3, depth + 1);
    } else if (src.startsWith('sqrt', i)) {
      i += 4;
      value = Math.sqrt(expr(4, depth + 1));
    } else {
      const literal =
        /^(?:0[xX][\da-fA-F]+|0[bB][01]+|0[oO][0-7]+|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/.exec(
          src.slice(i),
        );
      if (!literal) throw Error();
      value = Number(literal[0]);
      i += literal[0].length;
    }
    while (i < src.length) {
      const op = src[i];
      if (op === '%') {
        value /= 100;
        i++;
        continue;
      }
      const p = op === '^' ? 3 : op === '*' || op === '/' ? 2 : op === '+' || op === '-' ? 1 : 0;
      if (!p || p < priority) break;
      i++;
      const rhs = expr(op === '^' ? p : p + 1, depth + 1);
      value =
        op === '^'
          ? value ** rhs
          : op === '*'
            ? value * rhs
            : op === '/'
              ? value / rhs
              : op === '+'
                ? value + rhs
                : value - rhs;
    }
    return value;
  }
  const res = expr();
  if (i !== src.length || !Number.isFinite(res)) throw Error();
  return Number(res.toPrecision(15));
}
const units: Record<string, number> = {
  b: 1,
  kb: 1e3,
  mb: 1e6,
  gb: 1e9,
  tb: 1e12,
  kib: 1024,
  mib: 1024 ** 2,
  gib: 1024 ** 3,
  tib: 1024 ** 4,
  m: 1,
  mm: 0.001,
  cm: 0.01,
  km: 1000,
  mi: 1609.344,
  in: 0.0254,
  ft: 0.3048,
  yd: 0.9144,
};
export function calculate(raw: string) {
  const s = raw.trim();
  if (!s || s.length > 512) return;
  try {
    if (s === 'uuid') return crypto.randomUUID();
    if (s === 'now') return String(Date.now());
    const conv = /^(base64|unbase64|url|unurl|timestamp|date)\s+(.+)$/.exec(s);
    if (conv) {
      const [, op, x = ''] = conv;
      switch (op) {
        case 'base64':
          return btoa(String.fromCharCode(...new TextEncoder().encode(x)));
        case 'unbase64':
          return new TextDecoder('utf8', { fatal: true }).decode(
            Uint8Array.from(atob(x), (c) => c.charCodeAt(0)),
          );
        case 'url':
          return encodeURIComponent(x);
        case 'unurl':
          return decodeURIComponent(x);
        case 'date':
          return new Date(Number(x) * (x.length <= 10 ? 1000 : 1)).toISOString();
        case 'timestamp':
          return Number.isFinite(Date.parse(x)) ? String(Date.parse(x)) : undefined;
      }
    }
    const days = /^(\d{4}-\d\d-\d\d)\s*([+-])\s*(\d+)\s*d?$/.exec(s);
    if (days)
      return new Date(Date.parse(days[1]!) + Number(days[2]! + days[3]!) * 86400000)
        .toISOString()
        .slice(0, 10);
    const base = /^(.+?)\s+(?:to\s+)?(hex|dec|bin|oct)$/i.exec(s);
    if (base) {
      const x = arithmetic(base[1]!);
      if (Number.isSafeInteger(x))
        return x
          .toString(
            ({ hex: 16, dec: 10, bin: 2, oct: 8 } as Record<string, number>)[
              base[2]!.toLowerCase()
            ],
          )
          .toUpperCase();
      return;
    }
    const m = /^([-+]?\d+\.?\d*)\s*°?([a-z]+)\s+(?:to\s+)?°?([a-z]+)$/i.exec(s);
    if (m) {
      const [, num, a = '', b = ''] = m.map((x) => x.toLowerCase());
      const x = Number(num);
      if (/^[cfk]$/.test(a) && /^[cfk]$/.test(b)) {
        const c = a === 'k' ? x - 273.15 : a === 'f' ? ((x - 32) * 5) / 9 : x;
        return String(+(b === 'k' ? c + 273.15 : b === 'f' ? (c * 9) / 5 + 32 : c).toPrecision(12));
      }
      if (Object.hasOwn(units, a) && Object.hasOwn(units, b) && a.endsWith('b') === b.endsWith('b'))
        return String(+((x * units[a]!) / units[b]!).toPrecision(13));
      return;
    }
    return String(arithmetic(s));
  } catch {
    return;
  }
}
