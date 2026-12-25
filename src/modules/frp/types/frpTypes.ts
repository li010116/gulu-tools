import type { FrpProxyMode } from '@/shared/ipc';

export const FRP_TABS = [
  'overview',
  'profiles',
  'proxies',
  'editor',
  'servers',
  'dashboard',
  'versions',
  'logs',
] as const;
export type FrpTabId = (typeof FRP_TABS)[number];

export type FrpWorkspaceSection = 'instance' | 'overview' | 'servers' | 'versions';
export type FrpInstanceSubTab = 'tunnels' | 'source' | 'settings';
export type FrpServerSubTab = 'monitor' | 'config';
export type FrpConsoleTab = 'logs' | 'diagnostics' | 'activity';

export type FrpMirrorPreset =
  | 'none'
  | 'ghproxy'
  | 'ghproxyHk'
  | 'ghproxyOrg'
  | 'ghproxyCn'
  | 'githubproxyCc'
  | 'ghfast'
  | 'ghddlc'
  | 'yylx'
  | 'custom';

export const FRP_MIRROR_PRESET_URLS: Readonly<Record<Exclude<FrpMirrorPreset, 'custom'>, string>> =
  {
    none: '',
    ghproxy: 'https://gh-proxy.com/',
    ghproxyHk: 'https://hk.gh-proxy.com/',
    ghproxyOrg: 'https://gh-proxy.org/',
    ghproxyCn: 'https://ghproxy.cn/',
    githubproxyCc: 'https://githubproxy.cc/',
    ghfast: 'https://ghfast.top/',
    ghddlc: 'https://gh.ddlc.top/',
    yylx: 'https://git.yylx.win/',
  };

export interface FrpModuleConfig {
  readonly defaultTab: FrpTabId;
  readonly defaultFormat: 'toml' | 'yaml' | 'json';
  readonly defaultRunMode: 'managedProcess' | 'background';
  readonly defaultLogLevel: 'trace' | 'debug' | 'info' | 'warn' | 'error';
  readonly includePrereleases: boolean;
  readonly autoCheckUpdates: boolean;
  readonly binariesDir: string;
  readonly mirrorPreset: FrpMirrorPreset;
  readonly customMirrorUrl: string;
  readonly proxyMode: FrpProxyMode;
  readonly customProxyUrl: string;
  readonly maxHistoryBackups: number;
  readonly editorFontSizePx: number;
  readonly notifyOnConnect: boolean;
  readonly notifyOnDisconnect: boolean;
  readonly notifyOnAuthFail: boolean;
}

export const DEFAULT_FRP_CONFIG: FrpModuleConfig = {
  defaultTab: 'overview',
  defaultFormat: 'toml',
  defaultRunMode: 'managedProcess',
  defaultLogLevel: 'info',
  includePrereleases: false,
  autoCheckUpdates: false,
  binariesDir: '',
  mirrorPreset: 'none',
  customMirrorUrl: '',
  proxyMode: 'system',
  customProxyUrl: '',
  maxHistoryBackups: 25,
  editorFontSizePx: 13,
  notifyOnConnect: true,
  notifyOnDisconnect: true,
  notifyOnAuthFail: true,
};

export function resolveEffectiveMirrorUrl(
  cfg: Pick<FrpModuleConfig, 'mirrorPreset' | 'customMirrorUrl'>,
): string {
  if (cfg.mirrorPreset === 'custom') {
    return cfg.customMirrorUrl.trim();
  }
  return FRP_MIRROR_PRESET_URLS[cfg.mirrorPreset];
}

export interface FrpMetricPoint {
  readonly tsMs: number;
  readonly cpuPercent: number;
  readonly memoryMb: number;
  readonly runningCount: number;
}
