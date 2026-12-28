import { useEffect, useState } from 'react';
import { control, operation } from '@/shared/ipc/launcher';
import type { SearchArea } from './providers';
type Progress = {
  directory: string;
  busy: boolean;
  count: number;
  errors: number;
  stopped: boolean;
  capped: boolean;
};

export function useAreaScan(area?: SearchArea) {
  const [progress, setProgress] = useState<Progress>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!area?.scan) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const result = await operation<Progress>('areaStatus', '');
      if (!live || result.directory !== area.path.toLowerCase()) return;
      setProgress(result);
      if (result.busy) timer = setTimeout(() => void poll().catch(onError), 800);
    };
    const onError = () => {
      if (live) setFailed(true);
    };
    void operation(area.shallow ? 'scanFolder' : 'scanTree', area.path)
      .then(() => (live ? poll() : undefined))
      .catch(onError);
    return () => {
      live = false;
      clearTimeout(timer);
      void control('clearArea').catch(() => {});
    };
  }, [area]);
  const reset = () => {
    setProgress(undefined);
    setFailed(false);
  };
  const stop = async () => {
    try {
      await control('stopArea');
      setProgress(await operation<Progress>('areaStatus', ''));
    } catch {
      setFailed(true);
    }
  };
  return { progress, failed, reset, stop };
}
