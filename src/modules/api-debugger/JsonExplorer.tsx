import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { LoadingState } from '@/components/feedback';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const CodeEditor = lazy(() =>
  import('@/components/editors/CodeEditor').then((mod) => ({ default: mod.CodeEditor })),
);

interface JsonNode {
  key: string;
  path: string;
  depth: number;
  type: string;
  summary: string;
  value: string;
  hasChildren: boolean;
}
interface Parsed {
  id: number;
  hasJson: boolean;
  pretty: string;
  rows: JsonNode[];
  invalidPath?: boolean;
  copy?: string;
}

export function JsonExplorer({
  raw,
  mode,
  onCopy,
  onPretty,
  findRequest,
}: {
  raw: string;
  mode: 'pretty' | 'tree';
  onCopy: (s: string) => void;
  onPretty?: (s: string) => void;
  findRequest?: number;
}) {
  const { t } = useTranslation('api');
  const worker = useRef<Worker | null>(null);
  const sequence = useRef(0);
  const container = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [path, setPath] = useState('');
  const [expanded, setExpanded] = useState(['$']);
  const [all, setAll] = useState(false);
  const [parsed, setParsed] = useState<Parsed>();
  const [selected, select] = useState<JsonNode>();
  useEffect(() => {
    const instance = new Worker(new URL('./response.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.current = instance;
    return () => {
      instance.terminate();
      worker.current = null;
    };
  }, []);
  useEffect(() => {
    const instance = worker.current;
    const id = ++sequence.current;
    const handle = (event: MessageEvent<Parsed>) => {
      if (event.data.id !== id) return;
      if (event.data.copy !== undefined) onCopy(event.data.copy);
      else {
        setParsed(event.data);
        onPretty?.(event.data.pretty);
      }
    };
    instance?.addEventListener('message', handle);
    const timeout = setTimeout(() => {
      instance?.postMessage({
        id,
        raw,
        tree: mode === 'tree',
        expanded,
        expandAll: all,
        search: query,
        path,
      });
    }, 60);
    return () => {
      clearTimeout(timeout);
      instance?.removeEventListener('message', handle);
    };
  }, [all, expanded, mode, onCopy, onPretty, path, query, raw]);
  const nodes = parsed?.rows ?? [];
  // The virtualizer owns range and scroll state for the tree.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtual = useVirtualizer({
    count: nodes.length,
    getScrollElement: () => container.current,
    estimateSize: () => 27,
    overscan: 12,
  });
  if (mode === 'pretty')
    return (
      <Suspense fallback={<LoadingState inline />}>
        <CodeEditor
          findRequest={findRequest}
          value={parsed?.pretty ?? raw}
          readOnly
          language={parsed?.hasJson ? 'json' : 'plaintext'}
          height="100%"
          ariaLabel={t('response')}
        />
      </Suspense>
    );
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1">
        <Input
          id="api-response-search"
          size="sm"
          className="min-w-24 flex-1"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('searchTree')}
          aria-label={t('searchTree')}
        />
        <Input
          size="sm"
          className="min-w-24 flex-1"
          value={path}
          onChange={(event) => setPath(event.target.value)}
          placeholder="JSONPath ($.items[*])"
          aria-label="JSONPath"
        />
        <Button
          size="xs"
          variant="outline"
          onClick={() => {
            setAll(!all);
            setExpanded(all ? [] : ['$']);
          }}
        >
          {t(all ? 'collapseAll' : 'expandAll')}
        </Button>
      </div>
      {parsed?.invalidPath && (
        <p role="alert" className="text-destructive-foreground">
          {t('errors.jsonPath')}
        </p>
      )}
      {!parsed?.hasJson && <p className="text-muted-foreground">{t('jsonOnly')}</p>}
      {selected && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="max-w-56 truncate font-mono text-muted-foreground" title={selected.path}>
            {selected.path}
          </span>
          <Button size="xs" variant="ghost" onClick={() => onCopy(selected.key)}>
            {t('copyKey')}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              if (!selected.hasChildren) {
                onCopy(selected.value);
                return;
              }
              const id = ++sequence.current;
              const instance = worker.current;
              const listener = (event: MessageEvent<Parsed>) => {
                if (event.data.id === id && event.data.copy !== undefined) onCopy(event.data.copy);
              };
              instance?.addEventListener('message', listener, { once: true });
              instance?.postMessage({
                id,
                raw,
                copyPath: selected.path,
                tree: true,
                expanded,
                expandAll: all,
                search: query,
                path,
              });
            }}
          >
            {t('copyValue')}
          </Button>
          <Button size="xs" variant="ghost" onClick={() => onCopy(selected.path)}>
            {t('copyPath')}
          </Button>
        </div>
      )}
      <div
        ref={container}
        className="min-h-0 flex-1 overflow-auto rounded-md border bg-background"
        tabIndex={0}
        aria-label={t('jsonTree')}
      >
        <div className="relative" style={{ height: virtual.getTotalSize() }}>
          {virtual.getVirtualItems().map((item) => {
            const node = nodes[item.index]!;
            return (
              <div
                key={item.key}
                className="absolute inset-x-0 flex items-center gap-2 truncate border-b border-border/50 font-mono text-(--dt-font-size-caption)"
                style={{
                  height: item.size,
                  transform: `translateY(${item.start}px)`,
                  paddingInlineStart: `${Math.min(node.depth, 30) * 15}px`,
                }}
              >
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={node.key}
                  aria-expanded={node.hasChildren ? all || expanded.includes(node.path) : undefined}
                  onClick={() => {
                    select(node);
                    if (node.hasChildren) {
                      setAll(false);
                      setExpanded(
                        expanded.includes(node.path) || all
                          ? expanded.filter((p) => p !== node.path)
                          : [...expanded, node.path],
                      );
                    }
                  }}
                >
                  <Icon
                    icon={
                      !node.hasChildren || all || expanded.includes(node.path)
                        ? ChevronDown
                        : ChevronRight
                    }
                    className={node.hasChildren ? undefined : 'invisible'}
                  />
                </Button>
                <button
                  type="button"
                  className="truncate text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => select(node)}
                >
                  <span className="text-primary">{node.key}</span> <span>{node.summary}</span>
                </button>
                <span className="text-muted-foreground">{node.type}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
