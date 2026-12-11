export const APP_ERROR_CODES = {
  UNKNOWN_ERROR: 'UNKNOWN_ERROR',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  NOT_SUPPORTED: 'NOT_SUPPORTED',
  NOT_FOUND: 'NOT_FOUND',
  TIMEOUT: 'TIMEOUT',
  NETWORK_ERROR: 'NETWORK_ERROR',
  RESOURCE_BUSY: 'RESOURCE_BUSY',
  CANCELLED: 'CANCELLED',
  STORAGE_ERROR: 'STORAGE_ERROR',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type AppErrorCode = (typeof APP_ERROR_CODES)[keyof typeof APP_ERROR_CODES];

const APP_ERROR_CODE_SET = new Set<string>(Object.values(APP_ERROR_CODES));

export function isAppErrorCode(value: string): value is AppErrorCode {
  return APP_ERROR_CODE_SET.has(value);
}

export function getDefaultErrorMessageKey(code: AppErrorCode): string {
  return `errors:codes.${code}`;
}
