import { beforeEach, describe, expect, it } from 'vitest';
import { i18n, translateDynamicKey } from '@/i18n';
import { APP_ERROR_CODES, AppError, formatAppError, normalizeAppError } from '@/shared/errors';
import { invokeIpc } from '@/shared/ipc';
import { useAppBootstrapStore } from '@/stores';

describe('Unified AppError model and formatting', () => {
  it('defines all planned standard error codes', () => {
    const codes = Object.values(APP_ERROR_CODES);
    expect(codes).toEqual(
      expect.arrayContaining([
        'UNKNOWN_ERROR',
        'INVALID_ARGUMENT',
        'PERMISSION_DENIED',
        'NOT_SUPPORTED',
        'NOT_FOUND',
        'TIMEOUT',
        'NETWORK_ERROR',
        'RESOURCE_BUSY',
        'CANCELLED',
        'STORAGE_ERROR',
        'INTERNAL_ERROR',
      ]),
    );
  });

  it('normalizes structured Rust IPC error payloads without leaking internals', () => {
    const normalized = normalizeAppError({
      code: 'INVALID_ARGUMENT',
      messageKey: 'errors:ipc.pingMessageTooLong',
      params: { max: 256 },
      retryable: false,
      requestId: 'req-100',
    });

    expect(normalized).toBeInstanceOf(AppError);
    expect(normalized.code).toBe(APP_ERROR_CODES.INVALID_ARGUMENT);
    expect(normalized.messageKey).toBe('errors:ipc.pingMessageTooLong');
    expect(normalized.params).toEqual({ max: 256 });
    expect(normalized.retryable).toBe(false);
    expect(normalized.requestId).toBe('req-100');
  });

  it('distinguishes user cancellation and includes permission guidance hint', async () => {
    await i18n.changeLanguage('en-US');

    const cancelled = new AppError({ code: APP_ERROR_CODES.CANCELLED });
    expect(cancelled.isUserCancelled()).toBe(true);

    const denied = new AppError({ code: APP_ERROR_CODES.PERMISSION_DENIED });
    const formatted = formatAppError(denied, translateDynamicKey);
    expect(formatted.code).toBe(APP_ERROR_CODES.PERMISSION_DENIED);
    expect(formatted.message).toContain('Permission denied');
    expect(formatted.hint).toBeTruthy();
  });
});

describe('IPC client guards', () => {
  it('rejects with CANCELLED immediately when AbortSignal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      invokeIpc('ping', { message: 'hello' }, { signal: controller.signal }),
    ).rejects.toMatchObject({
      code: APP_ERROR_CODES.CANCELLED,
    });
  });

  it('rejects with NOT_SUPPORTED when invoked outside Tauri runtime', async () => {
    await expect(invokeIpc('ping', { message: 'hello' })).rejects.toMatchObject({
      code: APP_ERROR_CODES.NOT_SUPPORTED,
      messageKey: 'errors:ipc.notInTauri',
    });
  });
});

describe('Global bootstrap Zustand store', () => {
  beforeEach(() => {
    useAppBootstrapStore.getState().resetCounter();
  });

  it('updates and resets counter state', () => {
    const store = useAppBootstrapStore.getState();
    store.increment();
    store.increment();
    expect(useAppBootstrapStore.getState().counter).toBe(2);

    store.decrement();
    expect(useAppBootstrapStore.getState().counter).toBe(1);

    store.resetCounter();
    expect(useAppBootstrapStore.getState().counter).toBe(0);
  });
});
