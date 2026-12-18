import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, AlertTriangle, CheckCircle2, ExternalLink, Info, Wrench } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { translateDynamicKey } from '@/i18n';
import type { DiagnosticReportDto } from '@/shared/ipc';

export function DiagnosticResultPanel({
  report,
}: {
  readonly report: DiagnosticReportDto | null;
}): ReactElement | null {
  const { t } = useTranslation('frp');
  if (!report) {
    return null;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--dt-radius-lg)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] px-3 py-2">
        <div className="flex items-center gap-2">
          <Badge
            variant={
              report.overallStatus === 'healthy'
                ? 'success'
                : report.overallStatus === 'degraded'
                  ? 'warning'
                  : 'error'
            }
          >
            {translateDynamicKey(`frp:diagnostics.overall.${report.overallStatus}`)}
          </Badge>
          {report.rttMs != null ? (
            <span className="font-mono text-xs tabular-nums text-[var(--dt-text-secondary)]">
              TCP RTT: {report.rttMs.toFixed(1)} ms
            </span>
          ) : null}
        </div>
        <span className="text-xs text-[var(--dt-text-muted)]">
          {new Date(report.ranAtMs).toLocaleTimeString()}
        </span>
      </div>

      {report.matchedRules.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--dt-text-primary)]">
            <Wrench className="size-3.5 text-[var(--dt-brand-primary)]" />
            <span>{t('diagnostics.matchedRulesTitle')}</span>
          </div>
          {report.matchedRules.map((rule) => (
            <Alert key={rule.ruleId} variant="warning">
              <AlertTriangle className="size-4" />
              <AlertTitle className="flex flex-wrap items-center gap-2">
                <span>{translateDynamicKey(`frp:${rule.titleKey}`)}</span>
                {rule.configPointers.map((ptr) => (
                  <Badge key={ptr} variant="outline" className="font-mono text-[10px]">
                    {ptr}
                  </Badge>
                ))}
              </AlertTitle>
              <AlertDescription className="space-y-1.5 text-xs">
                <div>
                  <strong>{t('diagnostics.possibleCauses')}:</strong>{' '}
                  {rule.causesKeys.map((ck) => translateDynamicKey(`frp:${ck}`)).join(' / ')}
                </div>
                <div>
                  <strong>{t('diagnostics.recommendedActions')}:</strong>{' '}
                  {rule.actionsKeys.map((ak) => translateDynamicKey(`frp:${ak}`)).join(' / ')}
                </div>
                <a
                  href={rule.docUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[var(--dt-brand-primary)] hover:underline"
                >
                  {t('diagnostics.officialDoc')}
                  <ExternalLink className="size-3" />
                </a>
              </AlertDescription>
            </Alert>
          ))}
        </div>
      ) : null}

      <div className="divide-y divide-[var(--dt-border-subtle)] rounded-[var(--dt-radius-lg)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)]">
        {report.checks.map((chk) => (
          <div
            key={chk.id}
            className="flex flex-col gap-1 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              {chk.status === 'pass' ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[var(--dt-status-success-fg)]" />
              ) : chk.status === 'fail' ? (
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-[var(--dt-status-error-fg)]" />
              ) : chk.status === 'warn' ? (
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[var(--dt-status-warning-fg)]" />
              ) : (
                <Info className="mt-0.5 size-4 shrink-0 text-[var(--dt-text-muted)]" />
              )}
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="text-[10px] uppercase">
                    {translateDynamicKey(`frp:diagnostics.stage.${chk.stage}`)}
                  </Badge>
                  <span className="text-xs font-medium text-[var(--dt-text-primary)]">
                    {translateDynamicKey(`frp:${chk.titleKey}`)}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-[var(--dt-text-secondary)]">
                  {chk.observedFact}
                </div>
                {chk.possibleCause ? (
                  <div className="text-[11px] text-[var(--dt-status-warning-fg)]">
                    {translateDynamicKey(`frp:${chk.possibleCause}`)}
                  </div>
                ) : null}
              </div>
            </div>
            {chk.durationMs != null ? (
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--dt-text-muted)]">
                {chk.durationMs} ms
              </span>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
