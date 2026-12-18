import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it } from 'vitest';
import {
  EmptyState,
  KeyValueList,
  List,
  ListItem,
  MetricCard,
  NoResults,
  PropertyList,
  Tag,
} from '@/components/data-display';
import { ShortcutLabel } from '@/components/desktop';
import {
  Banner,
  CircularProgress,
  ErrorState,
  InlineMessage,
  LoadingState,
  RetryPanel,
} from '@/components/feedback';
import { ExternalLink } from '@/components/ui/external-link';
import { Panel, Section } from '@/components/ui/panel';
import { ColorSwatch, RequiredIndicator, VisuallyHidden } from '@/components/ui/primitives-extras';
import { ResizablePanel, SplitPane, SplitPaneHandle } from '@/components/ui/resizable';
import { Stepper } from '@/components/ui/stepper';
import { i18n } from '@/i18n';
import { AppError } from '@/shared/errors';

const ROOT = resolve(import.meta.dirname, '..');

function renderWithI18n(node: React.ReactElement): string {
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, node));
}

describe('TASK-007 Public UI Component System', () => {
  it('keeps Monaco line positions and theme styles usable under the packaged Tauri CSP', () => {
    // Tauri adds a style-src nonce for inline style blocks, blocking Monaco's dynamic styles.
    const entry = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
    expect(entry).not.toMatch(/<style\b/i);
  });

  it('maintains authentic @coss and @devl files without ts-nocheck or duplicate toast containers', () => {
    const devlFiles = [
      'src/components/devl/split-button.tsx',
      'src/components/devl/status-pill.tsx',
      'src/components/devl/overflow-breadcrumb.tsx',
      'src/components/devl/colour-field.tsx',
    ];

    for (const rel of devlFiles) {
      const content = readFileSync(resolve(ROOT, rel), 'utf8');
      expect(content).toContain('@source Devl Official Component');
      expect(content).not.toContain('@ts-nocheck');
    }

    expect(existsSync(resolve(ROOT, 'src/components/devl/toast-deck.tsx'))).toBe(false);

    const appProviders = readFileSync(resolve(ROOT, 'src/app/providers/AppProviders.tsx'), 'utf8');
    expect(appProviders).toContain('<ToastProvider>');
    expect(appProviders).toContain('<AnchoredToastProvider>');
  });

  it('enforces DangerDialog safe focus and ExternalLink rel attributes in component source', () => {
    const confirmDialogSrc = readFileSync(
      resolve(ROOT, 'src/components/ui/confirm-dialog.tsx'),
      'utf8',
    );
    expect(confirmDialogSrc).toContain('AlertDialog');
    expect(confirmDialogSrc).toContain("const danger = variant === 'danger'");
    expect(confirmDialogSrc).toContain('initialFocus={danger ? cancelRef : undefined}');

    const externalHtml = renderWithI18n(
      createElement(ExternalLink, { href: 'https://coss.com/ui' }, 'coss ui'),
    );
    expect(externalHtml).toContain('target="_blank"');
    expect(externalHtml).toContain('rel="noopener noreferrer"');
  });

  it('renders Data Display, Desktop, Container, and Feedback components with accessible semantics', () => {
    expect(typeof SplitPane).toBe('function');
    expect(typeof ResizablePanel).toBe('function');
    expect(typeof SplitPaneHandle).toBe('function');
    expect(PropertyList).toBe(KeyValueList);

    const kbdHtml = renderWithI18n(createElement(ShortcutLabel, { keys: 'Ctrl+Shift+P' }));
    expect(kbdHtml).toContain('<kbd');
    expect(kbdHtml).toContain('Ctrl');
    expect(kbdHtml).toContain('Shift');
    expect(kbdHtml).toContain('P');

    const panelHtml = renderWithI18n(
      createElement(
        Panel,
        { title: 'Workbench' },
        createElement(Section, { title: 'Details' }, 'Body'),
      ),
    );
    expect(panelHtml).toContain('data-slot="panel"');
    expect(panelHtml).toContain('data-slot="section"');

    const stepperHtml = renderWithI18n(
      createElement(Stepper, {
        current: 1,
        steps: [
          { id: '1', label: 'One' },
          { id: '2', label: 'Two' },
        ],
      }),
    );
    expect(stepperHtml).toContain('aria-current="step"');

    const metricHtml = renderWithI18n(
      createElement(MetricCard, {
        label: 'Tokens',
        value: '42',
        delta: '+2',
        trend: 'up',
      }),
    );
    expect(metricHtml).toContain('dt-tabular');
    expect(metricHtml).toContain('+2');

    const tagHtml = renderWithI18n(
      createElement(Tag, { variant: 'info', onRemove: () => undefined }, 'Win11'),
    );
    expect(tagHtml).toContain('type="button"');
    expect(tagHtml).toContain('Win11');

    const listHtml = renderWithI18n(
      createElement(List, null, createElement(ListItem, { selected: true }, 'Item A')),
    );
    expect(listHtml).toContain('aria-selected="true"');

    const emptyHtml = renderWithI18n(createElement(EmptyState));
    const noResultsHtml = renderWithI18n(createElement(NoResults, { onReset: () => undefined }));
    expect(emptyHtml).toContain('data-slot="empty-state"');
    expect(noResultsHtml).toContain('data-slot="no-results"');
  });

  it('formats structured AppError in ErrorState and renders Feedback/Helper primitives', () => {
    const err = new AppError({
      code: 'PERMISSION_DENIED',
      messageKey: 'errors:codes.PERMISSION_DENIED',
      requestId: 'req-42',
    });

    const errHtml = renderWithI18n(
      createElement(ErrorState, { error: err, onRetry: () => undefined }),
    );
    expect(errHtml).toContain('role="alert"');
    expect(errHtml).toContain('PERMISSION_DENIED');
    expect(errHtml).toContain('#req-42');

    const retryHtml = renderWithI18n(
      createElement(RetryPanel, { error: err, onRetry: () => undefined }),
    );
    expect(retryHtml).toContain('data-slot="retry-panel"');

    const loadingHtml = renderWithI18n(createElement(LoadingState, { onCancel: () => undefined }));
    expect(loadingHtml).toContain('aria-busy="true"');

    const bannerHtml = renderWithI18n(
      createElement(Banner, { variant: 'warning', title: 'Notice', onDismiss: () => undefined }),
    );
    expect(bannerHtml).toContain('role="alert"');

    const progressHtml = renderWithI18n(
      createElement(CircularProgress, { value: 75, showValue: true }),
    );
    expect(progressHtml).toContain('aria-valuenow="75"');
    expect(progressHtml).toContain('75%');

    const inlineHtml = renderWithI18n(createElement(InlineMessage, { variant: 'success' }, 'OK'));
    expect(inlineHtml).toContain('role="status"');

    const extrasHtml = renderWithI18n(
      createElement(
        'div',
        null,
        createElement(RequiredIndicator),
        createElement(VisuallyHidden, null, 'Hidden'),
        createElement(ColorSwatch, { color: 'var(--primary)', label: 'Primary' }),
      ),
    );
    expect(extrasHtml).toContain('sr-only');
    expect(extrasHtml).toContain('Primary');
    expect(extrasHtml).toContain('var(--primary)');
  });
});
