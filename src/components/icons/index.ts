export {
  JiggiconAdapter,
  type FreeJiggiconName,
  type JiggiconAdapterProps,
} from './adapters/JiggiconAdapter';
export {
  AnimatedIcon,
  type AnimatedIconHandle,
  type AnimatedIconProps,
} from './animated/AnimatedIcon';
export { ANIMATED_ICON_PRESETS, type AnimatedIconPreset } from './animated/presets';
export { BRAND_ICON_NAMES, BRAND_ICON_SPECS, type BrandIconSpec } from './brand/brandData';
export { BrandIcon, type BrandIconProps } from './brand/BrandIcon';
export { GlassIcon, type GlassIconProps } from './glass/GlassIcon';
export {
  DEFAULT_ICON_RUNTIME_CONFIG,
  IconConfigContext,
  shouldPlayIconAnimation,
  shouldRenderGlassLayers,
  useIconConfig,
} from './IconConfigContext';
export { IconConfigProvider, type IconConfigProviderProps } from './IconConfigProvider';
export { Icon, type IconProps } from './static/Icon';
export { ICON_TONE_CLASSES } from './static/tones';
export { ICON_STATUS_LIST, ICON_STATUS_SPECS, type StatusIconSpec } from './status/statusMap';
export { StatusIcon, type StatusIconProps } from './status/StatusIcon';
export {
  DEFAULT_NATIVE_ICON_POLICY,
  resolveSystemFallbackIcon,
  type NativeIconCachePolicy,
} from './system/nativeIconPolicy';
export { SystemFileIcon, type SystemFileIconProps } from './system/NativeIconSlot';
export type {
  AnimatedIconPresetName,
  BrandIconName,
  GlassIconName,
  IconCatalogEntry,
  IconCategory,
  IconRuntimeConfig,
  IconSizeInput,
  IconSourceKind,
  IconStatus,
  IconTone,
  IconTrigger,
  NativeIconDescriptor,
  NativeIconKind,
  StaticIconBaseProps,
} from './types';
