import { useCallback, useState } from 'react';
import { apiDebugger } from '@/shared/ipc/apiDebugger';

export function useApiCopy() {
  const [error, setError] = useState<unknown>();
  const [copied, setCopied] = useState(false);
  const copy = useCallback((text: string) => {
    setError(undefined);
    setCopied(false);
    void apiDebugger.clipboard(text).then(() => setCopied(true), setError);
  }, []);
  return { error, copied, copy };
}
