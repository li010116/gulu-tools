import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { ErrorState } from '@/components/feedback';
import { Icon, StatusIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input-extras';
import { formatNumber } from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';
import { searchResponse } from './responseText';

export interface ResponseMatch {
  offset: number;
  query: string;
}

export function ResponseSearch({
  id,
  onMatch,
  onClose,
}: {
  id: string;
  onMatch: (hit?: ResponseMatch) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('api');
  const locale = useLocaleStore((state) => state.formattingLocale);
  const revision = useRef<symbol | undefined>(undefined);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof searchResponse>>>();
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<unknown>();
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const input = document.getElementById('api-response-search');
    input?.focus();
    return () => {
      revision.current = undefined;
    };
  }, []);
  const count = result?.hits.length ?? 0;
  const move = (delta: number) => {
    if (!result || !count) return;
    const next = (index + delta + count) % count;
    setIndex(next);
    onMatch({ query, offset: result.hits[next]! });
  };
  const search = async (value: string) => {
    if (!value || pending) return;
    if (result) return move(1);
    const current = Symbol();
    revision.current = current;
    const cancelled = () => current !== revision.current;
    setPending(true);
    setError(undefined);
    try {
      const data = await searchResponse(id, value, cancelled);
      if (cancelled()) return;
      setResult(data);
      setIndex(0);
      if (data.hits.length) onMatch({ query: value, offset: data.hits[0]! });
    } catch (reason) {
      if (!cancelled()) setError(reason);
    } finally {
      if (!cancelled()) setPending(false);
    }
  };
  return (
    <>
      <div
        className="flex items-center gap-1"
        onKeyDownCapture={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (
            event.key === 'Escape' ||
            (event.shiftKey &&
              event.key === 'Enter' &&
              result &&
              event.target instanceof HTMLInputElement)
          ) {
            event.preventDefault();
            event.stopPropagation();
            if (event.key === 'Escape') onClose();
            else move(-1);
          }
        }}
      >
        <SearchInput
          id="api-response-search"
          size="sm"
          className="min-w-0 flex-1"
          maxLength={256}
          value={query}
          placeholder={t('pageSearch.prompt')}
          aria-label={t('pageSearch.prompt')}
          onValueChange={(value) => {
            revision.current = undefined;
            setQuery(value);
            setPending(false);
            setResult(undefined);
            setError(undefined);
            onMatch();
          }}
          onSearch={(value) => void search(value)}
        />
        <span
          role="status"
          className="text-(--dt-font-size-caption) tabular-nums text-muted-foreground"
        >
          {pending ? (
            <StatusIcon status="running" size={16} />
          ) : result ? (
            count ? (
              <span
                title={
                  result.truncated
                    ? t('pageSearch.limit', { amount: formatNumber(count, locale) })
                    : undefined
                }
              >
                {formatNumber(index + 1, locale)} / {formatNumber(count, locale)}
                {result.truncated && '+'}
              </span>
            ) : (
              t('pageSearch.none')
            )
          ) : null}
        </span>
        {([-1, 1] as const).map((delta) => {
          const label = t(delta < 0 ? 'pageSearch.prev' : 'pageSearch.next');
          return (
            <Button
              key={delta}
              size="icon-xs"
              variant="ghost"
              aria-label={label}
              title={label}
              disabled={!count}
              onClick={() => move(delta)}
            >
              <Icon icon={delta < 0 ? ChevronUp : ChevronDown} />
            </Button>
          );
        })}
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={t('pageSearch.close')}
          title={t('pageSearch.close')}
          onClick={onClose}
        >
          <Icon icon={X} />
        </Button>
      </div>
      {error !== undefined && <ErrorState error={error} />}
    </>
  );
}
