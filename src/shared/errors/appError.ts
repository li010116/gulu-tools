import {
  APP_ERROR_CODES,
  getDefaultErrorMessageKey,
  isAppErrorCode,
  type AppErrorCode,
} from './codes';

export interface AppErrorShape {
  code: AppErrorCode;
  messageKey: string;
  params?: Record<string, unknown>;
  retryable?: boolean;
  requestId?: string;
}

export interface AppErrorOptions {
  code: AppErrorCode;
  messageKey?: string;
  params?: Record<string, unknown>;
  retryable?: boolean;
  requestId?: string;
  cause?: unknown;
}

export class AppError extends Error implements AppErrorShape {
  public readonly code: AppErrorCode;
  public readonly messageKey: string;
  public readonly params?: Record<string, unknown>;
  public readonly retryable?: boolean;
  public readonly requestId?: string;

  public constructor(options: AppErrorOptions) {
    const messageKey = options.messageKey ?? getDefaultErrorMessageKey(options.code);
    super(messageKey, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'AppError';
    this.code = options.code;
    this.messageKey = messageKey;
    this.params = options.params;
    this.retryable = options.retryable;
    this.requestId = options.requestId;
  }

  public isUserCancelled(): boolean {
    return this.code === APP_ERROR_CODES.CANCELLED;
  }

  public isPermissionDenied(): boolean {
    return this.code === APP_ERROR_CODES.PERMISSION_DENIED;
  }

  public toPayload(): AppErrorShape {
    return {
      code: this.code,
      messageKey: this.messageKey,
      ...(this.params !== undefined ? { params: this.params } : {}),
      ...(this.retryable !== undefined ? { retryable: this.retryable } : {}),
      ...(this.requestId !== undefined ? { requestId: this.requestId } : {}),
    };
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isAppErrorPayload(value: unknown): value is AppErrorShape {
  if (!isPlainRecord(value)) {
    return false;
  }
  return (
    typeof value.code === 'string' &&
    isAppErrorCode(value.code) &&
    typeof value.messageKey === 'string' &&
    value.messageKey.length > 0
  );
}

export function normalizeAppError(error: unknown, fallbackRequestId?: string): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (isAppErrorPayload(error)) {
    return new AppError({
      code: error.code,
      messageKey: error.messageKey,
      params: isPlainRecord(error.params) ? error.params : undefined,
      retryable: typeof error.retryable === 'boolean' ? error.retryable : undefined,
      requestId: typeof error.requestId === 'string' ? error.requestId : fallbackRequestId,
    });
  }

  if (error instanceof DOMException && error.name === 'AbortError') {
    return new AppError({
      code: APP_ERROR_CODES.CANCELLED,
      retryable: false,
      requestId: fallbackRequestId,
      cause: error,
    });
  }

  if (error instanceof Error) {
    return new AppError({
      code: APP_ERROR_CODES.UNKNOWN_ERROR,
      retryable: false,
      requestId: fallbackRequestId,
      cause: error,
    });
  }

  return new AppError({
    code: APP_ERROR_CODES.UNKNOWN_ERROR,
    retryable: false,
    requestId: fallbackRequestId,
    cause: error,
  });
}
