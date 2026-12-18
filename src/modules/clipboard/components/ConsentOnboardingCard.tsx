import { ShieldCheck, LockKeyhole, EyeOff } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';

interface ConsentOnboardingCardProps {
  readonly busy: boolean;
  readonly onEnable: () => void;
  readonly onKeepDisabled: () => void;
}

export function ConsentOnboardingCard({
  busy,
  onEnable,
  onKeepDisabled,
}: ConsentOnboardingCardProps): ReactElement {
  const { t } = useTranslation('clipboard');

  return (
    <Panel className="border-amber-500/40 bg-amber-500/5 p-5" data-testid="clipboard-consent-card">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-foreground">{t('consent.title')}</h2>
            <p className="max-w-2xl text-sm text-muted-foreground">{t('consent.description')}</p>
            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <LockKeyhole className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                {t('consent.safeguards')}
              </span>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={onKeepDisabled} disabled={busy}>
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            {t('consent.keepDisabled')}
          </Button>
          <Button variant="default" size="sm" onClick={onEnable} disabled={busy}>
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {t('consent.enableAction')}
          </Button>
        </div>
      </div>
    </Panel>
  );
}
