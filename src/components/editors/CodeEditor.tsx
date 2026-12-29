import { useEffect, useRef, type ReactElement } from 'react';
import type * as MonacoNs from 'monaco-editor';
import { cn } from '@/shared/utils';
import {
  ensureMonacoEnvironmentInitialized,
  getLoadedMonaco,
  getMonacoTheme,
  resolveMonacoMetrics,
  subscribeMonacoMetrics,
  type MonacoModule,
} from './monacoRuntime';

export type CodeEditorLanguage =
  | 'toml'
  | 'yaml'
  | 'json'
  | 'ini'
  | 'plaintext'
  | 'xml'
  | 'html'
  | 'javascript'
  | 'typescript'
  | 'graphql';

export interface CodeEditorMarker {
  readonly line: number;
  readonly severity: 'error' | 'warning' | 'info';
  readonly message: string;
}

export interface CodeEditorProps {
  readonly value: string;
  readonly onChange?: (value: string) => void;
  readonly language?: CodeEditorLanguage;
  readonly readOnly?: boolean;
  readonly height?: string | number;
  readonly modelUri?: string;
  readonly userFontSizePx?: number;
  readonly markers?: readonly CodeEditorMarker[];
  readonly className?: string;
  readonly ariaLabel?: string;
  readonly completionWords?: readonly string[];
  readonly findRequest?: number;
  readonly revealMatch?: { readonly offset: number; readonly length: number };
}

function revealMatchRange(
  editor: MonacoNs.editor.IStandaloneCodeEditor,
  match: CodeEditorProps['revealMatch'],
) {
  const model = editor.getModel();
  if (!model || !match) return;
  const start = model.getPositionAt(match.offset);
  const end = model.getPositionAt(match.offset + match.length);
  const range = {
    startLineNumber: start.lineNumber,
    startColumn: start.column,
    endLineNumber: end.lineNumber,
    endColumn: end.column,
  };
  editor.setSelection(range);
  editor.revealRangeInCenter(range);
}

