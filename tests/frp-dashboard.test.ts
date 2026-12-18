import { describe, expect, it } from 'vitest';
import { readFrpModuleSettings } from '@/modules/frp';
import { appendSample, dailyTraffic, type TrafficSample } from '@/modules/frp/utils/dashboard';
import type { FrpsDashboardSnapshotDto } from '@/shared/ipc';

function snapshot(
  fetchedAtMs: number,
  totalTrafficIn: number | null,
  totalTrafficOut: number | null,
): FrpsDashboardSnapshotDto {
  return {
    serverId: 'test',
    fetchedAtMs,
    totalTrafficIn,
    totalTrafficOut,
    proxies: [],
    missingTypes: [],
  };
}

describe('FRPS dashboard', () => {
  it('accepts the dashboard as a startup tab', () => {
    expect(readFrpModuleSettings({ frp: { defaultTab: 'dashboard' } }).defaultTab).toBe(
      'dashboard',
    );
  });
  it('measures bytes per second with actual sample times and distinguishes zero from missing data', () => {
    const first = appendSample([], snapshot(1000, 0, 14));
    expect(first[0]?.inRate).toBeNull();
    const next = appendSample(first, snapshot(3500, 5000, 14));
    expect(next[1]).toMatchObject({ inRate: 2000, outRate: 0 });
    expect(appendSample(next, snapshot(5500, null, 114)).at(-1)).toMatchObject({
      inRate: null,
      outRate: 50,
    });
  });
  it('does not display rates across restarts, clock changes or long gaps', () => {
    const history = appendSample([], snapshot(1000, 1000, 2000));
    for (const sample of [
      snapshot(2000, 0, 2600),
      snapshot(999, 2000, 3000),
      snapshot(120000, 2000, 3000),
    ]) {
      expect(appendSample(history, sample).at(-1)).toMatchObject({ inRate: null, outRate: null });
    }
    expect(appendSample(history, snapshot(1000, 0, 0))).toBe(history);
  });
  it('limits memory and orders traffic by server day, oldest first', () => {
    let history: readonly TrafficSample[] = [];
    for (let k = 0; k < 200; k++) history = appendSample(history, snapshot(k * 5000, k, k));
    expect(history).toHaveLength(120);
    expect(dailyTraffic({ name: 'test', trafficIn: [0, 5], trafficOut: [1, 9] })).toEqual([
      { daysAgo: 1, incoming: 5, outgoing: 9 },
      { daysAgo: 0, incoming: 0, outgoing: 1 },
    ]);
  });
});
