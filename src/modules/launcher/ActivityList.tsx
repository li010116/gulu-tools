import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input-extras';
import { formatDateTime, formatNumber } from '@/i18n/formatters';
import { useLocaleStore } from '@/stores';
import type { Marks } from '@/shared/ipc/launcher';
import { favoritesInOrder, moveFavorite, removeMark, saveMarks } from './history';

type Props = {
  marks: Marks;
  days: number;
  ask: (request: { title: string; run: () => void }) => void;
};
export function ActivityList({ marks, days, ask }: Props) {
  const { t } = useTranslation('launcher');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const [category, choose] = useState('all');
  const [term, filter] = useState('');
  const [limit, setLimit] = useState(12);
  const favorites = favoritesInOrder(marks);
  const filtered = (category === 'starred' ? favorites : Object.entries(marks)).filter(
    ([id, m]) => {
      if (category === 'latest' && !m.last) return false;
      if (category === 'pinned' && !m.pin) return false;
      if (category === 'hiddenItems' && !m.hidden) return false;
      if (category === 'bindings' && !m.alias && !m.hotkey) return false;
      return [id, m.alias, m.hotkey].some((x) =>
        x?.toLowerCase().includes(term.trim().toLowerCase()),
      );
    },
  );
  return (
    <details className="ls-activity">
      <summary>
        {t('activity')} · {formatNumber(Object.keys(marks).length, locale)}
      </summary>
      <div className="ls-line">
        <SearchInput
          className="min-w-0 flex-1"
          placeholder={t('findActivity')}
          aria-label={t('findActivity')}
          onSearch={(s) => {
            filter(s);
            setLimit(12);
          }}
        />
        <select
          value={category}
          aria-label={t('categories')}
          onChange={(e) => {
            choose(e.target.value);
            setLimit(12);
          }}
        >
          {(['all', 'starred', 'pinned', 'bindings', 'hiddenItems', 'latest'] as const).map((x) => (
            <option key={x} value={x}>
              {t(x)}
            </option>
          ))}
        </select>
      </div>
      {filtered.length === 0 && <small>{t('empty')}</small>}
      {filtered.slice(0, limit).map(([id, m]) => {
        const rank = category === 'starred' ? favorites.findIndex(([target]) => target === id) : -1;
        const title = id.split(/[\\/]/).pop() || id;
        const info = [
          m.pin && t('pinned'),
          m.fav && t('starred'),
          m.hidden && t('hiddenItems'),
          m.hotkey,
          m.last && formatDateTime(m.last, locale),
        ].filter(Boolean);
        return (
          <div key={id} className="ls-line ls-activity-item">
            <div className="min-w-0 flex-1">
              <strong className="block truncate">{m.alias || title}</strong>
              <small className="block truncate" title={id}>
                {id}
              </small>
              {info.length > 0 && <small className="block truncate">{info.join(' · ')}</small>}
            </div>
            {rank >= 0 &&
              ([-1, 1] as const).map((step) => {
                const label = t(step === -1 ? 'op.raise' : 'op.lower');
                return (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    key={step}
                    aria-label={label}
                    title={label}
                    disabled={!favorites[rank + step]}
                    onClick={() => moveFavorite(days, id, step)}
                  >
                    {step === -1 ? <ArrowUp /> : <ArrowDown />}
                  </Button>
                );
              })}
            {m.hidden && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => saveMarks(days, id, { hidden: false })}
              >
                {t('restore')}
              </Button>
            )}
            {!!m.last && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => saveMarks(days, id, { last: 0, count: 0 })}
              >
                {t('op.forget')}
              </Button>
            )}
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t('removeMark')}
              title={t('removeMark')}
              onClick={() =>
                ask({ title: t('removeMarkTip', { target: id }), run: () => removeMark(days, id) })
              }
            >
              <Trash2 />
            </Button>
          </div>
        );
      })}
      {filtered.length > limit && (
        <Button variant="outline" onClick={() => setLimit((x) => x + 12)}>
          {t('more')}
        </Button>
      )}
    </details>
  );
}
