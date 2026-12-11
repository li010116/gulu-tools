import { DEFAULT_APP_NAME, DEFAULT_IPC_TIMEOUT_MS } from '@/shared/constants';

export interface AppRuntimeConfig {
  readonly appName: string;
  readonly ipcTimeoutMs: number;
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const APP_CONFIG: AppRuntimeConfig = {
  appName: import.meta.env?.VITE_APP_NAME?.trim() || DEFAULT_APP_NAME,
  ipcTimeoutMs: parsePositiveInt(import.meta.env?.VITE_IPC_TIMEOUT_MS, DEFAULT_IPC_TIMEOUT_MS),
};
