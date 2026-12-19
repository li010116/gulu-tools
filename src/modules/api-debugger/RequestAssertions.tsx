import { useTranslation } from 'react-i18next';
import { Check, Plus, Trash2, X } from 'lucide-react';
import { Icon } from '@/components/icons';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import type { ApiAssertion, ApiCheckResult, ApiRequest } from '@/shared/ipc/apiDebugger';
import { ApiSelect } from './RequestFields';

const CHECKS = [
  'status',
  'maxTime',
  'header',
  'jsonExists',
  'jsonEquals',
  'jsonType',
  'contains',
  'matches',
  'maxBytes',
] as const;

export function RequestAssertions({
  request,
  change,
}: {
  request: ApiRequest;
  change: (request: Partial<ApiRequest>) => void;
}) {
  const { t } = useTranslation('api');
  const patch = (index: number, next: Partial<ApiAssertion>) =>
    change({
      assertions: request.assertions.map((item, i) => (i === index ? { ...item, ...next } : item)),
    });
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{t('assertions')}</h3>
        <Button
          size="sm"
          variant="outline"
          disabled={request.assertions.length >= 100}
          onClick={() =>
            change({
              assertions: [
                ...request.assertions,
                { kind: 'status', key: '', expected: '200', enabled: true },
              ],
            })
          }
        >
          <Icon icon={Plus} />
          {t('addAssertion')}
        </Button>
      </div>
      {request.assertions.map((item, i) => (
        <div key={i} className="api-field-row">
          <input
            type="checkbox"
            checked={item.enabled}
            aria-label={t('enabled')}
            onChange={(event) => patch(i, { enabled: event.target.checked })}
          />
          <ApiSelect
            value={item.kind}
            aria-label={t('assertions')}
            onChange={(event) => patch(i, { kind: event.target.value as ApiAssertion['kind'] })}
          >
            {CHECKS.map((item) => (
              <option key={item} value={item}>
                {t(`assertionKind.${item}`)}
              </option>
            ))}
          </ApiSelect>
          {(item.kind === 'header' || item.kind.startsWith('json')) && (
            <Input
              size="sm"
              value={item.key}
              aria-label={t('key')}
              placeholder={item.kind === 'header' ? 'Content-Type' : '/items/0/id'}
              onChange={(event) => patch(i, { key: event.target.value })}
            />
          )}
          {item.kind !== 'jsonExists' && (
            <Input
              size="sm"
              value={item.expected}
              aria-label={t('expected')}
              placeholder={t('expected')}
              onChange={(event) => patch(i, { expected: event.target.value })}
            />
          )}
          <Button
            size="icon-xs"
            variant="ghost"
            title={t('remove')}
            aria-label={t('remove')}
            onClick={() =>
              change({ assertions: request.assertions.filter((_, index) => index !== i) })
            }
          >
            <Icon icon={Trash2} />
          </Button>
        </div>
      ))}
      <div className="flex items-center justify-between gap-2 border-t pt-2">
        <h3 className="font-semibold">{t('extractions')}</h3>
        <Button
          size="sm"
          variant="outline"
          disabled={request.extractions.length >= 32}
          onClick={() =>
            change({ extractions: [...request.extractions, { name: '', pointer: '' }] })
          }
        >
          <Icon icon={Plus} />
          {t('addExtraction')}
        </Button>
      </div>
      <p className="text-muted-foreground">{t('extractionHint')}</p>
      {request.extractions.map((item, i) => (
        <div key={i} className="api-field-row">
          <Input
            value={item.name}
            size="sm"
            aria-label={t('name')}
            placeholder={t('name')}
            onChange={(event) =>
              change({
                extractions: request.extractions.map((row, index) =>
                  index === i ? { ...row, name: event.target.value } : row,
                ),
              })
            }
          />
          <Input
            value={item.pointer}
            size="sm"
            aria-label="JSON Pointer"
            placeholder="/items/0/id"
            onChange={(event) =>
              change({
                extractions: request.extractions.map((row, index) =>
                  index === i ? { ...row, pointer: event.target.value } : row,
                ),
              })
            }
          />
          <Button
            size="icon-xs"
            variant="ghost"
            title={t('remove')}
            aria-label={t('remove')}
            onClick={() =>
              change({ extractions: request.extractions.filter((_, index) => index !== i) })
            }
          >
            <Icon icon={Trash2} />
          </Button>
        </div>
      ))}
    </div>
  );
}

export function AssertionResults({ checks }: { checks: ApiCheckResult[] }) {
  const { t } = useTranslation('api');
  if (!checks.length) return <p className="text-muted-foreground">{t('noAssertions')}</p>;
  return (
    <div className="space-y-2">
      <p>
        {t('checksSummary', {
          passed: checks.filter((item) => item.passed).length,
          total: checks.length,
        })}
      </p>
      {checks.map((item) => (
        <div key={item.index} className="grid grid-cols-[auto_1fr_1fr_1fr] gap-2 border-b py-1">
          <Icon
            icon={item.passed ? Check : X}
            size={14}
            label={t(item.passed ? 'passed' : 'failed')}
            className={item.passed ? 'text-primary' : 'text-destructive-foreground'}
          />
          <span>{t(`assertionKind.${item.kind}`)}</span>
          <code className="break-all" aria-label={t('expected')}>
            {item.expected || '–'}
          </code>
          <code className="break-all" aria-label={t('actualValue')}>
            {item.actual ?? '–'}
          </code>
        </div>
      ))}
    </div>
  );
}