export function CodeEditor({
  value,
  onChange,
  language = 'toml',
  readOnly = false,
  height = 360,
  modelUri,
  userFontSizePx,
  markers,
  className,
  ariaLabel,
  completionWords,
  findRequest = 0,
  revealMatch,
}: CodeEditorProps): ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const monacoRef = useRef<MonacoModule | null>(null);
  const editorRef = useRef<MonacoNs.editor.IStandaloneCodeEditor | null>(null);
  const onChangeRef = useRef(onChange);
  const latestPropsRef = useRef({ value, language, readOnly, userFontSizePx, markers, ariaLabel });
  const suppressChangeRef = useRef(false);
  const completionRef = useRef(completionWords);
  const requestedFindRef = useRef(findRequest);
  const matchRef = useRef(revealMatch);
  useEffect(() => {
    completionRef.current = completionWords;
  }, [completionWords]);
  useEffect(() => {
    requestedFindRef.current = findRequest;
    if (findRequest && editorRef.current) void editorRef.current.getAction('actions.find')?.run();
  }, [findRequest]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    latestPropsRef.current = { value, language, readOnly, userFontSizePx, markers, ariaLabel };
  }, [value, language, readOnly, userFontSizePx, markers, ariaLabel]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }

    let disposed = false;
    let cleanupFns: (() => void) | undefined;

    void ensureMonacoEnvironmentInitialized().then((monaco) => {
      if (disposed) {
        return;
      }
      monacoRef.current = monaco;
      const current = latestPropsRef.current;
      const uri = modelUri ? monaco.Uri.parse(`inmemory://desktop-tools/${modelUri}`) : undefined;
      let model = uri ? monaco.editor.getModel(uri) : null;
      if (!model) {
        model = monaco.editor.createModel(current.value, current.language, uri);
      } else {
        if (model.getLanguageId() !== current.language) {
          monaco.editor.setModelLanguage(model, current.language);
        }
        if (model.getValue() !== current.value) {
          suppressChangeRef.current = true;
          model.setValue(current.value);
          suppressChangeRef.current = false;
        }
      }

      const initialMetrics = resolveMonacoMetrics(current.userFontSizePx);
      const editor = monaco.editor.create(el, {
        model,
        readOnly: current.readOnly,
        theme: getMonacoTheme(),
        fontFamily: initialMetrics.fontFamily,
        fontSize: initialMetrics.fontSize,
        lineHeight: initialMetrics.lineHeight,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        automaticLayout: false,
        tabSize: 2,
        renderWhitespace: 'selection',
        bracketPairColorization: { enabled: true },
        wordWrap: 'off',
        ariaLabel: current.ariaLabel,
        padding: { top: 8, bottom: 8 },
      });

      editorRef.current = editor;
      monaco.editor.setTheme(getMonacoTheme());
      if (requestedFindRef.current) void editor.getAction('actions.find')?.run();
      revealMatchRange(editor, matchRef.current);

      const sub = model.onDidChangeContent(() => {
        if (!suppressChangeRef.current && model) {
          onChangeRef.current?.(model.getValue());
        }
      });
      const completion =
        current.language === 'graphql'
          ? monaco.languages.registerCompletionItemProvider('graphql', {
              provideCompletionItems(candidate, position) {
                if (candidate !== model) return { suggestions: [] };
                const word = candidate.getWordUntilPosition(position);
                const range = new monaco.Range(
                  position.lineNumber,
                  word.startColumn,
                  position.lineNumber,
                  word.endColumn,
                );
                return {
                  suggestions: (completionRef.current ?? []).map((label) => ({
                    label,
                    insertText: label,
                    kind: monaco.languages.CompletionItemKind.Field,
                    range,
                  })),
                };
              },
            })
          : undefined;

      const unsubMetrics = subscribeMonacoMetrics(() => {
        const next = resolveMonacoMetrics(latestPropsRef.current.userFontSizePx);
        editor.updateOptions({
          fontFamily: next.fontFamily,
          fontSize: next.fontSize,
          lineHeight: next.lineHeight,
        });
        monaco.editor.remeasureFonts();
        editor.layout();
      });

      const rafId = window.requestAnimationFrame(() => {
        if (!disposed) {
          monaco.editor.remeasureFonts();
          editor.layout();
        }
      });

      if (typeof document !== 'undefined' && document.fonts?.ready) {
        void document.fonts.ready.then(() => {
          if (!disposed) {
            monaco.editor.remeasureFonts();
            editor.layout();
          }
        });
      }

      const resizeObserver = new ResizeObserver(() => {
        editor.layout();
      });
      resizeObserver.observe(el);

      cleanupFns = () => {
        window.cancelAnimationFrame(rafId);
        resizeObserver.disconnect();
        unsubMetrics();
        sub.dispose();
        completion?.dispose();
        editor.dispose();
        editorRef.current = null;
        if (!modelUri && model && !model.isDisposed()) {
          model.dispose();
        }
      };
    });

    return () => {
      disposed = true;
      cleanupFns?.();
    };
  }, [modelUri]);

  useEffect(() => {
    const monaco = monacoRef.current ?? getLoadedMonaco();
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!monaco || !editor || !model) {
      return;
    }
    if (model.getLanguageId() !== language) {
      monaco.editor.setModelLanguage(model, language);
    }
  }, [language]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) {
      return;
    }
    const next = resolveMonacoMetrics(userFontSizePx);
    editor.updateOptions({
      readOnly,
      fontFamily: next.fontFamily,
      fontSize: next.fontSize,
      lineHeight: next.lineHeight,
    });
    editor.layout();
  }, [readOnly, userFontSizePx]);

  useEffect(() => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!model) {
      return;
    }
    if (model.getValue() !== value) {
      suppressChangeRef.current = true;
      model.setValue(value);
      suppressChangeRef.current = false;
    }
  }, [value]);

  useEffect(() => {
    const editor = editorRef.current;
    if (editor && matchRef.current && !revealMatch) {
      const position = editor.getPosition();
      if (position) editor.setPosition(position);
    }
    matchRef.current = revealMatch;
    if (editor) revealMatchRange(editor, revealMatch);
  }, [value, revealMatch]);

  useEffect(() => {
    const monaco = monacoRef.current ?? getLoadedMonaco();
    const model = editorRef.current?.getModel();
    if (!monaco || !model) {
      return;
    }
    const monacoMarkers: MonacoNs.editor.IMarkerData[] = (markers ?? []).map((m) => ({
      startLineNumber: Math.max(1, m.line),
      endLineNumber: Math.max(1, m.line),
      startColumn: 1,
      endColumn: model.getLineMaxColumn(Math.max(1, Math.min(m.line, model.getLineCount()))),
      message: m.message,
      severity:
        m.severity === 'error'
          ? monaco.MarkerSeverity.Error
          : m.severity === 'warning'
            ? monaco.MarkerSeverity.Warning
            : monaco.MarkerSeverity.Info,
    }));
    monaco.editor.setModelMarkers(model, 'desktop-tools-validation', monacoMarkers);
  }, [markers]);

  return (
    <div
      ref={containerRef}
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
      className={cn(
        'w-full overflow-hidden rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-surface)]',
        className,
      )}
    />
  );
}
