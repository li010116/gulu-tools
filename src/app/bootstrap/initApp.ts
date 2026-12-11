import { APP_CONFIG } from '@/app/config/env';
import { initI18n } from '@/i18n';

export function bootstrapApp(): void {
  initI18n();
  if (typeof document !== 'undefined' && APP_CONFIG.appName) {
    document.title = APP_CONFIG.appName;
  }
}
