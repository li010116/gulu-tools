'use client';

import type { ReactElement } from 'react';
import { Icon } from '../static/Icon';
import type { IconSizeInput, NativeIconDescriptor } from '../types';
import { resolveSystemFallbackIcon } from './nativeIconPolicy';

export interface SystemFileIconProps {
  readonly descriptor: NativeIconDescriptor;
  readonly size?: IconSizeInput;
  /** Optional future extracted native data URI/object URL (when unavailable falls back cleanly). */
  readonly resolvedNativeSrc?: string | null;
  readonly label?: string;
  readonly className?: string;
}

/**
 * Fallback & placeholder renderer for Windows native EXE / File / Folder / Shortcut / System App icons.
 * Real Win32 HICON extraction will be wired asynchronously by future `process` / `launcher` / `clipboard` tasks.
 */
export function SystemFileIcon({
  descriptor,
  size = 'md',
  resolvedNativeSrc,
  label,
  className,
}: SystemFileIconProps): ReactElement {
  if (resolvedNativeSrc) {
    return (
      <img
        alt={label ?? ''}
        aria-hidden={label ? undefined : true}
        className={className}
        data-native-kind={descriptor.kind}
        data-slot="system-file-icon"
        height={typeof size === 'number' ? size : 16}
        src={resolvedNativeSrc}
        width={typeof size === 'number' ? size : 16}
      />
    );
  }

  const FallbackIcon = resolveSystemFallbackIcon(descriptor);
  return (
    <Icon
      className={className}
      data-native-kind={descriptor.kind}
      icon={FallbackIcon}
      label={label}
      size={size}
      tone={descriptor.kind === 'folder' ? 'primary' : 'muted'}
    />
  );
}
