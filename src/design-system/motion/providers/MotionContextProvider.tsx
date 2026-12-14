'use client';

import type { PropsWithChildren, ReactElement } from 'react';
import { MotionContext } from './MotionContext';
import type { MotionRuntimeState } from './motionContract';

export interface MotionContextProviderProps extends PropsWithChildren {
  readonly value: MotionRuntimeState;
}

export function MotionContextProvider({
  value,
  children,
}: MotionContextProviderProps): ReactElement {
  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
}
