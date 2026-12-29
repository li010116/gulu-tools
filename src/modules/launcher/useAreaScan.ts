import { useEffect, useState } from 'react';
import { control, operation } from '@/shared/ipc/launcher';
import type { SearchArea } from './providers';

export type AreaScanProgress = {
  directory: string;
  busy: boolean;
  count: number;
  errors: number;
  skipped?: number;
  stopped: boolean;
  completed?: boolean;
  capped: boolean;
  recursive?: boolean;
  excludeDirs?: string[];
};

export function useAreaScan(area?: SearchArea, excludeDirs?: readonly string[]) {
  const [generation, setGeneration] = useState(0);
  const [state, setState] = useState<{
    key: string;
    progress?: AreaScanProgress;
    failed?: boolean;
  }>();

  const areaPath = area?.scan ? area.path : '';
  const areaShallow = area?.shallow ?? false;
  const excludesKey = (excludeDirs ?? area?.excludeDirs ?? [])
    .map((d) => d.toLowerCase())
    .sort()
    .join('|');

  const key = JSON.stringify([areaPath, areaShallow, excludesKey, generation]);
  const progress = state?.key === key ? state.progress : undefined;
  const failed = state?.key === key && !!state.failed;
  useEffect(() => {
    if (!areaPath) return;
    const excludes = excludesKey ? excludesKey.split('|') : [];
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const normalizedDir = areaPath.replaceAll('/', '\\').toLowerCase();
    const poll = async () => {
      const result = await operation<AreaScanProgress>('areaStatus', '');
      if (!live || result.directory !== normalizedDir) return;
      setState({ key, progress: result });
      if (result.busy) timer = setTimeout(() => void poll().catch(onError), 800);
    };
    const onError = () => {
      if (live) setState({ key, failed: true });
    };
    const payload = JSON.stringify({
      path: areaPath,
      recursive: !areaShallow,
      excludeDirs: excludes,
    });
    void operation('scanArea', payload)
      .then(() => (live ? poll() : undefined))
      .catch(onError);
    return () => {
      live = false;
      clearTimeout(timer);
      void control('clearArea').catch(() => {});
    };
  }, [areaPath, areaShallow, excludesKey, key]);

  const reset = () => setGeneration((n) => n + 1);
  const stop = async () => {
    try {
      await control('stopArea');
      const next = await operation<AreaScanProgress>('areaStatus', '');
      setState((prev) => (prev?.key === key ? { key, progress: next } : prev));
    } catch {
      setState((prev) => (prev?.key === key ? { key, failed: true } : prev));
    }
  };

  return { progress, failed, reset, stop };
}
