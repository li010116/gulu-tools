import type { PropsWithChildren, ReactElement } from 'react';
import { HashRouter } from 'react-router';
import { MotionConfig } from 'motion/react';
import { AppErrorBoundary } from '@/components/feedback';
import { AnchoredToastProvider, ToastProvider } from '@/components/ui/toast';
import { useReducedMotion } from '@/design-system/motion';
import { DensityProvider } from './DensityProvider';
import { EffectsProvider } from './EffectsProvider';
import { I18nProvider } from './I18nProvider';
import { ThemeProvider } from './ThemeProvider';

function MotionBridge({ children }: PropsWithChildren): ReactElement {
  const reducedMotion = useReducedMotion();
  return <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>{children}</MotionConfig>;
}

export function AppProviders({ children }: PropsWithChildren): ReactElement {
  return (
    <AppErrorBoundary>
      <ThemeProvider>
        <DensityProvider>
          <I18nProvider>
            <EffectsProvider>
              <MotionBridge>
                <ToastProvider>
                  <AnchoredToastProvider>
                    <HashRouter>{children}</HashRouter>
                  </AnchoredToastProvider>
                </ToastProvider>
              </MotionBridge>
            </EffectsProvider>
          </I18nProvider>
        </DensityProvider>
      </ThemeProvider>
    </AppErrorBoundary>
  );
}
