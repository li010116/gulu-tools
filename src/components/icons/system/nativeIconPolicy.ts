import {
  AppWindow,
  Braces,
  CornerUpRight,
  Cpu,
  File,
  FileCode2,
  FileText,
  Folder,
  MonitorCog,
  Package,
  ScrollText,
  type LucideIcon,
} from 'lucide-react';
import type { NativeIconDescriptor, NativeIconKind } from '../types';

export interface NativeIconCachePolicy {
  readonly maxEntries: number;
  readonly evictOnWindowClose: boolean;
  readonly supportedScales: readonly number[];
}

export const DEFAULT_NATIVE_ICON_POLICY: NativeIconCachePolicy = {
  maxEntries: 512,
  evictOnWindowClose: true,
  supportedScales: [1, 1.25, 1.5, 2],
};

const EXTENSION_FALLBACK_MAP: Record<string, LucideIcon> = {
  exe: AppWindow,
  msi: Package,
  lnk: CornerUpRight,
  dll: Cpu,
  json: Braces,
  yaml: FileCode2,
  yml: FileCode2,
  toml: FileCode2,
  xml: FileCode2,
  ts: FileCode2,
  tsx: FileCode2,
  rs: FileCode2,
  py: FileCode2,
  log: ScrollText,
  txt: FileText,
  md: FileText,
};

const KIND_FALLBACK_MAP: Record<NativeIconKind, LucideIcon> = {
  exe: AppWindow,
  file: File,
  folder: Folder,
  shortcut: CornerUpRight,
  'system-app': MonitorCog,
  'installed-app': Package,
};

export function resolveSystemFallbackIcon(descriptor: NativeIconDescriptor): LucideIcon {
  if (descriptor.kind === 'file' && descriptor.extension) {
    const normalizedExt = descriptor.extension.replace(/^\./, '').toLowerCase();
    const matched = EXTENSION_FALLBACK_MAP[normalizedExt];
    if (matched) {
      return matched;
    }
  }
  return KIND_FALLBACK_MAP[descriptor.kind];
}
