'use client';

import {
  Activity,
  AppWindow,
  Globe,
  Lock,
  Radio,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import type {
  BindScope,
  ProcessAccessLevel,
  TcpConnectionState,
  TransportProtocol,
} from '@/shared/ipc';
import { cn } from '@/shared/utils/cn';

export interface ProcessIconBadgeProps {
  readonly iconDataUrl?: string | null;
  readonly alt: string;
  readonly size?: 'sm' | 'md';
  readonly className?: string;
}

export function ProcessIconBadge({
  iconDataUrl,
  alt,
  size = 'sm',
  className,
}: ProcessIconBadgeProps): ReactElement {
  const dimClass = size === 'md' ? 'size-7' : 'size-4.5';
  if (iconDataUrl) {
    return (
      <img
        src={iconDataUrl}
        alt={alt}
        className={cn(dimClass, 'shrink-0 rounded-xs object-contain', className)}
      />
    );
  }
  return (
    <span
      className={cn(
        dimClass,
        'inline-flex shrink-0 items-center justify-center rounded-xs bg-muted/60 text-muted-foreground',
        className,
      )}
      aria-hidden="true"
    >
      <AppWindow className={size === 'md' ? 'size-4' : 'size-3'} />
    </span>
  );
}

export interface ProcessStatusBadgeProps {
  readonly accessLevel: ProcessAccessLevel;
  readonly isCriticalBlocked: boolean;
  readonly isSelf?: boolean;
}

export function ProcessStatusBadge({
  accessLevel,
  isCriticalBlocked,
  isSelf = false,
}: ProcessStatusBadgeProps): ReactElement {
  const { t } = useTranslation('process');

  if (isSelf) {
    return (
      <Badge size="sm" variant="info">
        <Activity className="size-3" aria-hidden="true" />
        {t('status.self')}
      </Badge>
    );
  }
  if (isCriticalBlocked) {
    return (
      <Badge size="sm" variant="error">
        <ShieldAlert className="size-3" aria-hidden="true" />
        {t('status.critical')}
      </Badge>
    );
  }
  if (accessLevel === 'protectedOrDenied') {
    return (
      <Badge size="sm" variant="warning">
        <Lock className="size-3" aria-hidden="true" />
        {t('status.protected')}
      </Badge>
    );
  }
  if (accessLevel === 'limited') {
    return (
      <Badge size="sm" variant="outline">
        <ShieldQuestion className="size-3" aria-hidden="true" />
        {t('status.limited')}
      </Badge>
    );
  }
  return (
    <Badge size="sm" variant="success">
      <ShieldCheck className="size-3" aria-hidden="true" />
      {t('status.accessible')}
    </Badge>
  );
}

export interface PortStatusBadgeProps {
  readonly protocol: TransportProtocol;
  readonly bindScope: BindScope;
  readonly tcpState: TcpConnectionState | null;
  readonly showMeta?: boolean;
}

export function PortStatusBadge({
  protocol,
  bindScope,
  tcpState,
  showMeta = true,
}: PortStatusBadgeProps): ReactElement {
  const { t } = useTranslation('process');

  const isLocalOnly = bindScope === 'loopbackV4' || bindScope === 'loopbackV6';
  const isAny = bindScope === 'anyV4' || bindScope === 'anyV6';

  return (
    <span className="inline-flex items-center gap-1">
      {showMeta ? (
        <>
          <Badge size="sm" variant={protocol === 'tcp' ? 'info' : 'outline'}>
            {protocol.toUpperCase()}
          </Badge>
          <Badge size="sm" variant={isLocalOnly ? 'outline' : isAny ? 'warning' : 'secondary'}>
            {isLocalOnly ? (
              <Lock className="size-2.5" aria-hidden="true" />
            ) : (
              <Globe className="size-2.5" aria-hidden="true" />
            )}
            {t(`bindScope.${bindScope}`)}
          </Badge>
        </>
      ) : null}
      {protocol === 'tcp' && tcpState ? (
        <Badge
          size="sm"
          variant={
            tcpState === 'LISTEN'
              ? 'success'
              : tcpState === 'ESTABLISHED'
                ? 'info'
                : tcpState === 'TIME_WAIT' || tcpState === 'CLOSE_WAIT'
                  ? 'warning'
                  : 'outline'
          }
        >
          <Radio className="size-2.5" aria-hidden="true" />
          {tcpState}
        </Badge>
      ) : (
        <Badge size="sm" variant="outline">
          {t('port.udpBoundLabel')}
        </Badge>
      )}
    </span>
  );
}
