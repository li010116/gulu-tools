import { type ReactElement, useCallback, useEffect, useRef, useState } from 'react';
import { Input, type InputProps } from '@/components/ui/input';

export interface CommittedInputProps extends Omit<
  InputProps,
  'value' | 'defaultValue' | 'onChange'
> {
  /** Authoritative persisted value from store/settings. */
  value: string;
  /** Optional identity key (e.g. selected record ID) to reset draft on entity switch. */
  entityKey?: string;
  /** Called once typing stabilizes (after debounce), on Enter, or on blur. */
  onCommit: (nextValue: string) => void | Promise<unknown>;
  /** Debounce delay in ms after non-composing edits (default: 400). */
  debounceMs?: number;
  /** Whether an empty/whitespace-only string may be committed (default: true). */
  allowEmpty?: boolean;
}

/**
 * Controlled input wrapper that keeps local draft state during active editing
 * and CJK IME composition, preventing async IPC/store roundtrips from
 * interrupting composition or dropping characters.
 */
export function CommittedInput({
  value,
  entityKey,
  onCommit,
  debounceMs = 400,
  allowEmpty = true,
  onFocus,
  onBlur,
  onKeyDown,
  onCompositionStart,
  onCompositionEnd,
  ...rest
}: CommittedInputProps): ReactElement {
  const [draft, setDraft] = useState(value);
  const draftRef = useRef(value);
  const lastCommittedRef = useRef(value);
  const isFocusedRef = useRef(false);
  const isComposingRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const onCommitRef = useRef(onCommit);
  const prevEntityKeyRef = useRef(entityKey);

  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  const clearPendingTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const canCommitValue = useCallback(
    (candidate: string) => allowEmpty || candidate.trim().length > 0,
    [allowEmpty],
  );

  const flushCommit = useCallback(
    (nextValue: string) => {
      clearPendingTimer();
      if (nextValue === lastCommittedRef.current) return;
      if (!canCommitValue(nextValue)) return;
      lastCommittedRef.current = nextValue;
      void onCommitRef.current(nextValue);
    },
    [canCommitValue, clearPendingTimer],
  );

  const scheduleCommit = useCallback(
    (nextValue: string) => {
      clearPendingTimer();
      if (nextValue === lastCommittedRef.current) return;
      if (!canCommitValue(nextValue)) return;
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (!isComposingRef.current) {
          flushCommit(draftRef.current);
        }
      }, debounceMs);
    },
    [canCommitValue, clearPendingTimer, debounceMs, flushCommit],
  );

  // Sync from external store value when switching entities or when idle.
  useEffect(() => {
    const entityChanged = entityKey !== prevEntityKeyRef.current;
    if (entityChanged) {
      prevEntityKeyRef.current = entityKey;
      clearPendingTimer();
      isComposingRef.current = false;
      draftRef.current = value;
      lastCommittedRef.current = value;
      setDraft(value);
      return;
    }

    if (!isFocusedRef.current && !isComposingRef.current && timerRef.current === null) {
      draftRef.current = value;
      lastCommittedRef.current = value;
      setDraft(value);
    } else if (value === draftRef.current) {
      lastCommittedRef.current = value;
    }
  }, [clearPendingTimer, entityKey, value]);

  // Flush any pending debounced edit if unmounted (e.g. tab switch before blur).
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
        const pending = draftRef.current;
        if (pending !== lastCommittedRef.current && (allowEmpty || pending.trim().length > 0)) {
          lastCommittedRef.current = pending;
          void onCommitRef.current(pending);
        }
      }
    };
  }, [allowEmpty]);

  return (
    <Input
      {...rest}
      value={draft}
      onFocus={(event) => {
        isFocusedRef.current = true;
        onFocus?.(event);
      }}
      onCompositionStart={(event) => {
        isComposingRef.current = true;
        clearPendingTimer();
        onCompositionStart?.(event);
      }}
      onChange={(event) => {
        const next = event.target.value;
        draftRef.current = next;
        setDraft(next);
        if (!isComposingRef.current && !event.nativeEvent) {
          scheduleCommit(next);
          return;
        }
        const nativeComposing =
          'isComposing' in event.nativeEvent && Boolean(event.nativeEvent.isComposing);
        if (!isComposingRef.current && !nativeComposing) {
          scheduleCommit(next);
        }
      }}
      onCompositionEnd={(event) => {
        isComposingRef.current = false;
        const next = (event.target as HTMLInputElement).value;
        draftRef.current = next;
        setDraft(next);
        scheduleCommit(next);
        onCompositionEnd?.(event);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !isComposingRef.current && !event.nativeEvent.isComposing) {
          flushCommit(draftRef.current);
        }
        onKeyDown?.(event);
      }}
      onBlur={(event) => {
        isFocusedRef.current = false;
        isComposingRef.current = false;
        if (!canCommitValue(draftRef.current)) {
          clearPendingTimer();
          draftRef.current = value;
          lastCommittedRef.current = value;
          setDraft(value);
        } else {
          flushCommit(draftRef.current);
        }
        onBlur?.(event);
      }}
    />
  );
}
