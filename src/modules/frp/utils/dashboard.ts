import type { FrpsDashboardSnapshotDto, FrpsProxyDto, FrpsTrafficDto } from '@/shared/ipc';

export interface TrafficSample {
  readonly time: number;
  readonly incoming: number | null;
  readonly outgoing: number | null;
  readonly inRate: number | null;
  readonly outRate: number | null;
}

export function appendSample(
  history: readonly TrafficSample[],
  snapshot: FrpsDashboardSnapshotDto,
): readonly TrafficSample[] {
  const time = snapshot.fetchedAtMs;
  const previous = history.at(-1);
  const incoming = snapshot.totalTrafficIn ?? null;
  const outgoing = snapshot.totalTrafficOut ?? null;
  const elapsed = previous ? time - previous.time : 0;
  if (previous && elapsed === 0) return history;
  // A reset, clock change or long pause cannot produce a reliable live rate.
  const continuous =
    elapsed > 0 &&
    elapsed <= 90_000 &&
    !(previous?.incoming != null && incoming != null && incoming < previous.incoming) &&
    !(previous?.outgoing != null && outgoing != null && outgoing < previous.outgoing);
  const rate = (value: number | null, last?: number | null) =>
    continuous && value != null && last != null ? ((value - last) * 1000) / elapsed : null;
  return [
    ...(elapsed < 0 ? [] : history.slice(-119)),
    {
      time,
      incoming,
      outgoing,
      inRate: rate(incoming, previous?.incoming),
      outRate: rate(outgoing, previous?.outgoing),
    },
  ];
}

export function proxyKey(proxy: FrpsProxyDto): string {
  return `${proxy.proxyType}:${proxy.name}`;
}

export function dailyTraffic(data: FrpsTrafficDto) {
  // FRPS returns today first. Keep relative day labels independent of the client's time zone.
  return data.trafficIn
    .map((incoming, daysAgo) => ({ daysAgo, incoming, outgoing: data.trafficOut[daysAgo] ?? null }))
    .reverse();
}
