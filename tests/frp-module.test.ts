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
import { SecretField } from '@/modules/frp/components/SecretField';
import { resolveEffectiveMirrorUrl } from '@/modules/frp/types/frpTypes';
import { parseFrpPort } from '@/modules/frp/utils/frpFormatters';
import {
  buildTunnelPublicEndpoint,
  generateRandomSecret,
  resolveUnifiedInstanceStatus,
} from '@/modules/frp/utils/frpStatus';
import { getRegisteredModuleContributions } from '@/modules/settings';
import type { FrpcProfileDto, ProfileRuntimeStateDto, ProxyConfigDto } from '@/shared/ipc';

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

  it('parses FRP port inputs strictly without snapping empty values back to defaults', () => {
    expect(parseFrpPort('')).toBeNull();
    expect(parseFrpPort('   ')).toBeNull();
    expect(parseFrpPort('0')).toBeNull();
    expect(parseFrpPort('65536')).toBeNull();
    expect(parseFrpPort('-1')).toBeNull();
    expect(parseFrpPort('12.5')).toBeNull();
    expect(parseFrpPort('7')).toBe(7);
    expect(parseFrpPort('7000')).toBe(7000);
    expect(parseFrpPort('65535')).toBe(65535);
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

    const secretHtml = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(SecretField, {
          value: 'cred_demo',
          credentials: [
            {
              id: 'cred_demo',
              label: 'Demo Token',
              kind: 'authToken',
              backend: 'windowsCredentialManager',
              targetName: 'DesktopTools/frp/cred_demo',
              hasSecret: true,
              createdAtMs: 1,
              updatedAtMs: 1,
            },
          ],
          kind: 'authToken',
          defaultLabel: 'Demo Token',
          onChange: () => {},
          onSaveCredential: async () => ({
            id: 'cred_demo',
            label: 'Demo Token',
            kind: 'authToken' as const,
            backend: 'windowsCredentialManager' as const,
            targetName: 'DesktopTools/frp/cred_demo',
            hasSecret: true,
            createdAtMs: 1,
            updatedAtMs: 1,
          }),
        }),
      ),
    );
    expect(secretHtml).toContain('Demo Token');
    expect(secretHtml).not.toContain('cred_demo');
  });

  it('computes unified instance statuses and tunnel public endpoints accurately', () => {
    const baseProfile: FrpcProfileDto = {
      id: 'prof_1',
      name: 'Work Box',
      description: '',
      enabled: true,
      favorite: false,
      groupName: 'default',
      environment: 'dev',
      tags: [],
      serverId: 'srv_1',
      versionId: null,
      runMode: 'managedProcess',
      startupPolicy: 'manual',
      workDir: null,
      configFormat: 'toml',
      enableAdminApi: true,
      preferredAdminPort: null,
      includes: [],
      featureGates: {},
      metadatas: {},
      logPolicy: { level: 'info', maxDays: 7, disablePrintColor: true },
      reconnectPolicy: {
        loginFailExit: true,
        autoRestartOnCrash: true,
        maxRetries: 5,
        initialBackoffSecs: 3,
        maxBackoffSecs: 60,
        stabilityResetSecs: 180,
      },
      proxies: [],
      visitors: [],
      unknownFields: {},
      rawSourceOverride: null,
      hasUnrepresentableSource: false,
      pendingRestart: false,
      configRevision: 1,
      createdAtMs: 1,
      updatedAtMs: 1,
    };

    const baseRuntime: ProfileRuntimeStateDto = {
      profileId: 'prof_1',
      profileName: 'Work Box',
      processState: 'running',
      connectionState: 'connected',
      restartCount: 0,
      pendingRestart: false,
      proxies: [],
    };

    expect(resolveUnifiedInstanceStatus(baseProfile, baseRuntime)).toMatchObject({
      kind: 'connected',
      tone: 'success',
      isActive: true,
    });
    expect(
      resolveUnifiedInstanceStatus(baseProfile, {
        ...baseRuntime,
        connectionState: 'authenticationFailed',
      }),
    ).toMatchObject({ kind: 'authFailed', tone: 'error' });
    expect(
      resolveUnifiedInstanceStatus({ ...baseProfile, runMode: 'windowsService' }, undefined, {
        serviceId: 'prof_1',
        serviceName: 'DesktopToolsFrp_prof_1',
        installed: true,
        state: 'Running',
        startType: 'auto',
        serviceDir: 'C:\\ProgramData\\DesktopTools\\frp-services\\prof_1',
        accessDenied: false,
      }),
    ).toMatchObject({ kind: 'serviceRunning', tone: 'info', isActive: true });

    const baseProxy: ProxyConfigDto = {
      id: 'px_1',
      name: 'web',
      enabled: true,
      proxyType: 'https',
      localIp: '127.0.0.1',
      localPort: 3000,
      remotePort: null,
      customDomains: ['app.example.com'],
      subdomain: null,
      locations: [],
      httpUser: null,
      httpPasswordCredId: null,
      hostHeaderRewrite: null,
      requestHeaders: {},
      responseHeaders: {},
      routeByHttpUser: null,
      multiplexer: null,
      secretKeyCredId: null,
      allowUsers: [],
      useEncryption: false,
      useCompression: false,
      bandwidthLimit: null,
      bandwidthLimitMode: null,
      group: null,
      groupKeyCredId: null,
      proxyProtocolVersion: null,
      healthCheck: null,
      plugin: null,
      metadatas: {},
      annotations: {},
      unknownFields: {},
    };

    expect(buildTunnelPublicEndpoint(baseProxy, 'frp.example.com')).toMatchObject({
      localDisplay: '127.0.0.1:3000',
      remoteDisplay: 'app.example.com',
      copyText: 'https://app.example.com',
      openUrl: 'https://app.example.com',
      isPrivate: false,
    });

    expect(
      buildTunnelPublicEndpoint(
        { ...baseProxy, proxyType: 'tcp', customDomains: [], remotePort: 18080 },
        'frp.example.com',
      ),
    ).toMatchObject({
      remoteDisplay: 'frp.example.com:18080',
      copyText: 'frp.example.com:18080',
      openUrl: null,
    });

    expect(
      buildTunnelPublicEndpoint(
        { ...baseProxy, proxyType: 'stcp', customDomains: [] },
        'frp.example.com',
      ),
    ).toMatchObject({
      isPrivate: true,
      copyText: 'web',
    });

    expect(generateRandomSecret(24)).toHaveLength(24);
  });

  it('maps legacy FRP tabs cleanly to the master-detail workbench state', () => {
    const store = useFrpStore.getState();
    store.setActiveTab('dashboard');
    expect(useFrpStore.getState()).toMatchObject({
      workspaceSection: 'servers',
      serverSubTab: 'monitor',
    });
    store.setActiveTab('editor');
    expect(useFrpStore.getState()).toMatchObject({
      workspaceSection: 'instance',
      instanceSubTab: 'source',
    });
    store.setActiveTab('logs');
    expect(useFrpStore.getState()).toMatchObject({
      consoleOpen: true,
      consoleTab: 'logs',
    });
  });
});
