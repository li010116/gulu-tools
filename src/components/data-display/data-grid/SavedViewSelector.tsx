'use client';

import { BookmarkCheck, BookmarkPlus, Trash2 } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverPopup, PopoverTrigger } from '@/components/ui/popover';

export interface SavedGridViewItem {
  readonly id: string;
  readonly name: string;
}

export interface SavedViewSelectorProps {
  readonly views: readonly SavedGridViewItem[];
  readonly activeViewId: string | null;
  readonly onSelectView: (id: string) => void;
  readonly onSaveCurrent: (name: string) => void;
  readonly onDeleteView?: (id: string) => void;
  readonly buttonLabel?: string;
  readonly placeholder?: string;
  readonly saveLabel?: string;
}

export function SavedViewSelector({
  views,
  activeViewId,
  onSelectView,
  onSaveCurrent,
  onDeleteView,
  buttonLabel = 'Views',
  placeholder = 'View name...',
  saveLabel = 'Save',
}: SavedViewSelectorProps): ReactElement {
  const [draftName, setDraftName] = useState('');

  const handleSave = () => {
    const trimmed = draftName.trim();
    if (!trimmed) return;
    onSaveCurrent(trimmed);
    setDraftName('');
  };

  return (
    <Popover>
      <PopoverTrigger render={<Button size="xs" variant="outline" />}>
        <BookmarkCheck className="size-3.5" aria-hidden="true" />
        {buttonLabel}
      </PopoverTrigger>
      <PopoverPopup className="w-64 space-y-2 p-2.5">
        <div className="flex items-center gap-1.5">
          <Input
            size="sm"
            value={draftName}
            placeholder={placeholder}
            onChange={(e) => setDraftName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSave();
            }}
          />
          <Button size="xs" onClick={handleSave} disabled={!draftName.trim()}>
            <BookmarkPlus className="size-3.5" aria-hidden="true" />
            {saveLabel}
          </Button>
        </div>
        {views.length > 0 ? (
          <div className="max-h-48 space-y-1 overflow-y-auto border-t border-(--dt-border-subtle) pt-1.5">
            {views.map((view) => (
              <div
                key={view.id}
                className="flex items-center justify-between gap-1 rounded px-1.5 py-1 hover:bg-muted/50"
              >
                <button
                  type="button"
                  onClick={() => onSelectView(view.id)}
                  className={`min-w-0 flex-1 truncate text-left text-xs ${
                    activeViewId === view.id ? 'font-semibold text-primary' : 'text-foreground'
                  }`}
                >
                  {view.name}
                </button>
                {onDeleteView ? (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`Delete ${view.name}`}
                    onClick={() => onDeleteView(view.id)}
                  >
                    <Trash2 className="size-3" aria-hidden="true" />
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </PopoverPopup>
    </Popover>
  );
}
