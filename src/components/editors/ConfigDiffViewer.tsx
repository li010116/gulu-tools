import { useEffect, useRef, type ReactElement } from 'react';
import type * as MonacoNs from 'monaco-editor';
import { cn } from '@/shared/utils';
import type { CodeEditorLanguage } from './CodeEditor';
import {
  ensureMonacoEnvironmentInitialized,
  getLoadedMonaco,
  getMonacoTheme,
  resolveMonacoMetrics,
  subscribeMonacoMetrics,
  type MonacoModule,
} from './monacoRuntime';

export interface ConfigDiffViewerProps {
  readonly original: string;
  readonly modified: string;
  readonly language?: CodeEditorLanguage;
  readonly height?: string | number;
  readonly renderSideBySide?: boolean;
  readonly ignoreTrimWhitespace?: boolean;
  readonly userFontSizePx?: number;
  readonly className?: string;
}

export function ConfigDiffViewer({
  original,
  modified,
  language = 'toml',
  height = 360,
  renderSideBySide = true,
  ignoreTrimWhitespace = true,
  userFontSizePx,
  className,
}: ConfigDiffViewerProps): ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const monacoRef = useRef<MonacoModule | null>(null);
  const diffEditorRef = useRef<MonacoNs.editor.IStandaloneDiffEditor | null>(null);
  const latestPropsRef = useRef({ original, modified, language, renderSideBySide, userFontSizePx });

  useEffect(() => {
    latestPropsRef.current = { original, modified, language, renderSideBySide, userFontSizePx };
  }, [original, modified, language, renderSideBySide, userFontSizePx]);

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
      const origModel = monaco.editor.createModel(current.original, current.language);
      const modModel = monaco.editor.createModel(current.modified, current.language);

      const initialMetrics = resolveMonacoMetrics(current.userFontSizePx);
      const diffEditor = monaco.editor.createDiffEditor(el, {
        readOnly: true,
        ignoreTrimWhitespace,
        theme: getMonacoTheme(),
        renderSideBySide: current.renderSideBySide,
        fontFamily: initialMetrics.fontFamily,
        fontSize: initialMetrics.fontSize,
        lineHeight: initialMetrics.lineHeight,
        minimap: { enabled: false },
        automaticLayout: false,
        scrollBeyondLastLine: false,
      });
      diffEditor.setModel({ original: origModel, modified: modModel });
      diffEditorRef.current = diffEditor;
      monaco.editor.setTheme(getMonacoTheme());

      // Monaco's diff root can retain its old inline size after a split pane expands.
      const layout = () => {
        diffEditor.layout({ width: el.clientWidth, height: el.clientHeight });
      };
      const unsubMetrics = subscribeMonacoMetrics(() => {
        const next = resolveMonacoMetrics(latestPropsRef.current.userFontSizePx);
        diffEditor.updateOptions({
          fontFamily: next.fontFamily,
          fontSize: next.fontSize,
          lineHeight: next.lineHeight,
        });
        monaco.editor.remeasureFonts();
        layout();
      });

      const rafId = window.requestAnimationFrame(() => {
        if (!disposed) {
          monaco.editor.remeasureFonts();
          layout();
        }
      });

      const resizeObserver = new ResizeObserver(layout);
      resizeObserver.observe(el);

      cleanupFns = () => {
        window.cancelAnimationFrame(rafId);
        resizeObserver.disconnect();
        unsubMetrics();
        // Release the gutter menu before Monaco disposes its context key service.
        diffEditor.updateOptions({ renderGutterMenu: false });
        diffEditor.dispose();
        diffEditorRef.current = null;
        origModel.dispose();
        modModel.dispose();
      };
    });

    return () => {
      disposed = true;
      cleanupFns?.();
    };
  }, [ignoreTrimWhitespace]);

  useEffect(() => {
    const monaco = monacoRef.current ?? getLoadedMonaco();
    const model = diffEditorRef.current?.getModel();
    if (!monaco || !model) {
      return;
    }
    if (model.original.getValue() !== original) {
      model.original.setValue(original);
    }
    if (model.modified.getValue() !== modified) {
      model.modified.setValue(modified);
    }
    if (model.original.getLanguageId() !== language) {
      monaco.editor.setModelLanguage(model.original, language);
      monaco.editor.setModelLanguage(model.modified, language);
    }
  }, [original, modified, language]);

  useEffect(() => {
    diffEditorRef.current?.updateOptions({ renderSideBySide });
  }, [renderSideBySide]);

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
