import type {
  FrpServiceStatusDto,
  FrpcProfileDto,
  ProfileRuntimeStateDto,
  ProxyConfigDto,
  ProxyRuntimeStatusDto,
  ServerProfileDto,
} from '@/shared/ipc';

export type UnifiedInstanceStatusKind =
  | 'connected'
  | 'connecting'
  | 'reconnecting'
  | 'starting'
  | 'stopping'
  | 'authFailed'
  | 'connFailed'
  | 'crashed'
  | 'serviceRunning'
  | 'serviceStopped'
  | 'stopped';

export type UnifiedStatusTone = 'success' | 'warning' | 'error' | 'info' | 'muted';

export interface UnifiedInstanceStatus {
  readonly kind: UnifiedInstanceStatusKind;
  readonly tone: UnifiedStatusTone;
  readonly labelKey: string;
  readonly isActive: boolean;
  readonly pulse: boolean;
}

export function resolveUnifiedInstanceStatus(
  profile: FrpcProfileDto,
  runtime?: ProfileRuntimeStateDto,
  serviceStatus?: FrpServiceStatusDto,
): UnifiedInstanceStatus {
  if (profile.runMode === 'windowsService') {
    const svcState = serviceStatus?.state?.toLowerCase() ?? '';
    if (serviceStatus?.installed && (svcState === 'running' || svcState === 'started')) {
      return {
        kind: 'serviceRunning',
        tone: 'info',
        labelKey: 'unifiedStatus.serviceRunning',
        isActive: true,
        pulse: false,
      };
    }
    return {
      kind: 'serviceStopped',
      tone: 'muted',
      labelKey: serviceStatus?.installed
        ? 'unifiedStatus.serviceStopped'
        : 'unifiedStatus.serviceNotInstalled',
      isActive: false,
      pulse: false,
    };
  }

  if (!runtime) {
    return {
      kind: 'stopped',
      tone: 'muted',
      labelKey: 'unifiedStatus.stopped',
      isActive: false,
      pulse: false,
    };
  }

  if (runtime.processState === 'crashed') {
    return {
      kind: 'crashed',
      tone: 'error',
      labelKey: 'unifiedStatus.crashed',
      isActive: false,
      pulse: false,
    };
  }

  if (runtime.processState === 'starting') {
    return {
      kind: 'starting',
      tone: 'warning',
      labelKey: 'unifiedStatus.starting',
      isActive: true,
      pulse: true,
    };
  }

  if (runtime.processState === 'stopping') {
    return {
      kind: 'stopping',
      tone: 'warning',
      labelKey: 'unifiedStatus.stopping',
      isActive: true,
      pulse: true,
    };
  }

  if (runtime.processState === 'running') {
    switch (runtime.connectionState) {
      case 'connected':
        return {
          kind: 'connected',
          tone: 'success',
          labelKey: 'unifiedStatus.connected',
          isActive: true,
          pulse: false,
        };
      case 'authenticationFailed':
        return {
          kind: 'authFailed',
          tone: 'error',
          labelKey: 'unifiedStatus.authFailed',
          isActive: true,
          pulse: false,
        };
      case 'connectionFailed':
        return {
          kind: 'connFailed',
          tone: 'error',
          labelKey: 'unifiedStatus.connFailed',
          isActive: true,
          pulse: false,
        };
      case 'reconnecting':
        return {
          kind: 'reconnecting',
          tone: 'warning',
          labelKey: 'unifiedStatus.reconnecting',
          isActive: true,
          pulse: true,
        };
      case 'connecting':
        return {
          kind: 'connecting',
          tone: 'warning',
          labelKey: 'unifiedStatus.connecting',
          isActive: true,
          pulse: true,
        };
      default:
        return {
          kind: 'connected',
          tone: 'success',
          labelKey: 'unifiedStatus.running',
          isActive: true,
          pulse: false,
        };
    }
  }

  if (runtime.connectionState === 'authenticationFailed') {
    return {
      kind: 'authFailed',
      tone: 'error',
      labelKey: 'unifiedStatus.authFailed',
      isActive: false,
      pulse: false,
    };
  }

  return {
    kind: 'stopped',
    tone: 'muted',
    labelKey: 'unifiedStatus.stopped',
    isActive: false,
    pulse: false,
  };
}

export interface ProfileServerSummary {
  readonly server: ServerProfileDto | null;
  readonly serverAddr: string | null;
  readonly serverPort: number;
  readonly serverLabel: string | null;
  readonly isStandalone: boolean;
}

