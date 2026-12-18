import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, ShieldCheck } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { translateDynamicKey } from '@/i18n';
import type { ValidationReportDto } from '@/shared/ipc';

export function ConfigValidationPanel({
  report,
}: {
  readonly report: ValidationReportDto | null;
}): ReactElement | null {
  const { t } = useTranslation('frp');
  if (!report) {
    return null;
  }

  return (
    <div className="space-y-2 rounded-[var(--dt-radius-lg)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {report.valid ? (
            <CheckCircle2 className="size-4 text-[var(--dt-status-success-fg)]" />
          ) : (
            <AlertCircle className="size-4 text-[var(--dt-status-error-fg)]" />
          )}
          <span className="text-[var(--dt-font-size-sm)] font-semibold">
            {report.valid ? t('validation.passedTitle') : t('validation.failedTitle')}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={report.ranFrpcVerify ? 'success' : 'secondary'} className="gap-1">
            <ShieldCheck className="size-3" />
            {report.ranFrpcVerify ? t('validation.nativeVerifyRan') : t('validation.staticOnly')}
          </Badge>
          <Badge variant="outline">
            {t('validation.issueCount', { count: report.issues.length })}
          </Badge>
        </div>
      </div>

      {report.frpcVerifyOutput ? (
        <pre className="max-h-28 overflow-auto rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] p-2 font-mono text-[11px] text-[var(--dt-text-secondary)]">
          {report.frpcVerifyOutput}
        </pre>
      ) : null}

      {report.issues.length > 0 ? (
        <div className="space-y-1.5">
          {report.issues.map((issue, idx) => (
            <Alert
              key={`${issue.layer}-${issue.field ?? idx}-${idx}`}
              variant={
                issue.severity === 'error'
                  ? 'error'
                  : issue.severity === 'warning'
                    ? 'warning'
                    : 'info'
              }
            >
              {issue.severity === 'error' ? (
                <AlertCircle className="size-4" />
              ) : issue.severity === 'warning' ? (
                <AlertTriangle className="size-4" />
              ) : (
                <Info className="size-4" />
              )}
              <AlertTitle className="flex items-center gap-2">
                <span className="uppercase text-[10px] font-mono">[{issue.layer}]</span>
                <span>{translateDynamicKey(`frp:${issue.messageKey}`, issue.params ?? {})}</span>
                {issue.line ? (
                  <Badge variant="outline" className="font-mono text-[10px]">
                    L{issue.line}
                  </Badge>
                ) : null}
              </AlertTitle>
              {issue.rawDetail ? (
                <AlertDescription className="font-mono text-[11px]">
                  {issue.field ? `${issue.field}: ` : ''}
                  {issue.rawDetail}
                </AlertDescription>
              ) : null}
            </Alert>
          ))}
        </div>
      ) : null}
    </div>
  );
}
