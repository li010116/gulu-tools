import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { findModuleByPath } from '@/app/navigation';
import { UtilityWindowLayout } from '@/layouts/utility-window/UtilityWindowLayout';
import { AboutPage } from './AboutPage';
import { DevToolsHubPage } from './DevToolsHubPage';
import { ModulePlaceholderPage } from './ModulePlaceholderPage';
import { OverviewPage } from './OverviewPage';
import { SettingsOverviewPage } from './SettingsOverviewPage';

/**
 * Unified entry view (`/utility-window`) rendered inside newly opened independent utility windows.
 * Resolves only whitelisted local application routes cleanly inside `UtilityWindowLayout`.
 */
export function UtilityWindowPage(): ReactElement {
  const { t } = useTranslation(['navigation', 'common']);
  const [searchParams] = useSearchParams();
  const rawTarget = searchParams.get('target') ?? '/overview';
  const targetPath = rawTarget.split('?')[0] ?? '/overview';
  const matchedModule = findModuleByPath(targetPath);
  const resolvedTitle =
    searchParams.get('title') ?? (matchedModule ? t(matchedModule.labelKey) : t('common:app.name'));

  let content: ReactElement;
  if (matchedModule?.isBusinessModule) {
    content = <ModulePlaceholderPage moduleId={matchedModule.id} />;
  } else if (targetPath === '/settings') {
    content = <SettingsOverviewPage />;
  } else if (targetPath === '/about') {
    content = <AboutPage />;
  } else if (targetPath === '/devtools') {
    content = <DevToolsHubPage />;
  } else {
    content = <OverviewPage />;
  }

  return <UtilityWindowLayout title={resolvedTitle}>{content}</UtilityWindowLayout>;
}
