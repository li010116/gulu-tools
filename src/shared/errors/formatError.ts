import { AppError } from './appError';
import { getDefaultErrorMessageKey } from './codes';

export type ErrorTranslator = (key: string, options?: Record<string, unknown>) => string;

export interface FormattedAppError {
  readonly code: AppError['code'];
  readonly message: string;
  readonly hint?: string;
  readonly retryable: boolean;
  readonly requestId?: string;
}

export function formatAppError(error: AppError, translate: ErrorTranslator): FormattedAppError {
  const fallbackKey = getDefaultErrorMessageKey(error.code);
  const translated = translate(error.messageKey, {
    ...error.params,
    defaultValue: translate(fallbackKey, error.params),
  });

  const hint = error.isPermissionDenied() ? translate('errors:hints.PERMISSION_DENIED') : undefined;

  return {
    code: error.code,
    message: translated,
    ...(hint !== undefined ? { hint } : {}),
    retryable: Boolean(error.retryable),
    ...(error.requestId !== undefined ? { requestId: error.requestId } : {}),
  };
}
