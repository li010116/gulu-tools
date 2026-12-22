import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Braces, FilePlus2, Trash2 } from 'lucide-react';
import { Icon } from '@/components/icons';
import { ErrorState, LoadingState } from '@/components/feedback';
import { Menu, MenuItem, MenuTrigger, MenuPopup } from '@/components/ui/menu';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { apiDebugger, type ApiRequest, type BodyKind } from '@/shared/ipc/apiDebugger';
import type { CodeEditorLanguage } from '@/components/editors/CodeEditor';
import { FieldEditor } from './RequestFields';
import { fetchSchema, formatGraphql } from './graphql';
import { formatJsonText } from './jsonText';
import { makeExecution, useApiWorkspace } from './useApiWorkspace';
import { useApiFileDrop } from './useApiFileDrop';

const CodeEditor = lazy(() =>
  import('@/components/editors/CodeEditor').then((mod) => ({ default: mod.CodeEditor })),
);
const PRIMARY: BodyKind[] = ['none', 'json', 'form', 'multipart'];
const MORE: BodyKind[] = ['text', 'xml', 'html', 'javascript', 'binary', 'graphql'];
const LANGUAGES: Partial<Record<BodyKind, CodeEditorLanguage>> = {
  json: 'json',
  xml: 'xml',
  html: 'html',
  javascript: 'javascript',
  graphql: 'graphql',
};

