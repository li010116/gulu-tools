import type { WindowKind } from '@/shared/ipc';

export interface WindowDescriptorSpec {
  readonly kind: WindowKind;
  readonly singleInstance: boolean;
  readonly persistsBounds: boolean;
  readonly defaultWidth: number;
  readonly defaultHeight: number;
}

export const WINDOW_KIND_SPECS: Record<WindowKind, WindowDescriptorSpec> = {
  main: {
    kind: 'main',
    singleInstance: true,
    persistsBounds: true,
    defaultWidth: 1280,
    defaultHeight: 800,
  },
  utility: {
    kind: 'utility',
    singleInstance: false,
    persistsBounds: true,
    defaultWidth: 920,
    defaultHeight: 640,
  },
  launcher: {
    kind: 'launcher',
    singleInstance: true,
    persistsBounds: false,
    defaultWidth: 680,
    defaultHeight: 440,
  },
  clipboard: {
    kind: 'clipboard',
    singleInstance: true,
    persistsBounds: false,
    defaultWidth: 480,
    defaultHeight: 620,
  },
  'capture-overlay': {
    kind: 'capture-overlay',
    singleInstance: true,
    persistsBounds: false,
    defaultWidth: 960,
    defaultHeight: 640,
  },
  'recording-control': {
    kind: 'recording-control',
    singleInstance: true,
    persistsBounds: false,
    defaultWidth: 420,
    defaultHeight: 120,
  },
  'floating-monitor': {
    kind: 'floating-monitor',
    singleInstance: true,
    persistsBounds: true,
    defaultWidth: 320,
    defaultHeight: 148,
  },
  preview: {
    kind: 'preview',
    singleInstance: false,
    persistsBounds: true,
    defaultWidth: 760,
    defaultHeight: 560,
  },
  developer: {
    kind: 'developer',
    singleInstance: false,
    persistsBounds: true,
    defaultWidth: 960,
    defaultHeight: 680,
  },
};

export function validateInternalWindowRoute(route: string): string | null {
  const trimmed = route.trim();
  const lower = trimmed.toLowerCase();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    lower.includes('http:') ||
    lower.includes('https:') ||
    lower.includes('javascript:') ||
    lower.includes('data:') ||
    trimmed.length > 256
  ) {
    return null;
  }
  return trimmed;
}
