import { lazy, Suspense, type ReactElement, type ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { CopyButton } from '@/components/ui/button-extras';
import { LoadingState } from '@/components/feedback';
import { cn } from '@/shared/utils';
import type { CodeEditorLanguage, CodeEditorMarker } from './CodeEditor';

const LazyCodeEditor = lazy(async () => {
  const mod = await import('./CodeEditor');
  return { default: mod.CodeEditor };
});

export interface ConfigEditorProps {
  readonly title?: string;
  readonly value: string;
  readonly onChange?: (value: string) => void;
  readonly language?: CodeEditorLanguage;
  readonly readOnly?: boolean;
  readonly readOnlyLabel?: string;
  readonly height?: string | number;
  readonly modelUri?: string;
  readonly userFontSizePx?: number;
  readonly markers?: readonly CodeEditorMarker[];
  readonly toolbarExtra?: ReactNode;
  readonly footer?: ReactNode;
  readonly className?: string;
}

export function ConfigEditor({
  title,
  value,
  onChange,
  language = 'toml',
  readOnly = false,
  readOnlyLabel = 'Read-only',
  height = 380,
  modelUri,
  userFontSizePx,
  markers,
  toolbarExtra,
  footer,
  className,
}: ConfigEditorProps): ReactElement {
  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden rounded-[var(--dt-radius-lg)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)]',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] px-3 py-2">
        <div className="flex items-center gap-2">
          {title ? (
            <span className="text-[var(--dt-font-size-xs)] font-semibold text-[var(--dt-text-primary)]">
              {title}
            </span>
          ) : null}
          <Badge variant="outline" className="uppercase">
            {language}
          </Badge>
          {readOnly ? (
            <Badge variant="secondary" className="gap-1">
              <Lock className="size-3" />
              {readOnlyLabel}
            </Badge>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          {toolbarExtra}
          <CopyButton value={value} size="sm" />
        </div>
      </div>

      <Suspense fallback={<LoadingState />}>
        <LazyCodeEditor
          value={value}
          onChange={onChange}
          language={language}
          readOnly={readOnly}
          height={height}
          modelUri={modelUri}
          userFontSizePx={userFontSizePx}
          markers={markers}
          className="rounded-none border-0"
        />
      </Suspense>

      {footer ? (
        <div className="border-t border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] px-3 py-2">
          {footer}
        </div>
      ) : null}
    </div>
  );
}
