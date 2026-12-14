import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseCopyToClipboardResult {
  readonly copied: boolean;
  readonly failed: boolean;
  readonly copy: (text: string) => Promise<boolean>;
}

/**
 * Copies plain text with the standard async Clipboard API (user-initiated gestures only).
 * Feedback state auto-resets and the timer is always cleaned up on unmount.
 */
export function useCopyToClipboard(resetMs = 1600): UseCopyToClipboardResult {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = useCallback(
    async (text: string): Promise<boolean> => {
      window.clearTimeout(timer.current);
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setFailed(false);
        timer.current = window.setTimeout(() => setCopied(false), resetMs);
        return true;
      } catch {
        setCopied(false);
        setFailed(true);
        timer.current = window.setTimeout(() => setFailed(false), resetMs);
        return false;
      }
    },
    [resetMs],
  );

  return { copied, failed, copy };
}
