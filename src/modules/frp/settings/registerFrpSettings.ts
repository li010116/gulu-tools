import { registerModuleSettings } from '@/modules/settings';
import {
  DEFAULT_FRP_CONFIG,
  FRP_TABS,
  type FrpMirrorPreset,
  type FrpModuleConfig,
  type FrpTabId,
} from '../types/frpTypes';

const VALID_MIRROR_PRESETS = new Set<FrpMirrorPreset>([
  'none',
  'ghproxy',
  'ghproxyHk',
  'ghproxyOrg',
  'ghproxyCn',
  'githubproxyCc',
  'ghfast',
  'ghddlc',
  'yylx',
  'custom',
]);

const VALID_TABS = new Set<FrpTabId>(FRP_TABS);

export function readFrpModuleSettings(
  moduleSettings: Readonly<Record<string, unknown>> | undefined,
): FrpModuleConfig {
  const raw = moduleSettings?.frp;
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_FRP_CONFIG;
  }
  const obj = raw as Record<string, unknown>;
  const defaultTab =
    typeof obj.defaultTab === 'string' && VALID_TABS.has(obj.defaultTab as FrpTabId)
      ? (obj.defaultTab as FrpTabId)
      : DEFAULT_FRP_CONFIG.defaultTab;
  const defaultFormat =
    obj.defaultFormat === 'yaml' || obj.defaultFormat === 'json' || obj.defaultFormat === 'toml'
      ? obj.defaultFormat
      : DEFAULT_FRP_CONFIG.defaultFormat;
  const defaultRunMode =
    obj.defaultRunMode === 'background' || obj.defaultRunMode === 'managedProcess'
      ? obj.defaultRunMode
      : DEFAULT_FRP_CONFIG.defaultRunMode;
  const defaultLogLevel =
    obj.defaultLogLevel === 'trace' ||
    obj.defaultLogLevel === 'debug' ||
    obj.defaultLogLevel === 'info' ||
    obj.defaultLogLevel === 'warn' ||
    obj.defaultLogLevel === 'error'
      ? obj.defaultLogLevel
      : DEFAULT_FRP_CONFIG.defaultLogLevel;

  const mirrorPreset =
    typeof obj.mirrorPreset === 'string' &&
    VALID_MIRROR_PRESETS.has(obj.mirrorPreset as FrpMirrorPreset)
      ? (obj.mirrorPreset as FrpMirrorPreset)
      : DEFAULT_FRP_CONFIG.mirrorPreset;
  const proxyMode =
    obj.proxyMode === 'system' || obj.proxyMode === 'direct' || obj.proxyMode === 'custom'
      ? obj.proxyMode
      : DEFAULT_FRP_CONFIG.proxyMode;

  return {
    defaultTab,
    defaultFormat,
    defaultRunMode,
    defaultLogLevel,
    includePrereleases:
      typeof obj.includePrereleases === 'boolean'
        ? obj.includePrereleases
        : DEFAULT_FRP_CONFIG.includePrereleases,
    autoCheckUpdates:
      typeof obj.autoCheckUpdates === 'boolean'
        ? obj.autoCheckUpdates
        : DEFAULT_FRP_CONFIG.autoCheckUpdates,
    binariesDir:
      typeof obj.binariesDir === 'string' ? obj.binariesDir.trim() : DEFAULT_FRP_CONFIG.binariesDir,
    mirrorPreset,
    customMirrorUrl:
      typeof obj.customMirrorUrl === 'string'
        ? obj.customMirrorUrl
        : DEFAULT_FRP_CONFIG.customMirrorUrl,
    proxyMode,
    customProxyUrl:
      typeof obj.customProxyUrl === 'string'
        ? obj.customProxyUrl.trim()
        : DEFAULT_FRP_CONFIG.customProxyUrl,
    maxHistoryBackups:
      typeof obj.maxHistoryBackups === 'number'
        ? Math.min(100, Math.max(3, Math.round(obj.maxHistoryBackups)))
        : DEFAULT_FRP_CONFIG.maxHistoryBackups,
    editorFontSizePx:
      typeof obj.editorFontSizePx === 'number'
        ? Math.min(24, Math.max(11, Math.round(obj.editorFontSizePx)))
        : DEFAULT_FRP_CONFIG.editorFontSizePx,
    notifyOnConnect:
      typeof obj.notifyOnConnect === 'boolean'
        ? obj.notifyOnConnect
        : DEFAULT_FRP_CONFIG.notifyOnConnect,
    notifyOnDisconnect:
      typeof obj.notifyOnDisconnect === 'boolean'
        ? obj.notifyOnDisconnect
        : DEFAULT_FRP_CONFIG.notifyOnDisconnect,
    notifyOnAuthFail:
      typeof obj.notifyOnAuthFail === 'boolean'
        ? obj.notifyOnAuthFail
        : DEFAULT_FRP_CONFIG.notifyOnAuthFail,
  };
}

let registered = false;

