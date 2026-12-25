import type { ApiResponse, ApiTimingPhase } from '@/shared/ipc/apiDebugger';

type PhaseName =
  'setup' | 'dns' | 'tcp' | 'tls' | 'exchange' | 'responseHeaders' | 'downloadTime' | 'total';

export interface TimingRow {
  name: PhaseName;
  phase: ApiTimingPhase | null;
  detail?: boolean;
  skipped?: boolean;
}

export function timingRows(
  info: Pick<ApiResponse, 'connection' | 'headersMs' | 'downloadMs' | 'totalMs' | 'url'>,
) {
  const { connection, headersMs, downloadMs, totalMs } = info;
  const rows: TimingRow[] = [];
  if (connection.kind === 'fresh' || connection.kind === 'proxy') {
    const { setup } = connection;
    rows.push({ name: 'setup', phase: setup });
    if (connection.kind === 'fresh') {
      rows.push(
        {
          name: 'dns',
          phase: connection.dns,
          detail: true,
          skipped:
            !connection.dns && /^https?:\/\/(?:\[|\d+\.\d+\.\d+\.\d+(?:[:/]|$))/.test(info.url),
        },
        { name: 'tcp', phase: connection.tcp, detail: true },
        { name: 'tls', phase: connection.tls, detail: true, skipped: info.url.startsWith('http:') },
      );
    }
    const offsetMs = Math.min(headersMs, setup.offsetMs + setup.durationMs);
    rows.push({ name: 'exchange', phase: { offsetMs, durationMs: headersMs - offsetMs } });
  } else {
    rows.push({ name: 'responseHeaders', phase: { offsetMs: 0, durationMs: headersMs } });
  }
  rows.push(
    { name: 'downloadTime', phase: { offsetMs: headersMs, durationMs: downloadMs } },
    { name: 'total', phase: { offsetMs: 0, durationMs: totalMs } },
  );
  return rows;
}
