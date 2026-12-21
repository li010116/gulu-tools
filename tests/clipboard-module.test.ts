import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { initI18n } from '@/i18n';
import {
  buildClipboardCommands,
  ClipboardPage,
  clipboardService,
  DEFAULT_CLIPBOARD_SETTINGS,
  ensureClipboardModuleSettingsRegistered,
  QuickPasteWindowPage,
  useClipboardStore,
} from '@/modules/clipboard';
import {
  extractSafeColorValue,
  isSafeHttpUrl,
  sanitizeHtmlForStaticPreview,
} from '@/modules/clipboard/types/clipboardTypes';
import { joinSelectedTokens, splitTextToTokens } from '@/modules/clipboard/utils/textSplitter';
import { ConsentOnboardingCard } from '@/modules/clipboard/components/ConsentOnboardingCard';
import { getRegisteredModuleContributions } from '@/modules/settings';

describe('clipboard module integration', () => {
  it('registers clipboard module settings and commands cleanly', () => {
    ensureClipboardModuleSettingsRegistered();
    const contributions = getRegisteredModuleContributions();
    const clipMod = contributions.find((c) => c.moduleId === 'clipboard');
    expect(clipMod).toBeDefined();
    expect(clipMod?.implemented).toBe(true);
    expect(clipMod?.settings.length).toBeGreaterThanOrEqual(8);

    const cmds = buildClipboardCommands(() => {});
    expect(cmds.some((c) => c.id === 'clipboard.openOverlay' && c.implemented)).toBe(true);
    expect(cmds.some((c) => c.id === 'clipboard.togglePrivacy' && c.implemented)).toBe(true);
  });

  it('defaults clipboard history recording to disabled until explicit user consent', async () => {
    expect(DEFAULT_CLIPBOARD_SETTINGS.consentAccepted).toBe(false);
    expect(DEFAULT_CLIPBOARD_SETTINGS.historyEnabled).toBe(false);

    const status = await clipboardService.getStatus();
    expect(status.monitorState).toBe('disabled');
    expect(status.consentAccepted).toBe(false);

    const list = await clipboardService.listItems({ scope: 'all' });
    expect(list.items).toHaveLength(0);
  });

  it('renders ClipboardPage, ConsentOnboardingCard and QuickPasteWindowPage safely in SSR / non-Tauri preview', async () => {
    const i18n = await initI18n();
    await i18n.changeLanguage('zh-CN');
    await i18n.loadNamespaces('clipboard');

    const pageHtml = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          MemoryRouter,
          { initialEntries: ['/clipboard'] },
          createElement(ToastProvider, null, createElement(ClipboardPage)),
        ),
      ),
    );
    expect(pageHtml).toContain('clipboard-page');
    expect(pageHtml).toContain('moduleTitle');

    const consentHtml = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(ConsentOnboardingCard, {
          busy: false,
          onEnable: () => {},
          onKeepDisabled: () => {},
        }),
      ),
    );
    expect(consentHtml).toContain('clipboard-consent-card');
    expect(consentHtml).toContain('consent.title');

    const quickHtml = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          MemoryRouter,
          { initialEntries: ['/quick-paste'] },
          createElement(ToastProvider, null, createElement(QuickPasteWindowPage)),
        ),
      ),
    );
    expect(quickHtml).toContain('quick-paste-window');
  });

  it('sanitizes HTML previews and validates URL and color tokens safely', () => {
    const cleaned = sanitizeHtmlForStaticPreview(
      '<div onclick="alert(1)" onerror=evil()><style>body{display:none}</style><script>x()</script><img src="https://evil.example/a.png" srcset="https://evil.example/b.png"><a href="javascript:alert(1)">ok</a></div>',
    );
    expect(cleaned).not.toContain('<script');
    expect(cleaned).not.toContain('<style');
    expect(cleaned).not.toContain('onclick');
    expect(cleaned).not.toContain('onerror');
    expect(cleaned).not.toContain('srcset');
    expect(cleaned).not.toContain('javascript:');

    expect(isSafeHttpUrl('https://example.com/docs')).toBe(true);
    expect(isSafeHttpUrl('http://127.0.0.1:8080')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('file:///C:/Windows/System32')).toBe(false);

    expect(extractSafeColorValue('#2563EB')).toBe('#2563EB');
    expect(extractSafeColorValue('rgba(16, 185, 129, 0.5)')).toBe('rgba(16, 185, 129, 0.5)');
    expect(extractSafeColorValue('#fff; background:url(x)')).toBeNull();
  });

  it('applies pushed clipboard event status immediately without redundant fetches', async () => {
    const pushedStatus = {
      ...useClipboardStore.getState().status,
      monitorState: 'paused' as const,
      activeItems: 42,
    };
    await useClipboardStore.getState().handleChangedEvent({
      reason: 'paused',
      itemId: null,
      status: pushedStatus,
    });
    expect(useClipboardStore.getState().status.monitorState).toBe('paused');
    expect(useClipboardStore.getState().status.activeItems).toBe(42);
  });

  it('splits mixed text into selectable tokens across modes and guards invalid regex', () => {
    const smart = splitTextToTokens('生成一份 gzh-design 草稿，导出 HTML。', {
      mode: 'smart',
      locale: 'zh-CN',
      ignoreWhitespace: true,
      ignorePunctuation: true,
    });
    expect(smart.invalidRegex).toBe(false);
    expect(smart.tokens.some((t) => t.text === 'gzh')).toBe(true);
    expect(smart.tokens.some((t) => t.text === 'HTML')).toBe(true);
    expect(smart.tokens.some((t) => t.text === '，')).toBe(false);

    const byDelim = splitTextToTokens('alpha, beta, gamma', {
      mode: 'delimiter',
      delimiter: ',',
      ignoreWhitespace: true,
    });
    expect(byDelim.tokens.map((t) => t.text)).toEqual(['alpha', 'beta', 'gamma']);
    expect(joinSelectedTokens(byDelim.tokens, new Set([0, 2]), ' | ')).toBe('alpha | gamma');

    const badRegex = splitTextToTokens('a,b', {
      mode: 'regex',
      regexPattern: '[unclosed',
    });
    expect(badRegex.invalidRegex).toBe(true);
    expect(badRegex.tokens).toHaveLength(0);
  });
});
