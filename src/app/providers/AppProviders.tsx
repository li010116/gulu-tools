import type { PropsWithChildren, ReactElement } from 'react';
import { HashRouter } from 'react-router';
import { MotionConfig } from 'motion/react';
import { AppErrorBoundary } from '@/components/feedback';
import { useThemeStore } from '@/stores';
import { DensityProvider } from './DensityProvider';
import { I18nProvider } from './I18nProvider';
import { ThemeProvider } from './ThemeProvider';

function MotionBridge({ children }: PropsWithChildren): ReactElement {
  const reducedMotion = useThemeStore((state) => state.resolvedReducedMotion);
  return <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>{children}</MotionConfig>;
}

export function AppProviders({ children }: PropsWithChildren): ReactElement {
  return (
    <AppErrorBoundary>
      <ThemeProvider>
        <DensityProvider>
          <I18nProvider>
            <MotionBridge>
              <HashRouter>{children}</HashRouter>
            </MotionBridge>
          </I18nProvider>
        </DensityProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  );
}
