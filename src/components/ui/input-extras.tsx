import { Eye, EyeOff, Search, X } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import type { InputProps } from '@/components/ui/input';
import { useControllableState } from '@/shared/hooks/useControllableState';

type BaseProps = Omit<
  InputProps,
  'value' | 'defaultValue' | 'onChange' | 'onValueChange' | 'type' | 'className'
>;

interface ValueProps {
  readonly className?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
}

function ClearButton({ onClear, label }: { onClear: () => void; label: string }): ReactElement {
  return (
    <Button aria-label={label} size="icon-xs" variant="ghost" onClick={onClear}>
      <X aria-hidden="true" />
    </Button>
  );
}

export interface ClearableInputProps extends BaseProps, ValueProps {
  readonly startIcon?: ReactNode;
  readonly endAddon?: ReactNode;
}

/** Text input with optional leading icon and a clear action (hidden when empty/readonly/disabled). */
export function ClearableInput({
  value,
  defaultValue = '',
  onValueChange,
  startIcon,
  endAddon,
  disabled,
  readOnly,
  className,
  ...props
}: ClearableInputProps): ReactElement {
  const { t } = useTranslation('common');
  const [current, setCurrent] = useControllableState(value, defaultValue, onValueChange);
  const inputRef = useRef<HTMLInputElement>(null);
  const canClear = current.length > 0 && !disabled && !readOnly;

  return (
    <InputGroup className={className}>
      {startIcon ? <InputGroupAddon>{startIcon}</InputGroupAddon> : null}
      <InputGroupInput
        ref={inputRef}
        disabled={disabled}
        readOnly={readOnly}
        value={current}
        onChange={(event: ChangeEvent<HTMLInputElement>) => setCurrent(event.target.value)}
        {...props}
      />
      {canClear ? (
        <InputGroupAddon align="inline-end">
          <ClearButton
            label={t('actions.clear')}
            onClear={() => {
              setCurrent('');
              inputRef.current?.focus();
            }}
          />
        </InputGroupAddon>
      ) : null}
      {endAddon ? <InputGroupAddon align="inline-end">{endAddon}</InputGroupAddon> : null}
    </InputGroup>
  );
}

export interface PasswordInputProps extends BaseProps, ValueProps {}

/** Password input with an accessible visibility toggle. Never logs or stores the value. */
export function PasswordInput({
  value,
  defaultValue = '',
  onValueChange,
  disabled,
  className,
  ...props
}: PasswordInputProps): ReactElement {
  const { t } = useTranslation('common');
  const [current, setCurrent] = useControllableState(value, defaultValue, onValueChange);
  const [visible, setVisible] = useState(false);

  return (
    <InputGroup className={className}>
      <InputGroupInput
        autoComplete="off"
        disabled={disabled}
        type={visible ? 'text' : 'password'}
        value={current}
        onChange={(event: ChangeEvent<HTMLInputElement>) => setCurrent(event.target.value)}
        {...props}
      />
      <InputGroupAddon align="inline-end">
        <Button
          aria-label={visible ? t('input.hidePassword') : t('input.showPassword')}
          aria-pressed={visible}
          disabled={disabled}
          size="icon-xs"
          variant="ghost"
          onClick={() => setVisible((prev) => !prev)}
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </Button>
      </InputGroupAddon>
    </InputGroup>
  );
}

export interface SearchInputProps extends BaseProps, ValueProps {
  /** Fired after the debounce delay or on Enter — never while an IME composition is active. */
  readonly onSearch?: (value: string) => void;
  readonly debounceMs?: number;
}

/**
 * Search field that is safe for CJK input methods: queries are only dispatched once the
 * composition session has ended, debounced, and immediately on Enter. Escape clears.
 */
export function SearchInput({
  value,
  defaultValue = '',
  onValueChange,
  onSearch,
  debounceMs = 250,
  disabled,
  readOnly,
  className,
  placeholder,
  ...props
}: SearchInputProps): ReactElement {
  const { t } = useTranslation('common');
  const [current, setCurrent] = useControllableState(value, defaultValue, onValueChange);
  const composing = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const latestSearch = useRef(onSearch);

  useEffect(() => {
    latestSearch.current = onSearch;
  }, [onSearch]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const schedule = (next: string): void => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => latestSearch.current?.(next), debounceMs);
  };

  const flush = (next: string): void => {
    window.clearTimeout(timer.current);
    latestSearch.current?.(next);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing || composing.current) {
      return;
    }
    if (event.key === 'Enter') {
      flush(current);
    } else if (event.key === 'Escape' && current) {
      event.preventDefault();
      setCurrent('');
      flush('');
    }
  };

  return (
    <InputGroup className={className}>
      <InputGroupAddon>
        <Search aria-hidden="true" />
      </InputGroupAddon>
      <InputGroupInput
        disabled={disabled}
        placeholder={placeholder ?? t('input.searchPlaceholder')}
        readOnly={readOnly}
        type="search"
        value={current}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          const next = event.target.value;
          setCurrent(next);
          if (!composing.current) {
            schedule(next);
          }
        }}
        onCompositionEnd={(event) => {
          composing.current = false;
          const next = (event.target as HTMLInputElement).value;
          setCurrent(next);
          schedule(next);
        }}
        onCompositionStart={() => {
          composing.current = true;
          window.clearTimeout(timer.current);
        }}
        onKeyDown={handleKeyDown}
        {...props}
      />
      {current && !disabled && !readOnly ? (
        <InputGroupAddon align="inline-end">
          <ClearButton
            label={t('actions.clear')}
            onClear={() => {
              setCurrent('');
              flush('');
            }}
          />
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
}
