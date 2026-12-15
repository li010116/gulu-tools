import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import type { MetricAvailability } from '@/shared/ipc';

export interface AvailabilityBadgeProps {
  readonly availability: MetricAvailability;
  readonly className?: string;
}

export function AvailabilityBadge({
  availability,
  className,
}: AvailabilityBadgeProps): ReactElement | null {
  const { t } = useTranslation('monitor');

  if (availability === 'available' || availability === 'zero') {
    return null;
  }

  const variant =
    availability === 'permissionDenied' || availability === 'collectionFailed'
      ? 'warning'
      : 'outline';

  return (
    <Badge size="sm" variant={variant} className={className}>
      {t(`availability.${availability}`)}
    </Badge>
  );
}
