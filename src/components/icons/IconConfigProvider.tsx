'use client';

import type { PropsWithChildren, ReactElement } from 'react';
import { IconConfigContext } from './IconConfigContext';
import type { IconRuntimeConfig } from './types';

export interface IconConfigProviderProps extends PropsWithChildren {
  readonly value: IconRuntimeConfig;
}

/**
 * Provides unified global theme, density, accessibility, visibility,
 * and icon effect settings down to all icon primitives without coupling `components/icons` to stores.
 */
export function IconConfigProvider({ value, children }: IconConfigProviderProps): ReactElement {
  return <IconConfigContext.Provider value={value}>{children}</IconConfigContext.Provider>;
}
