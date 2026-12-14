'use client';

import type { PropsWithChildren, ReactElement } from 'react';
import { MaterialContext } from './MaterialContext';
import type { MaterialRuntimeState } from './materialContract';

export interface MaterialContextProviderProps extends PropsWithChildren {
  readonly value: MaterialRuntimeState;
}

export function MaterialContextProvider({
  value,
  children,
}: MaterialContextProviderProps): ReactElement {
  return <MaterialContext.Provider value={value}>{children}</MaterialContext.Provider>;
}
