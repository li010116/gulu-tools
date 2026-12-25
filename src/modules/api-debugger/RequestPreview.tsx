import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorState, LoadingState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogPanel,
} from '@/components/ui/dialog';
import { apiDebugger, type ApiExecution } from '@/shared/ipc/apiDebugger';
import { inspectVariables, type ReferenceInfo } from './requestVariables';
import { HeaderTable } from './ResponseViewer';

import { Braces } from 'lucide-react';
import { Icon } from '@/components/icons';
import { Popover, PopoverPopup, PopoverTrigger } from '@/components/ui/popover';

interface VariableProps {
  execution: ApiExecution;
  editVariable: (name: string, info: ReferenceInfo) => void;
}

function VariableList({
  references,
  execution,
  editVariable,
}: VariableProps & { references: [string, ReferenceInfo][] }) {
  const { t } = useTranslation('api');
  if (!references.length) return null;
  return (
    <section>
      <h3 className="mb-1 font-medium">{t('preflight.used')}</h3>
      {references.map(([key, info]) => {
        const { binding, issue, masked } = info;
        const editable = binding?.scope === 'request' || binding?.scope === 'temporary';
        return (
          <div key={key} className="flex flex-wrap items-center gap-2 border-b py-2">
            <div className="min-w-24 flex-1">
              <div className="break-all font-mono">{key}</div>
              {binding && (
                <p className="text-(--dt-font-size-caption) text-muted-foreground">
                  {t(`scope.${binding.scope}`)}
                  {!!binding.overrides.length && (
                    <>
                      {' '}
                      ·{' '}
                      {t('preflight.overrides', {
                        sources: binding.overrides.map((scope) => t(`scope.${scope}`)).join(' → '),
                      })}
                    </>
                  )}
                </p>
              )}
            </div>
            {issue ? (
              <span className="text-destructive-foreground">{t(`preflight.${issue}`)}</span>
            ) : (
              <span className="max-w-1/2 truncate font-mono select-text">
                {masked ? t('masked') : binding?.row.value}
              </span>
            )}
            <Button
              size="xs"
              variant="outline"
              disabled={!editable && execution.request.variables.length >= 128}
              onClick={() => editVariable(key, info)}
            >
              {t(editable ? 'preflight.edit' : binding ? 'preflight.override' : 'preflight.add')}
            </Button>
          </div>
        );
      })}
    </section>
  );
}

export function VariablePeek({ execution, editVariable }: VariableProps) {
  const { t } = useTranslation('api');
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        openOnHover
        delay={280}
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            className="my-auto"
            aria-label={t('preflight.used')}
          />
        }
      >
        <Icon icon={Braces} />
      </PopoverTrigger>
      <PopoverPopup align="end" finalFocus={false} className="w-[min(90vw,28rem)]">
        {open && (
          <VariableList
            references={[...inspectVariables(execution)]}
            execution={execution}
            editVariable={(key, info) => {
              setOpen(false);
              editVariable(key, info);
            }}
          />
        )}
      </PopoverPopup>
    </Popover>
  );
}

export function RequestPreview({
  execution,
  close,
  editVariable,
}: {
  execution: ApiExecution;
  close: () => void;
  editVariable: (name: string, info: ReferenceInfo) => void;
}) {
  const { t } = useTranslation('api');
  const references = useMemo(() => [...inspectVariables(execution)], [execution]);
  const [result, setResult] = useState<Awaited<ReturnType<typeof apiDebugger.preview>>>();
  const [error, setError] = useState<unknown>();
  const blocked = references.some(([, info]) => info.issue && info.issue !== 'empty');
  useEffect(() => {
    if (blocked) return;
    let active = true;
    void apiDebugger.preview(execution).then(
      (value) => {
        if (active) setResult(value);
      },
      (reason: unknown) => {
        if (active) setError(reason);
      },
    );
    return () => {
      active = false;
    };
  }, [execution, blocked]);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="w-[min(94vw,44rem)] max-w-none">
        <DialogHeader>
          <DialogTitle>{t('preflight.title')}</DialogTitle>
        </DialogHeader>
        <DialogPanel className="space-y-(--dt-space-panel)">
          <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
            <span>{execution.environmentName || t('noEnvironment')}</span>
            <span>{t('preflight.local')}</span>
          </div>
          {blocked ? (
            <p role="alert" className="text-destructive-foreground">
              {t('preflight.fix')}
            </p>
          ) : error !== undefined ? (
            <ErrorState error={error} />
          ) : !result ? (
            <LoadingState inline />
          ) : (
            <div className="flex items-baseline gap-2 rounded-sm border bg-(--dt-surface-canvas) p-2 font-mono">
              <span className="api-method" data-method={execution.request.method}>
                {execution.request.method}
              </span>
              <span className="break-all select-text">
                {result.address ?? t('preflight.hidden')}
              </span>
            </div>
          )}
          <VariableList references={references} execution={execution} editVariable={editVariable} />
          {result && (
            <section>
              <h3 className="mb-1 font-medium">{t('requestHeaders')}</h3>
              {result.headers.length ? (
                <HeaderTable headers={result.headers} />
              ) : (
                <p className="text-muted-foreground">{t('emptyFields')}</p>
              )}
            </section>
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
