'use client';

import { X } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input-extras';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/shared/utils/cn';

export interface FilterChipOption {
  readonly id: string;
  readonly label: string;
  readonly active: boolean;
  readonly onToggle: () => void;
}

export interface FilterSelectField {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly onChange: (value: string) => void;
}

export interface FilterBarProps {
  readonly searchValue: string;
  readonly onSearchChange: (value: string) => void;
  readonly searchPlaceholder?: string;
  readonly selectFields?: readonly FilterSelectField[];
  readonly quickChips?: readonly FilterChipOption[];
  readonly extraSlot?: ReactNode;
  readonly onClearAll?: () => void;
  readonly clearLabel?: string;
  readonly hasActiveFilters?: boolean;
  readonly className?: string;
}

export function FilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search...',
  selectFields = [],
  quickChips = [],
  extraSlot,
  onClearAll,
  clearLabel = 'Clear',
  hasActiveFilters = false,
  className,
}: FilterBarProps): ReactElement {
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <div className="w-64 min-w-44">
        <SearchInput
          size="sm"
          value={searchValue}
          onValueChange={onSearchChange}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
        />
      </div>

      {selectFields.map((field) => {
        const currentLabel =
          field.options.find((o) => o.value === field.value)?.label ?? field.value;
        return (
          <Select
            key={field.id}
            value={field.value}
            onValueChange={(next) => {
              if (next !== null) field.onChange(next);
            }}
          >
            <SelectTrigger size="sm" className="w-36" aria-label={field.label}>
              <SelectValue>{currentLabel}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {field.options.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        );
      })}

      {quickChips.map((chip) => (
        <Button
          key={chip.id}
          size="xs"
          variant={chip.active ? 'default' : 'outline'}
          onClick={chip.onToggle}
        >
          {chip.label}
        </Button>
      ))}

      {extraSlot}

      {hasActiveFilters && onClearAll ? (
        <Button size="xs" variant="ghost" onClick={onClearAll}>
          <X className="size-3.5" aria-hidden="true" />
          {clearLabel}
        </Button>
      ) : null}
    </div>
  );
}