export function ensureFrpModuleSettingsRegistered(): void {
  if (registered) {
    return;
  }
  registered = true;

  registerModuleSettings({
    moduleId: 'frp',
    titleKey: 'navigation:routes.frp',
    descriptionKey: 'navigation:descriptions.frp',
    targetTask: 'TASK-017',
    implemented: true,
    settings: [
      {
        key: 'frp.defaultTab',
        category: 'modules',
        moduleId: 'frp',
        titleKey: 'frp:settings.defaultTab.title',
        descriptionKey: 'frp:settings.defaultTab.desc',
        valueType: 'enum',
        defaultValue: DEFAULT_FRP_CONFIG.defaultTab,
        options: FRP_TABS.map((value) => ({ value, labelKey: `frp:tabs.${value}` })),
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['frp', 'tab', 'overview', 'profiles'],
      },
      {
        key: 'frp.defaultFormat',
        category: 'modules',
        moduleId: 'frp',
        titleKey: 'frp:settings.defaultFormat.title',
        descriptionKey: 'frp:settings.defaultFormat.desc',
        valueType: 'enum',
        defaultValue: DEFAULT_FRP_CONFIG.defaultFormat,
        options: [
          { value: 'toml', labelKey: 'frp:formats.toml' },
          { value: 'yaml', labelKey: 'frp:formats.yaml' },
          { value: 'json', labelKey: 'frp:formats.json' },
        ],
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['frp', 'toml', 'yaml', 'json', 'format'],
      },
      {
        key: 'frp.includePrereleases',
        category: 'modules',
        moduleId: 'frp',
        titleKey: 'frp:settings.includePrereleases.title',
        descriptionKey: 'frp:settings.includePrereleases.desc',
        valueType: 'boolean',
        defaultValue: DEFAULT_FRP_CONFIG.includePrereleases,
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['frp', 'prerelease', 'version', 'github'],
      },
      {
        key: 'frp.binariesDir',
        category: 'modules',
        moduleId: 'frp',
        titleKey: 'frp:settings.binariesDir.title',
        descriptionKey: 'frp:settings.binariesDir.desc',
        valueType: 'string',
        defaultValue: DEFAULT_FRP_CONFIG.binariesDir,
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['frp', 'frpc', 'directory', 'storage', 'path'],
      },
      {
        key: 'frp.mirrorPreset',
        category: 'modules',
        moduleId: 'frp',
        titleKey: 'frp:settings.mirrorPreset.title',
        descriptionKey: 'frp:settings.mirrorPreset.desc',
        valueType: 'enum',
        defaultValue: DEFAULT_FRP_CONFIG.mirrorPreset,
        options: [
          { value: 'none', labelKey: 'frp:versions.mirrorPresets.none' },
          { value: 'ghproxy', labelKey: 'frp:versions.mirrorPresets.ghproxy' },
          { value: 'ghproxyHk', labelKey: 'frp:versions.mirrorPresets.ghproxyHk' },
          { value: 'ghproxyOrg', labelKey: 'frp:versions.mirrorPresets.ghproxyOrg' },
          { value: 'ghproxyCn', labelKey: 'frp:versions.mirrorPresets.ghproxyCn' },
          { value: 'githubproxyCc', labelKey: 'frp:versions.mirrorPresets.githubproxyCc' },
          { value: 'ghfast', labelKey: 'frp:versions.mirrorPresets.ghfast' },
          { value: 'ghddlc', labelKey: 'frp:versions.mirrorPresets.ghddlc' },
          { value: 'yylx', labelKey: 'frp:versions.mirrorPresets.yylx' },
          { value: 'custom', labelKey: 'frp:versions.mirrorPresets.custom' },
        ],
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['frp', 'github', 'mirror', 'accelerate'],
      },
      {
        key: 'frp.proxyMode',
        category: 'modules',
        moduleId: 'frp',
        titleKey: 'frp:settings.proxyMode.title',
        descriptionKey: 'frp:settings.proxyMode.desc',
        valueType: 'enum',
        defaultValue: DEFAULT_FRP_CONFIG.proxyMode,
        options: [
          { value: 'system', labelKey: 'frp:versions.proxyModes.system' },
          { value: 'direct', labelKey: 'frp:versions.proxyModes.direct' },
          { value: 'custom', labelKey: 'frp:versions.proxyModes.custom' },
        ],
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['frp', 'proxy', 'socks5', 'http', 'github'],
      },
      {
        key: 'frp.editorFontSizePx',
        category: 'modules',
        moduleId: 'frp',
        titleKey: 'frp:settings.editorFontSize.title',
        descriptionKey: 'frp:settings.editorFontSize.desc',
        valueType: 'number',
        defaultValue: DEFAULT_FRP_CONFIG.editorFontSizePx,
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['frp', 'monaco', 'editor', 'font'],
      },
      {
        key: 'frp.notifyOnAuthFail',
        category: 'modules',
        moduleId: 'frp',
        titleKey: 'frp:settings.notifyAuthFail.title',
        descriptionKey: 'frp:settings.notifyAuthFail.desc',
        valueType: 'boolean',
        defaultValue: DEFAULT_FRP_CONFIG.notifyOnAuthFail,
        applyMode: 'instant',
        exportable: true,
        resettable: true,
        keywords: ['frp', 'notification', 'auth'],
      },
    ],
  });
}
