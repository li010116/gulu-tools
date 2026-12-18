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
} from '@/modules/clipboard';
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
});
