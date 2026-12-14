import { useCallback, useState } from 'react';

/**
 * Minimal controlled/uncontrolled state helper.
 * When `value` is provided the component is controlled; otherwise it owns its state.
 */
export function useControllableState<T>(
  value: T | undefined,
  defaultValue: T,
  onChange?: (next: T) => void,
): readonly [T, (next: T) => void] {
  const [inner, setInner] = useState<T>(defaultValue);
  const controlled = value !== undefined;
  const current = controlled ? value : inner;

  const set = useCallback(
    (next: T) => {
      if (!controlled) {
        setInner(next);
      }
      onChange?.(next);
    },
    [controlled, onChange],
  );

  return [current, set] as const;
}
