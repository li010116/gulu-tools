import type { ApiField } from '@/shared/ipc/apiDebugger';
import { newField, sensitiveKey } from './requestModel';

const protectedRow = (row: ApiField) => row.sensitive || sensitiveKey(row.key);
export function bulkText(rows: ApiField[]) {
  return rows
    .filter((row) => !protectedRow(row))
    .map((row) => (row.enabled ? '' : '# ') + row.key + ': ' + row.value)
    .join('\n');
}

type EditResult = ApiField[] | 'fieldLimit' | 'invalidRows' | 'protectedRows';

function parseLine(line: string) {
  const enabled = !line.startsWith('# ');
  const content = enabled ? line : line.slice(2);
  const index = content.indexOf(':');
  if (index < 0) return;
  return {
    ...newField(content.slice(0, index).trim(), content.slice(index + 1).replace(/^ /, '')),
    enabled,
  };
}

// Never feed credential references into a plain text editor. Preserve duplicate keys by occurrence.
export function applyBulk(rows: ApiField[], text: string): EditResult {
  if (text === bulkText(rows)) return rows;
  const originals = rows.filter((row) => !protectedRow(row));
  const edits: ApiField[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const row = parseLine(line);
    if (!row) return 'invalidRows';
    if (
      rows.some(
        (existing) =>
          protectedRow(existing) && existing.key.toLowerCase() === row.key.toLowerCase(),
      )
    )
      return 'protectedRows';
    const index = originals.findIndex((old) => old.key === row.key);
    if (index !== -1) row.description = originals.splice(index, 1)[0]!.description;
    edits.push(row);
    if (edits.length > 128) return 'fieldLimit';
  }
  rows.forEach((row, index) => {
    if (protectedRow(row)) edits.splice(index, 0, row);
  });
  return edits.length > 128 ? 'fieldLimit' : edits;
}

const columns = ['key', 'value', 'description'] as const;
export function pasteCells(
  rows: ApiField[],
  index: number,
  column: string,
  text: string,
): EditResult {
  const start = columns.findIndex((key) => key === column);
  const lines = text.replace(/\r?\n$/, '').split(/\r?\n/);
  if (start === -1 || index < 0 || index > rows.length) return 'invalidRows';
  if (index + lines.length > 128) return 'fieldLimit';
  const pairs = start === 0 && lines.every((line) => !line.includes('\t') && line.includes(':'));
  const next = [...rows];
  for (const [offset, line] of lines.entries()) {
    const i = index + offset;
    const row = { ...(rows[i] ?? newField()) };
    if (protectedRow(row)) return 'protectedRows';
    if (pairs) {
      const parsed = parseLine(line)!;
      next[i] = { ...parsed, description: row.description };
      continue;
    }
    const cells = line.split('\t');
    if (start + cells.length > columns.length) return 'invalidRows';
    cells.forEach((value, j) => {
      row[columns[start + j]!] = value;
    });
    next[i] = row;
  }
  return next;
}
