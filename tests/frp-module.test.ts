import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { LogLevelBadge, LogStream } from '@/components/logs';
import { ToastProvider } from '@/components/ui/toast';
import { findLabComponentById } from '@/devtools/component-lab';
import { applyI18nLanguage, initI18n } from '@/i18n';
import {
  ensureFrpModuleSettingsRegistered,
  FrpPage,
  readFrpModuleSettings,
  useFrpStore,
} from '@/modules/frp';
import { buildFrpCommands } from '@/modules/frp/commands/registerFrpCommands';
import { CommittedInput } from '@/modules/frp/components/CommittedInput';
import { resolveEffectiveMirrorUrl } from '@/modules/frp/types/frpTypes';
import { getRegisteredModuleContributions } from '@/modules/settings';

describe('FRP Manager Module (TASK-017)', () => {
  it('registers FRP module settings with sanitized validation bounds', () => {
    ensureFrpModuleSettingsRegistered();
    const contributions = getRegisteredModuleContributions();
    const frpContribution = contributions.find((c) => c.moduleId === 'frp');
    expect(frpContribution).toBeDefined();
    expect(frpContribution?.implemented).toBe(true);

    const parsed = readFrpModuleSettings({
      frp: {
        defaultTab: 'invalid-tab',
        defaultFormat: 'yaml',
        editorFontSizePx: 99,
        maxHistoryBackups: 1,
        includePrereleases: true,
        binariesDir: ' D:\\Tools\\frp ',
        mirrorPreset: 'ghproxy',
        proxyMode: 'custom',
        customProxyUrl: ' http://127.0.0.1:7890 ',
      },
    });
    expect(parsed.defaultTab).toBe('overview');
    expect(parsed.defaultFormat).toBe('yaml');
    expect(parsed.editorFontSizePx).toBe(24);
    expect(parsed.maxHistoryBackups).toBe(3);
    expect(parsed.includePrereleases).toBe(true);
    expect(parsed.binariesDir).toBe('D:\\Tools\\frp');
    expect(parsed.mirrorPreset).toBe('ghproxy');
    expect(parsed.proxyMode).toBe('custom');
    expect(parsed.customProxyUrl).toBe('http://127.0.0.1:7890');
    expect(resolveEffectiveMirrorUrl(parsed)).toBe('https://gh-proxy.com/');
  });

  it('registers implemented FRP commands cleanly', () => {
    const cmds = buildFrpCommands(() => {});
    const ids = cmds.map((c) => c.id);
    expect(ids).toContain('frp.open');
    expect(ids).toContain('frp.createProfile');
    expect(ids).toContain('frp.validateConfig');
    expect(ids).toContain('frp.diagnoseProfile');
    expect(cmds.every((c) => c.implemented)).toBe(true);
  });

  it('registers ConfigEditor and LogStream in Component Lab registry', () => {
    expect(findLabComponentById('monaco-config-editor')).toBeDefined();
    expect(findLabComponentById('virtual-log-stream')).toBeDefined();
  });

  it('renders FrpPage and LogStream cleanly with i18n without throwing', async () => {
    const i18n = initI18n();
    await applyI18nLanguage('zh-CN', ['common', 'frp']);
    useFrpStore.setState({
      activeTab: 'overview',
      profiles: [],
      servers: [],
      versions: [],
      runtimes: [],
    });

    const pageHtml = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(
          MemoryRouter,
          undefined,
          createElement(ToastProvider, undefined, createElement(FrpPage)),
        ),
      ),
    );
    expect(pageHtml).toContain('FRP');

    const logHtml = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(LogStream, {
          entries: [
            {
              id: 1,
              tsMs: 1_765_780_000_000,
              level: 'error',
              source: 'frpc_stdout',
              tag: 'ssh',
              message: 'login failed',
              hintLabel: 'Token Mismatch',
            },
          ],
        }),
      ),
    );
    expect(logHtml).toContain('login failed');

    const badgeHtml = renderToStaticMarkup(createElement(LogLevelBadge, { level: 'warn' }));
    expect(badgeHtml).toContain('WRN');

    const committedHtml = renderToStaticMarkup(
      createElement(CommittedInput, {
        value: '默认节点',
        entityKey: 'prof_1',
        onCommit: () => {},
      }),
    );
    expect(committedHtml).toContain('默认节点');
  });
});
