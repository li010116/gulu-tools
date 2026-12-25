import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input, type InputProps } from '@/components/ui/input';
import { Popover, PopoverPopup } from '@/components/ui/popover';
import { variableCompletion } from './requestVariables';

type Props = Omit<InputProps, 'value' | 'onChange'> & {
  value: string;
  keys?: string[];
  onValue: (text: string) => void;
};

export function VariableInput({ value, keys, onValue, list, ...props }: Props) {
  const { t } = useTranslation('api');
  const ref = useRef<HTMLInputElement>(null);
  const id = useId();
  const [caret, setCaret] = useState<number>();
  const [index, setIndex] = useState(0);
  const match = keys && caret !== undefined ? variableCompletion(value, caret, keys) : undefined;
  const options = match?.options.slice(0, 12) ?? [];
  const selected = index < options.length ? index : 0;
  const close = () => setCaret(undefined);
  function update(input: HTMLInputElement) {
    setIndex(0);
    setCaret(
      input.selectionStart === input.selectionEnd ? (input.selectionStart ?? undefined) : undefined,
    );
  }
  function choose(key: string) {
    if (!match) return;
    const next = match.insert(key);
    close();
    onValue(next.text);
    requestAnimationFrame(() => {
      if (ref.current && document.activeElement === ref.current)
        ref.current.setSelectionRange(next.caret, next.caret);
    });
  }
  return (
    <>
      <Input
        {...props}
        value={value}
        ref={ref}
        list={match ? undefined : list}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={!!match}
        aria-controls={match ? id : undefined}
        aria-activedescendant={match ? id + '-' + selected : undefined}
        onChange={(e) => {
          onValue(e.target.value);
          if ((e.nativeEvent as InputEvent).isComposing) close();
          else update(e.target);
        }}
        onCompositionEnd={(e) => update(e.currentTarget)}
        onBlur={(e) => {
          close();
          props.onBlur?.(e);
        }}
        onClick={(e) => update(e.currentTarget)}
        onKeyUp={(e) => {
          if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) update(e.currentTarget);
        }}
        onKeyDown={(e) => {
          if (
            !match ||
            e.nativeEvent.isComposing ||
            e.ctrlKey ||
            e.altKey ||
            e.metaKey ||
            e.shiftKey
          )
            return;
          if (!['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) return;
          e.preventDefault();
          e.stopPropagation();
          if (e.key === 'Escape') return close();
          if (e.key === 'Enter' || e.key === 'Tab') return choose(options[selected]!);
          const next =
            (selected + (e.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length;
          setIndex(next);
          document.getElementById(id + '-' + next)?.scrollIntoView({ block: 'nearest' });
        }}
      />
      {match && (
        <Popover
          open
          onOpenChange={(open) => {
            if (!open) close();
          }}
        >
          <PopoverPopup
            anchor={ref}
            align="start"
            initialFocus={false}
            finalFocus={false}
            className="w-72"
          >
            <div
              id={id}
              role="listbox"
              aria-label={t('variables')}
              className="max-h-56 overflow-auto"
            >
              {options.map((key, i) => (
                <div
                  id={id + '-' + i}
                  key={key}
                  role="option"
                  aria-selected={i === selected}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(key)}
                  className="flex min-h-(--dt-control-h-sm) cursor-pointer items-center rounded-sm px-2 font-mono hover:bg-accent aria-selected:bg-accent aria-selected:text-primary"
                >
                  <span className="truncate">{'{{' + key + '}}'}</span>
                </div>
              ))}
            </div>
          </PopoverPopup>
        </Popover>
      )}
    </>
  );
}
