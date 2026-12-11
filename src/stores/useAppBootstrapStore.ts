import { create } from 'zustand';

/**
 * Minimal bootstrap counter store kept strictly for TASK-001 Zustand reactivity verification.
 * Theme and language state now live in dedicated `useThemeStore` and `useLocaleStore`.
 */
interface AppBootstrapState {
  readonly counter: number;
  increment: () => void;
  decrement: () => void;
  resetCounter: () => void;
}

export const useAppBootstrapStore = create<AppBootstrapState>((set) => ({
  counter: 0,
  increment: () => set((state) => ({ counter: state.counter + 1 })),
  decrement: () => set((state) => ({ counter: state.counter - 1 })),
  resetCounter: () => set({ counter: 0 }),
}));