export function resolveProfileServerSummary(
  profile: FrpcProfileDto,
  servers: readonly ServerProfileDto[],
): ProfileServerSummary {
  const server = profile.serverId ? (servers.find((s) => s.id === profile.serverId) ?? null) : null;
  if (server) {
    return {
      server,
      serverAddr: server.serverAddr || null,
      serverPort: server.serverPort,
      serverLabel: server.name,
      isStandalone: false,
    };
  }
  const addr = profile.standaloneServerAddr?.trim() || null;
  return {
    server: null,
    serverAddr: addr,
    serverPort: profile.standaloneServerPort ?? 7000,
    serverLabel: null,
    isStandalone: true,
  };
}

export interface TunnelPublicEndpoint {
  readonly localDisplay: string;
  readonly remoteDisplay: string;
  readonly copyText: string | null;
  readonly openUrl: string | null;
  readonly isPrivate: boolean;
}

export function buildTunnelPublicEndpoint(
  proxy: ProxyConfigDto,
  serverAddr?: string | null,
  runtimeProxy?: ProxyRuntimeStatusDto,
): TunnelPublicEndpoint {
  const localDisplay =
    proxy.plugin && proxy.plugin.pluginType !== 'none'
      ? `plugin:${proxy.plugin.pluginType}`
      : `${proxy.localIp || '127.0.0.1'}:${proxy.localPort ?? '—'}`;

  const isPrivate =
    proxy.proxyType === 'stcp' || proxy.proxyType === 'sudp' || proxy.proxyType === 'xtcp';

  if (isPrivate) {
    return {
      localDisplay,
      remoteDisplay: `private://${proxy.name}`,
      copyText: proxy.name,
      openUrl: null,
      isPrivate: true,
    };
  }

  if (proxy.proxyType === 'http' || proxy.proxyType === 'https') {
    const primaryDomain = proxy.customDomains[0]?.trim() || null;
    const sub = proxy.subdomain?.trim() || null;
    const host = primaryDomain ?? sub;
    const openUrl = primaryDomain ? `${proxy.proxyType}://${primaryDomain}` : null;
    const display =
      proxy.customDomains.length > 0
        ? proxy.customDomains.join(', ')
        : sub
          ? `${sub}.*`
          : (runtimeProxy?.remoteAddr ?? '—');
    return {
      localDisplay,
      remoteDisplay: display,
      copyText: openUrl ?? host ?? runtimeProxy?.remoteAddr ?? null,
      openUrl,
      isPrivate: false,
    };
  }

  if (proxy.proxyType === 'tcpmux') {
    const host = proxy.customDomains[0]?.trim() || proxy.subdomain?.trim() || null;
    return {
      localDisplay,
      remoteDisplay: host ?? runtimeProxy?.remoteAddr ?? '—',
      copyText: host ?? runtimeProxy?.remoteAddr ?? null,
      openUrl: null,
      isPrivate: false,
    };
  }

  const runtimeRemote = runtimeProxy?.remoteAddr?.trim() || null;
  const computedRemote = proxy.remotePort
    ? serverAddr
      ? `${serverAddr}:${proxy.remotePort}`
      : `:${proxy.remotePort}`
    : null;
  const remote =
    runtimeRemote && !runtimeRemote.startsWith(':')
      ? runtimeRemote
      : (computedRemote ?? runtimeRemote);

  return {
    localDisplay,
    remoteDisplay: remote ?? '—',
    copyText: remote,
    openUrl: null,
    isPrivate: false,
  };
}

export function generateRandomSecret(length = 24): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i]! % alphabet.length];
  }
  return out;
}

export function statusToneDotClass(tone: UnifiedStatusTone): string {
  switch (tone) {
    case 'success':
      return 'bg-[var(--dt-status-success-fg)]';
    case 'warning':
      return 'bg-[var(--dt-status-warning-fg)]';
    case 'error':
      return 'bg-[var(--dt-status-error-fg)]';
    case 'info':
      return 'bg-[var(--dt-brand-primary)]';
    default:
      return 'bg-[var(--dt-text-muted)]/50';
  }
}

export function statusToneBadgeVariant(
  tone: UnifiedStatusTone,
): 'success' | 'warning' | 'error' | 'info' | 'secondary' {
  switch (tone) {
    case 'success':
      return 'success';
    case 'warning':
      return 'warning';
    case 'error':
      return 'error';
    case 'info':
      return 'info';
    default:
      return 'secondary';
  }
}
