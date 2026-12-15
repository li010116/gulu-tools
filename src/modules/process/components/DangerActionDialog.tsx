'use client';

import { AlertTriangle, ShieldAlert } from 'lucide-react';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { DangerDialog } from '@/components/ui/confirm-dialog';
import { translateDynamicKey } from '@/i18n';
import type { TargetSafetyAssessmentDto } from '@/shared/ipc';

export interface DangerActionDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly description: string;
  readonly targetLabel: string;
  readonly safety?: TargetSafetyAssessmentDto | null;
  readonly confirmLabel: string;
  readonly loading?: boolean;
  readonly onConfirm: () => Promise<void> | void;
}

export function DangerActionDialog({
  open,
  onOpenChange,
  title,
  description,
  targetLabel,
  safety,
  confirmLabel,
  loading = false,
  onConfirm,
}: DangerActionDialogProps): ReactElement {
  const { t } = useTranslation(['process', 'common']);

  return (
    <DangerDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      confirmLabel={confirmLabel}
      loading={loading}
      onConfirm={onConfirm}
      description={
        <div className="space-y-2.5 pt-1 text-xs">
          <p className="text-muted-foreground">{description}</p>
          <div className="rounded-(--dt-radius-md) border border-border bg-muted/40 px-3 py-2 font-mono text-foreground">
            {targetLabel}
          </div>

          {safety?.hostedServices && safety.hostedServices.length > 0 ? (
            <Alert variant="warning">
              <AlertTriangle className="size-4" aria-hidden="true" />
              <AlertTitle>{t('process:safety.hostedServicesImpactTitle')}</AlertTitle>
              <AlertDescription>
                <div className="mt-1 flex flex-wrap gap-1">
                  {safety.hostedServices.slice(0, 6).map((svc) => (
                    <Badge key={svc} size="sm" variant="warning">
                      {svc}
                    </Badge>
                  ))}
                  {safety.hostedServices.length > 6 ? (
                    <Badge size="sm" variant="outline">
                      {`+${safety.hostedServices.length - 6}`}
                    </Badge>
                  ) : null}
                </div>
              </AlertDescription>
            </Alert>
          ) : null}

          {safety?.childPids && safety.childPids.length > 0 ? (
            <Alert variant="info">
              <AlertTitle>
                {t('process:safety.childImpactCount', { count: safety.childPids.length })}
              </AlertTitle>
              <AlertDescription className="font-mono text-[11px]">
                {`PIDs: ${safety.childPids.slice(0, 8).join(', ')}${safety.childPids.length > 8 ? '…' : ''}`}
              </AlertDescription>
            </Alert>
          ) : null}

          {safety?.warningKeys.map((key) => (
            <div key={key} className="flex items-start gap-1.5 text-amber-600 dark:text-amber-400">
              <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>{translateDynamicKey(key)}</span>
            </div>
          ))}
        </div>
      }
    />
  );
}
