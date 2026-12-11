import { invoke, isTauri } from '@tauri-apps/api/core';
import { DEFAULT_IPC_TIMEOUT_MS } from '@/shared/constants';
import { APP_ERROR_CODES, AppError, normalizeAppError } from '@/shared/errors';
import type { IpcInvokeOptions } from './types';

function resolveTimeoutMs(overrideMs?: number): number {
  if (typeof overrideMs === 'number' && Number.isFinite(overrideMs) && overrideMs > 0) {
    return overrideMs;
  }

  const rawEnv = import.meta.env?.VITE_IPC_TIMEOUT_MS;
  const parsed = rawEnv ? Number.parseInt(rawEnv, 10) : Number.NaN;
  if (Number.isFinite(parsed) && parsed > 0) {
    return parsed;
  }

  return DEFAULT_IPC_TIMEOUT_MS;
}

export function isTauriRuntime(): boolean {
  return isTauri();
}

export async function invokeIpc<TResponse, TArgs extends object | undefined = undefined>(
  command: string,
  args?: TArgs,
  options?: IpcInvokeOptions,
): Promise<TResponse> {
  const requestId = options?.requestId;

  if (options?.signal?.aborted) {
    throw new AppError({
      code: APP_ERROR_CODES.CANCELLED,
      retryable: false,
      requestId,
    });
  }

  if (!isTauriRuntime()) {
    throw new AppError({
      code: APP_ERROR_CODES.NOT_SUPPORTED,
      messageKey: 'errors:ipc.notInTauri',
      retryable: false,
      requestId,
    });
  }

  const timeoutMs = resolveTimeoutMs(options?.timeoutMs);
  let timerId: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;

  const racePromises: Array<Promise<TResponse>> = [
    invoke<TResponse>(command, args as Record<string, unknown> | undefined),
    new Promise<never>((_, reject) => {
      timerId = setTimeout(() => {
        reject(
          new AppError({
            code: APP_ERROR_CODES.TIMEOUT,
            params: { command, timeoutMs },
            retryable: true,
            requestId,
          }),
        );
      }, timeoutMs);
    }),
  ];

  const signal = options?.signal;
  if (signal) {
    racePromises.push(
      new Promise<never>((_, reject) => {
        onAbort = () => {
          reject(
            new AppError({
              code: APP_ERROR_CODES.CANCELLED,
              retryable: false,
              requestId,
            }),
          );
        };
        signal.addEventListener('abort', onAbort, { once: true });
      }),
    );
  }

  try {
    return await Promise.race(racePromises);
  } catch (error) {
    throw normalizeAppError(error, requestId);
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
    if (signal && onAbort) {
      signal.removeEventListener('abort', onAbort);
    }
  }
}
