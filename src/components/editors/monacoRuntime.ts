import type * as MonacoNs from 'monaco-editor';
import {
  DEFAULT_DENSITY_MODE,
  parseDensityMode,
  registerDensityAdapter,
  resolveReservedDensityAdapters,
  type DensityMode,
} from '@/design-system/density';
import { registerThemeAdapter, resolveReservedAdapterThemes } from '@/design-system/themes';
import { registerLocaleAdapter } from '@/i18n/adapters';

export type MonacoModule = typeof MonacoNs;

export interface MonacoMetrics {
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly fontFamily: string;
}

const FALLBACK_MONO_FONT = "Consolas, 'Courier New', monospace";

let initialized = false;
let monacoPromise: Promise<MonacoModule> | null = null;
let loadedMonaco: MonacoModule | null = null;
let currentMonacoTheme: 'desktop-tools-light' | 'desktop-tools-dark' | 'hc-light' | 'hc-black' =
  'desktop-tools-light';
let currentDensityMode: DensityMode = DEFAULT_DENSITY_MODE;

const metricsListeners = new Set<() => void>();

function toHexColor(cssValue: string, fallback: string): string {
  if (typeof document === 'undefined') {
    return fallback;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return fallback;
  }
  ctx.fillStyle = fallback;
  ctx.fillStyle = cssValue;
  ctx.fillRect(0, 0, 1, 1);
  const data = ctx.getImageData(0, 0, 1, 1).data;
  const r = (data[0] ?? 0).toString(16).padStart(2, '0');
  const g = (data[1] ?? 0).toString(16).padStart(2, '0');
  const b = (data[2] ?? 0).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`;
}

function readVarHex(name: string, fallback: string): string {
  if (typeof document === 'undefined') {
    return fallback;
  }
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return raw ? toHexColor(raw, fallback) : fallback;
}

export function getMonacoFontFamily(): string {
  if (typeof document === 'undefined' || !document.documentElement) {
    return FALLBACK_MONO_FONT;
  }
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--dt-font-mono').trim();
  if (!raw || raw.includes('var(')) {
    return FALLBACK_MONO_FONT;
  }
  return raw;
}

export function resolveMonacoMetrics(userFontSizePx?: number): MonacoMetrics {
  const mapped = resolveReservedDensityAdapters(currentDensityMode, {
    monacoUserFontSizePx: userFontSizePx,
  });
  return {
    fontSize: mapped.monacoEditor.fontSizePx,
    lineHeight: mapped.monacoEditor.lineHeightPx,
    fontFamily: getMonacoFontFamily(),
  };
}

function syncInitialDocumentState(): void {
  if (typeof document === 'undefined' || !document.documentElement) {
    return;
  }
  const root = document.documentElement;
  const isDark = root.dataset.theme === 'dark' || root.classList.contains('dark');
  const contrast = root.dataset.contrast === 'high' ? 'high' : 'normal';
  currentMonacoTheme = resolveReservedAdapterThemes(
    isDark ? 'dark' : 'light',
    contrast,
  ).monacoTheme;
  currentDensityMode = parseDensityMode(root.dataset.density);
}

function defineTokenThemes(monaco: MonacoModule): void {
  const isDark =
    typeof document !== 'undefined' &&
    (document.documentElement.dataset.theme === 'dark' ||
      document.documentElement.classList.contains('dark'));
  const bg = readVarHex('--dt-bg-surface', isDark ? '#11141a' : '#ffffff');
  const bgSubtle = readVarHex('--dt-bg-subtle', isDark ? '#171b23' : '#f5f7fa');
  const fg = readVarHex('--dt-text-primary', isDark ? '#e6ebf2' : '#181e29');
  const muted = readVarHex('--dt-text-muted', isDark ? '#8b95a5' : '#647084');
  const accent = readVarHex('--dt-brand-primary', '#2563eb');
  const border = readVarHex('--dt-border-subtle', isDark ? '#272c36' : '#e2e6ed');

  const definition: MonacoNs.editor.IStandaloneThemeData = {
    base: isDark ? 'vs-dark' : 'vs',
    inherit: true,
    rules: [
      { token: 'comment', foreground: muted.replace('#', '') },
      { token: 'keyword', foreground: accent.replace('#', '') },
    ],
    colors: {
      'editor.background': bg,
      'editor.foreground': fg,
      'editorLineNumber.foreground': muted,
      'editorLineNumber.activeForeground': fg,
      'editor.lineHighlightBackground': bgSubtle,
      'editorGutter.background': bg,
      'editorWidget.background': bgSubtle,
      'editorWidget.border': border,
    },
  };

  monaco.editor.defineTheme('desktop-tools-light', {
    ...definition,
    base: 'vs',
  });
  monaco.editor.defineTheme('desktop-tools-dark', {
    ...definition,
    base: 'vs-dark',
  });
}

function registerCustomLanguages(monaco: MonacoModule): void {
  if (!monaco.languages.getLanguages().some((l) => l.id === 'toml')) {
    monaco.languages.register({ id: 'toml', extensions: ['.toml'] });
    monaco.languages.setLanguageConfiguration('toml', {
      comments: { lineComment: '#' },
      brackets: [
        ['{', '}'],
        ['[', ']'],
      ],
      autoClosingPairs: [
        { open: '{', close: '}' },
        { open: '[', close: ']' },
        { open: '"', close: '"' },
        { open: "'", close: "'" },
      ],
    });
    monaco.languages.setMonarchTokensProvider('toml', {
      tokenizer: {
        root: [
          [/#.*$/, 'comment'],
          [/\[\[[^\]]+\]\]/, 'type.identifier'],
          [/\[[^\]]+\]/, 'type.identifier'],
          [/^\s*[A-Za-z0-9_.-]+(?=\s*=)/, 'attribute.name'],
          [/\b(true|false)\b/, 'keyword'],
          [/\b\d+(\.\d+)?\b/, 'number'],
          [/"""/, 'string', '@multiString'],
          [/"([^"\\]|\\.)*"/, 'string'],
          [/'[^']*'/, 'string'],
          [/[=,.{}[\]]/, 'delimiter'],
        ],
        multiString: [
          [/"""/, 'string', '@pop'],
          [/./, 'string'],
        ],
      },
    });
  }

  if (!monaco.languages.getLanguages().some((l) => l.id === 'yaml')) {
    monaco.languages.register({ id: 'yaml', extensions: ['.yaml', '.yml'] });
    monaco.languages.setMonarchTokensProvider('yaml', {
      tokenizer: {
        root: [
          [/#.*$/, 'comment'],
          [/^\s*-?\s*[A-Za-z0-9_.-]+(?=\s*:)/, 'attribute.name'],
          [/\b(true|false|null|yes|no)\b/, 'keyword'],
          [/\b\d+(\.\d+)?\b/, 'number'],
          [/"([^"\\]|\\.)*"/, 'string'],
          [/'[^']*'/, 'string'],
        ],
      },
    });
  }

  if (!monaco.languages.getLanguages().some((l) => l.id === 'ini')) {
    monaco.languages.register({ id: 'ini', extensions: ['.ini'] });
    monaco.languages.setMonarchTokensProvider('ini', {
      tokenizer: {
        root: [
          [/[;#].*$/, 'comment'],
          [/\[[^\]]+\]/, 'type.identifier'],
          [/^\s*[A-Za-z0-9_.-]+(?=\s*=)/, 'attribute.name'],
          [/\b(true|false)\b/, 'keyword'],
          [/\b\d+\b/, 'number'],
          [/"([^"\\]|\\.)*"/, 'string'],
        ],
      },
    });
  }
}

export async function ensureMonacoEnvironmentInitialized(): Promise<MonacoModule> {
  syncInitialDocumentState();
  if (loadedMonaco && initialized) {
    return loadedMonaco;
  }
  if (!monacoPromise) {
    monacoPromise = (async () => {
      const [monaco, editorWorkerMod, jsonWorkerMod, scriptWorkerMod, htmlWorkerMod] =
        await Promise.all([
          import('monaco-editor'),
          import('monaco-editor/editor/editor.worker?worker'),
          import('monaco-editor/language/json/json.worker?worker'),
          import('monaco-editor/language/typescript/ts.worker?worker'),
          import('monaco-editor/language/html/html.worker?worker'),
        ]);
      const EditorWorker = editorWorkerMod.default;
      const JsonWorker = jsonWorkerMod.default;
      const ScriptWorker = scriptWorkerMod.default;
      const HtmlWorker = htmlWorkerMod.default;
      loadedMonaco = monaco;

      if (!initialized) {
        initialized = true;
        const globalScope = globalThis as unknown as {
          MonacoEnvironment?: { getWorker: (_moduleId: string, label: string) => Worker };
        };
        globalScope.MonacoEnvironment = {
          getWorker(_moduleId: string, label: string) {
            if (label === 'javascript' || label === 'typescript') return new ScriptWorker();
            if (label === 'html') return new HtmlWorker();
            if (label === 'json') {
              return new JsonWorker();
            }
            return new EditorWorker();
          },
        };

        syncInitialDocumentState();
        registerCustomLanguages(monaco);
        defineTokenThemes(monaco);
        monaco.editor.setTheme(currentMonacoTheme);

        registerThemeAdapter({
          id: 'monaco-editor',
          onThemeChange: (snap) => {
            defineTokenThemes(monaco);
            const mapped = resolveReservedAdapterThemes(snap.resolvedTheme, snap.contrast);
            currentMonacoTheme = mapped.monacoTheme;
            monaco.editor.setTheme(mapped.monacoTheme);
            for (const listener of metricsListeners) {
              listener();
            }
          },
        });

        registerDensityAdapter({
          id: 'monaco-editor',
          onDensityChange: (snap) => {
            currentDensityMode = snap.mode;
            for (const listener of metricsListeners) {
              listener();
            }
          },
        });

        registerLocaleAdapter({
          id: 'monaco-editor',
          strategy: 'scoped-reinit',
          onLocaleChange: () => {
            // Monaco language labels follow scoped reinit when explicitly needed; custom tokenizers require no reinit.
          },
        });
      }

      return monaco;
    })();
  }
  return monacoPromise;
}

export function getLoadedMonaco(): MonacoModule | null {
  return loadedMonaco;
}

export function getMonacoTheme(): string {
  return currentMonacoTheme;
}

export function subscribeMonacoMetrics(listener: () => void): () => void {
  metricsListeners.add(listener);
  listener();
  return () => {
    metricsListeners.delete(listener);
  };
}
