import { useTranslation } from 'react-i18next';
import type { ReactElement } from 'react';
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxValue,
} from '@/components/ui/combobox';

export interface MultiSelectOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface MultiSelectProps {
  readonly options: readonly MultiSelectOption[];
  readonly value?: readonly MultiSelectOption[];
  readonly defaultValue?: readonly MultiSelectOption[];
  readonly onValueChange?: (value: MultiSelectOption[]) => void;
  readonly placeholder?: string;
  readonly emptyLabel?: string;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
  readonly 'aria-label'?: string;
  readonly portalContainer?: HTMLElement | null;
}

/** Searchable multi-select built on the official coss ui Combobox (chips + filtering). */
export function MultiSelect({
  options,
  value,
  defaultValue,
  onValueChange,
  placeholder,
  emptyLabel,
  disabled,
  invalid,
  'aria-label': ariaLabel,
  portalContainer,
}: MultiSelectProps): ReactElement {
  const { t } = useTranslation('common');
  const portalProps = portalContainer ? { container: portalContainer } : undefined;

  return (
    <Combobox<MultiSelectOption, true>
      multiple
      defaultValue={defaultValue ? [...defaultValue] : undefined}
      disabled={disabled}
      isItemEqualToValue={(item, selected) => item.value === selected.value}
      items={[...options]}
      itemToStringLabel={(item) => item.label}
      value={value ? [...value] : undefined}
      onValueChange={(next) => onValueChange?.(next)}
    >
      <ComboboxChips>
        <ComboboxValue>
          {(selected: MultiSelectOption[]) => (
            <>
              {selected.map((item) => (
                <ComboboxChip key={item.value} aria-label={item.label}>
                  {item.label}
                </ComboboxChip>
              ))}
              <ComboboxChipsInput
                aria-invalid={invalid || undefined}
                aria-label={ariaLabel}
                placeholder={selected.length === 0 ? placeholder : undefined}
              />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxPopup portalProps={portalProps}>
        <ComboboxEmpty>{emptyLabel ?? t('states.noResults')}</ComboboxEmpty>
        <ComboboxList>
          {(item: MultiSelectOption) => (
            <ComboboxItem key={item.value} disabled={item.disabled} value={item}>
              {item.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  );
}
