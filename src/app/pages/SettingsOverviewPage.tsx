import { lazy, Suspense, type ReactElement } from 'react';
import { LoadingState } from '@/components/feedback';

const LazySettingsCenterPage = lazy(async () => {
  const mod = await import('@/modules/settings');
  return { default: mod.SettingsCenterPage };
});

export function SettingsOverviewPage(): ReactElement {
  return (
    <Suspense fallback={<LoadingState />}>
      <LazySettingsCenterPage />
    </Suspense>
  );
}
