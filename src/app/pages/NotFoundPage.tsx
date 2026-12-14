import { ArrowLeft, Compass } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { EmptyState } from '@/components/data-display';
import { Button } from '@/components/ui/button';

export function NotFoundPage(): ReactElement {
  const { t } = useTranslation('navigation');
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-(--dt-space-page)">
      <div className="w-full max-w-md space-y-4">
        <EmptyState
          description={t('notFound.description', { path: location.pathname })}
          icon={<Compass className="size-8 text-muted-foreground" />}
          title={t('notFound.title')}
        />
        <div className="flex justify-center">
          <Button onClick={() => navigate('/overview')} size="sm" variant="default">
            <ArrowLeft className="size-3.5" />
            {t('notFound.backOverview')}
          </Button>
        </div>
      </div>
    </div>
  );
}