export function RequestBody({
  tabId,
  grpc,
  body,
  change,
  suggestions,
}: {
  tabId: string;
  grpc: boolean;
  body: ApiRequest['body'];
  change: (body: ApiRequest['body']) => void;
  suggestions: string[];
}) {
  const { t } = useTranslation('api');
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState<unknown>();
  const [picking, setPicking] = useState(false);
  const [loadingSchema, setLoadingSchema] = useState(false);
  const [schema, setSchema] = useState<string[]>([]);
  const files = body.kind === 'binary' || body.kind === 'multipart';
  const fields = body.kind === 'form' || body.kind === 'multipart';
  const editor = body.kind !== 'none' && !fields && !files;
  const patch = (updates: Partial<typeof body>) => change({ ...body, ...updates });
  useApiFileDrop('[data-api-upload-drop]', files && !picking, () => {
    const single = body.kind === 'binary';
    const limit = single ? 1 : Math.max(0, 16 - body.files.length);
    if (!limit) return;
    setError(undefined);
    void apiDebugger.droppedUploads(limit).then((files) => {
      if (files.length) patch({ files: single ? files : [...body.files, ...files] });
    }, setError);
  });
  const choose = (kind: BodyKind) => {
    setInvalid(false);
    patch({ kind });
  };
  const format = (compact: boolean) => {
    try {
      patch({ text: formatJsonText(body.text, compact) });
      setInvalid(false);
    } catch {
      setInvalid(true);
    }
  };
  return (
    <div className="space-y-(--dt-space-inline)">
      <div className="flex flex-wrap items-center gap-2">
        {!grpc && (
          <div
            role="group"
            className="flex flex-wrap items-center gap-1"
            aria-label={t('requestBody')}
          >
            {PRIMARY.map((kind) => (
              <Button
                size="xs"
                key={kind}
                aria-pressed={body.kind === kind}
                variant={body.kind === kind ? 'secondary' : 'ghost'}
                onClick={() => choose(kind)}
              >
                {t(`bodyKind.${kind}`)}
              </Button>
            ))}
            <Menu>
              <MenuTrigger
                render={
                  <Button size="xs" variant={MORE.includes(body.kind) ? 'secondary' : 'ghost'} />
                }
              >
                {MORE.includes(body.kind) ? t(`bodyKind.${body.kind}`) : t('moreTypes')}
                <Icon icon={ChevronDown} />
              </MenuTrigger>
              <MenuPopup>
                {MORE.map((kind) => (
                  <MenuItem key={kind} onClick={() => choose(kind)}>
                    {t(`bodyKind.${kind}`)}
                  </MenuItem>
                ))}
              </MenuPopup>
            </Menu>
          </div>
        )}
        {body.kind === 'json' && (
          <>
            <Button size="xs" variant="outline" onClick={() => format(false)}>
              <Icon icon={Braces} />
              {t('format')}
            </Button>
            <Button size="xs" variant="ghost" onClick={() => format(true)}>
              {t('minify')}
            </Button>
          </>
        )}
        {body.kind === 'graphql' && (
          <>
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                setError(undefined);
                void formatGraphql(body.text).then((text) => patch({ text }), setError);
              }}
            >
              <Icon icon={Braces} />
              {t('format')}
            </Button>
            <Button
              size="xs"
              variant="outline"
              loading={loadingSchema}
              onClick={() => {
                const execution = makeExecution(useApiWorkspace.getState(), tabId);
                if (!execution) return;
                setError(undefined);
                setLoadingSchema(true);
                void fetchSchema(execution)
                  .then(setSchema, setError)
                  .finally(() => setLoadingSchema(false));
              }}
            >
              {t('fetchSchema')}
            </Button>
            {schema.length > 0 && (
              <span role="status" className="text-muted-foreground">
                {t('schemaLoaded')}
              </span>
            )}
          </>
        )}
      </div>
      {error !== undefined && <ErrorState error={error} />}
      {body.kind === 'none' && <p className="text-muted-foreground">{t('noBody')}</p>}
      {invalid && (
        <p role="alert" className="text-destructive-foreground">
          {t('errors.json')}
        </p>
      )}
      {editor && (
        <Suspense fallback={<LoadingState inline />}>
          <CodeEditor
            key={body.kind}
            value={body.text}
            onChange={(text) => {
              setInvalid(false);
              patch({ text });
            }}
            ariaLabel={t('body')}
            height="clamp(11rem, 29vh, 30rem)"
            language={LANGUAGES[body.kind] ?? 'plaintext'}
            completionWords={schema}
          />
        </Suspense>
      )}
      {body.kind === 'graphql' && (
        <div className="grid gap-2">
          <label className="grid gap-1">
            {t('operationName')}
            <Input
              value={body.operation}
              onChange={(event) => patch({ operation: event.target.value })}
            />
          </label>
          <label className="grid gap-1">
            {t('graphqlVariables')}
            <Textarea
              className="font-mono"
              value={body.variables}
              onChange={(event) => patch({ variables: event.target.value })}
            />
          </label>
        </div>
      )}
      {fields && (
        <FieldEditor
          title={t('bodyFields')}
          rows={body.fields}
          suggestions={suggestions}
          onChange={(fields) => patch({ fields })}
        />
      )}
      {files && (
        <div
          data-api-upload-drop
          className="space-y-2 rounded-md border border-dashed border-border p-(--dt-space-panel)"
        >
          {body.files.map((file, i) => (
            <div key={file.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-mono" title={file.name}>
                {file.name}
              </span>
              {body.kind === 'multipart' && (
                <Input
                  size="sm"
                  className="max-w-32"
                  value={file.field}
                  aria-label={t('key')}
                  onChange={(event) =>
                    patch({
                      files: body.files.map((item, index) =>
                        index === i ? { ...item, field: event.target.value } : item,
                      ),
                    })
                  }
                />
              )}
              <Button
                size="icon-xs"
                variant="ghost"
                title={t('remove')}
                aria-label={t('remove')}
                onClick={() => patch({ files: body.files.filter((_, index) => index !== i) })}
              >
                <Icon icon={Trash2} />
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            size="sm"
            loading={picking}
            disabled={body.kind === 'multipart' && body.files.length >= 16}
            onClick={() => {
              setPicking(true);
              setError(undefined);
              void apiDebugger
                .upload(crypto.randomUUID(), t('chooseFile'))
                .then((file) => {
                  if (file)
                    patch({ files: body.kind === 'binary' ? [file] : [...body.files, file] });
                })
                .catch(setError)
                .finally(() => setPicking(false));
            }}
          >
            <Icon icon={FilePlus2} />
            {t('chooseFile')}
          </Button>
          <p className="text-muted-foreground text-(--dt-font-size-caption)">
            {t('dropAttachment')} {t('attachmentHint')}
          </p>
        </div>
      )}
    </div>
  );
}
