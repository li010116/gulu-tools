import type { LucideIcon } from 'lucide-react';

export type SettingsCategoryId =
  | 'general'
  | 'appearance'
  | 'locale'
  | 'effects'
  | 'window'
  | 'shortcuts'
  | 'notifications'
  | 'performance'
  | 'privacy'
  | 'storage'
  | 'launcher'
  | 'modules'
  | 'accessibility'
  | 'advanced'
  | 'developer'
  | 'about';

export type SettingValueType = 'boolean' | 'string' | 'number' | 'enum' | 'color' | 'action';

export type SettingApplyMode = 'instant' | 'confirm' | 'restart';

export type SettingAvailability =
  'available' | 'disabled-dependency' | 'reserved-future' | 'unsupported-os';

export interface SettingCategoryMeta {
  readonly id: SettingsCategoryId;
  readonly group: 'core' | 'experience' | 'system' | 'extensibility';
  readonly icon: LucideIcon;
  readonly labelKey: string;
  readonly descriptionKey: string;
}

export interface SettingDescriptor {
  readonly key: string;
  readonly category: SettingsCategoryId;
  readonly moduleId: string;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly valueType: SettingValueType;
  readonly defaultValue: unknown;
  readonly options?: readonly { readonly value: string | number; readonly labelKey: string }[];
  readonly applyMode: SettingApplyMode;
  readonly requiresPermission?: boolean;
  readonly sensitive?: boolean;
  readonly exportable: boolean;
  readonly resettable: boolean;
  readonly reservedForTask?: string;
  readonly keywords: readonly string[];
  readonly domTargetId?: string;
}

export interface ModuleSettingsContribution {
  readonly moduleId: string;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly targetTask: string;
  readonly implemented: boolean;
  readonly settings: readonly SettingDescriptor[];
}

export interface SettingSearchMatch {
  readonly item: SettingDescriptor;
  readonly categoryLabel: string;
  readonly title: string;
  readonly description: string;
  readonly score: number;
}
