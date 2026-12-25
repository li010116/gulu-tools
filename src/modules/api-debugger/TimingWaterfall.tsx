import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { formatRequestDuration } from '@/i18n/formatters';
import type { ApiResponse } from '@/shared/ipc/apiDebugger';
import { useLocaleStore } from '@/stores';
import { timingRows } from './timingRows';

export function TimingWaterfall({ info }: { info: ApiResponse }) {
  const { t } = useTranslation('api');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const duration = (ms: number) =>
    ms > 0 && ms < 0.1
      ? t('timeline.lessThan', { value: formatRequestDuration(0.1, locale) })
      : formatRequestDuration(ms, locale);
  const position = (ms: number) =>
    info.totalMs > 0 ? Math.min(100, (100 * ms) / info.totalMs) : 0;
  const kind = info.connection.kind;
  return (
    <section className="space-y-(--dt-space-panel) py-2 tabular-nums" aria-label={t('timing')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant="outline">{t(`timeline.kind.${kind}`)}</Badge>
        <span className="text-muted-foreground">
          {t('timingLabel.responseHeaders')} · {duration(info.headersMs)}
        </span>
      </div>
      <dl className="api-timing">
        {timingRows(info).map(({ name, phase, detail, skipped }) => (
          <div className="contents" key={name}>
            <dt className={detail ? 'ps-3 text-muted-foreground' : 'font-medium'}>
              {t(`timingLabel.${name}`)}
            </dt>
            <dd aria-hidden="true" className="api-timing-track">
              {phase && phase.durationMs > 0 && (
                <span
                  data-phase={name}
                  data-detail={detail}
                  style={{
                    insetInlineStart: position(phase.offsetMs) + '%',
                    width: position(phase.durationMs) + '%',
                  }}
                />
              )}
            </dd>
            <dd
              className="text-end"
              title={phase ? t('timeline.offset', { value: duration(phase.offsetMs) }) : undefined}
            >
              {phase ? duration(phase.durationMs) : t(skipped ? 'timeline.skipped' : 'unavailable')}
            </dd>
          </div>
        ))}
      </dl>
      <p className="border-t pt-2 text-(--dt-font-size-caption) text-muted-foreground">
        {t(`timeline.hint.${kind}`)}
      </p>
    </section>
  );
}
