const PSEUDO_CHAR_MAP: Record<string, string> = {
  a: 'à',
  e: 'ë',
  i: 'ï',
  o: 'ô',
  u: 'ü',
  A: 'À',
  E: 'Ë',
  I: 'Ï',
  O: 'Ô',
  U: 'Ü',
  c: 'ç',
  n: 'ñ',
  s: 'ŝ',
  t: 'ţ',
};

export function toPseudoLocalizedText(input: string): string {
  if (!input || (input.startsWith('[!') && input.endsWith('!]'))) {
    return input;
  }
  const transformed = input
    .split(/(\{\{[^}]+\}\})/)
    .map((segment) => {
      if (segment.startsWith('{{') && segment.endsWith('}}')) {
        return segment;
      }
      return segment
        .split('')
        .map((ch) => PSEUDO_CHAR_MAP[ch] ?? ch)
        .join('');
    })
    .join('');
  return `[! ${transformed} ~~ !]`;
}
