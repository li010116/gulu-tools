import { describe, expect, it } from 'vitest';
import {
  buildProcessCommands,
  ensureProcessModuleSettingsRegistered,
  evaluateWatchlistEntryActive,
  hasPotentialSecretInCmdline,
  readProcessModuleSettings,
  useProcessStore,
  type WatchlistEntry,
} from '@/modules/process';
import {
  formatCpuPercent,
  formatFiletime100ns,
  formatMemoryBytes,
} from '@/modules/process/utils/processFormatters';
import { getRegisteredModuleContributions } from '@/modules/settings';
import type { ProcessSnapshotDto, ProcessSummaryDto } from '@/shared/ipc';

function makeSummary(overrides: Partial<ProcessSummaryDto> = {}): ProcessSummaryDto {
  return {
    pid: 4200,
    parentPid: 1000,
    parentValid: true,
    name: 'node.exe',
    exeName: 'node.exe',
    exePath: 'C:\\Program Files\\nodejs\\node.exe',
    exePathStatus: 'available',
    creationTime100ns: '134179725770000000',
    uptimeMs: 65_000,
    userName: 'DESKTOP\\dev',
    userStatus: 'available',
    sessionId: 1,
    arch: 'x64',
    cpuTotalPercent: 12.5,
    cpuSingleCorePercent: 100.0,
    cpuStatus: 'available',
    workingSetBytes: 104_857_600,
    privateBytes: 94_371_840,
    memoryStatus: 'available',
    threadCount: 14,
    handleCount: 320,
    ioReadBytes: 4096,
    ioWriteBytes: 1024,
    listeningPortCount: 1,
    establishedConnectionCount: 0,
    serviceNames: [],
    devServiceHint: 'Node.js',
    accessLevel: 'fullQuery',
    isProtected: false,
    isCriticalBlocked: false,
    requiresElevation: false,
    isSelf: false,
    ...overrides,
  };
}

function makeSnapshot(overrides: Partial<ProcessSnapshotDto> = {}): ProcessSnapshotDto {
  return {
    snapshotSeq: 10,
    metrics: {
      totalProcesses: 1,
      accessibleProcesses: 1,
      totalThreads: 14,
      logicalProcessors: 8,
      cpuSamplingReady: true,
      tcpListeningCount: 1,
      udpBoundCount: 0,
      ipv4EndpointCount: 1,
      ipv6EndpointCount: 0,
      tcpEstablishedCount: 1,
      runningServicesCount: 0,
      selfPid: 9999,
      selfElevated: false,
      sampledAtMs: 1_760_000_000_000,
    },
    processes: [makeSummary()],
    endpoints: [
      {
        id: 'tcp-v4-127.0.0.1-3000-0.0.0.0-0-4200',
        protocol: 'tcp',
        family: 'ipv4',
        localAddr: '127.0.0.1',
        localPort: 3000,
        remoteAddr: null,
        remotePort: null,
        pid: 4200,
        processName: 'node.exe',
        processExePath: 'C:\\Program Files\\nodejs\\node.exe',
        processUser: 'DESKTOP\\dev',
        processCreationTime100ns: '134179725770000000',
        tcpState: 'LISTEN',
        isListening: true,
        bindScope: 'loopbackV4',
        serviceNames: [],
        devServiceHint: 'Node.js',
        commonPortHint: null,
        firstObservedMs: 1_760_000_000_000,
      },
      {
        id: 'tcp-v4-127.0.0.1-51234-127.0.0.1-80-4200',
        protocol: 'tcp',
        family: 'ipv4',
        localAddr: '127.0.0.1',
        localPort: 51234,
        remoteAddr: '127.0.0.1',
        remotePort: 80,
        pid: 4200,
        processName: 'node.exe',
        processExePath: 'C:\\Program Files\\nodejs\\node.exe',
        processUser: 'DESKTOP\\dev',
        processCreationTime100ns: '134179725770000000',
        tcpState: 'ESTABLISHED',
        isListening: false,
        bindScope: 'loopbackV4',
        serviceNames: [],
        devServiceHint: 'Node.js',
        commonPortHint: null,
        firstObservedMs: 1_760_000_000_000,
      },
    ],
    services: [],
    devServices: [],
    ...overrides,
  };
}

describe('TASK-015 Ports & Processes Frontend Domain', () => {
  it('evaluates watchlist PID instances strictly with creation time to guard PID reuse', () => {
    const snap = makeSnapshot();

    const matchedInstance: WatchlistEntry = {
      id: 'w1',
      kind: 'process_instance',
      label: 'node.exe (4200)',
      pid: 4200,
      creationTime100ns: '134179725770000000',
      notifyOnChange: true,
      addedAtMs: 1,
    };
    const reusedPidInstance: WatchlistEntry = {
      ...matchedInstance,
      id: 'w2',
      creationTime100ns: '134179725990000000',
    };
    const listeningPort: WatchlistEntry = {
      id: 'w3',
      kind: 'port',
      label: 'Port :3000',
      port: 3000,
      protocol: 'tcp',
      notifyOnChange: true,
      addedAtMs: 1,
    };
    const establishedOnlyPort: WatchlistEntry = {
      id: 'w4',
      kind: 'port',
      label: 'Port :51234',
      port: 51234,
      protocol: 'tcp',
      notifyOnChange: true,
      addedAtMs: 1,
    };

    expect(evaluateWatchlistEntryActive(matchedInstance, snap)).toBe(true);
    expect(evaluateWatchlistEntryActive(reusedPidInstance, snap)).toBe(false);
    expect(evaluateWatchlistEntryActive(listeningPort, snap)).toBe(true);
    expect(evaluateWatchlistEntryActive(establishedOnlyPort, snap)).toBe(false);
  });

  it('detects potential secrets in process command lines cleanly', () => {
    expect(hasPotentialSecretInCmdline('node server.js --port 3000')).toBe(false);
    expect(hasPotentialSecretInCmdline('curl https://api.example.com --token abc123')).toBe(true);
    expect(hasPotentialSecretInCmdline('app.exe --password=secret')).toBe(true);
    expect(hasPotentialSecretInCmdline('postgres://user:pass@localhost:5432/db')).toBe(true);
  });

  it('formats CPU dual modes and binary/decimal memory without inventing missing values', () => {
    const ready = makeSummary({ cpuTotalPercent: 12.5, cpuSingleCorePercent: 100 });
    const sampling = makeSummary({
      cpuTotalPercent: null,
      cpuSingleCorePercent: null,
      cpuStatus: 'sampling',
    });

    expect(formatCpuPercent(ready, 'total', 'en-US')).toBe('12.5%');
    expect(formatCpuPercent(ready, 'singleCore', 'en-US')).toBe('100.0%');
    expect(formatCpuPercent(sampling, 'total', 'en-US')).toBeNull();
    expect(formatMemoryBytes(1024 * 1024, 'binary', 'en-US')).toContain('MiB');
    expect(formatMemoryBytes(1_000_000, 'decimal', 'en-US')).toContain('MB');
    expect(formatMemoryBytes(null, 'binary', 'en-US')).toBe('—');
    expect(formatFiletime100ns('134179725770000000', 'en-US')).not.toBe('—');
    expect(formatFiletime100ns(null, 'en-US')).toBe('—');
  });

  it('clamps and normalizes persisted process module settings safely', () => {
    const parsed = readProcessModuleSettings({
      process: {
        defaultView: 'invalid-view',
        refreshIntervalMs: 100,
        historyRetentionDays: 999,
        cpuDisplayMode: 'singleCore',
        memoryUnit: 'decimal',
        showNativeIcons: false,
      },
    });

    expect(parsed.defaultView).toBe('overview');
    expect(parsed.refreshIntervalMs).toBe(1000);
    expect(parsed.historyRetentionDays).toBe(90);
    expect(parsed.cpuDisplayMode).toBe('singleCore');
    expect(parsed.memoryUnit).toBe('decimal');
    expect(parsed.showNativeIcons).toBe(false);
  });

  it('registers process module settings as implemented and builds full command descriptors', () => {
    ensureProcessModuleSettingsRegistered();
    const contrib = getRegisteredModuleContributions().find((c) => c.moduleId === 'process');
    expect(contrib?.implemented).toBe(true);
    expect((contrib?.settings.length ?? 0) >= 6).toBe(true);

    const commands = buildProcessCommands(() => {});
    const ids = commands.map((c) => c.id);
    expect(ids).toContain('process.open');
    expect(ids).toContain('port.lookup');
    expect(ids).toContain('port.diagnose');
    expect(ids).toContain('port.release');
    expect(ids).toContain('process.terminate');
    expect(ids).toContain('process.terminateTree');
    expect(commands.every((c) => c.implemented)).toBe(true);
  });

  it('persists watchlist mutations in store state cleanly', () => {
    const beforeLen = useProcessStore.getState().watchlist.length;
    useProcessStore.getState().addWatchlistEntry({
      kind: 'port',
      label: 'Test :18080',
      port: 18080,
      protocol: 'tcp',
      notifyOnChange: false,
    });
    const added = useProcessStore.getState().watchlist[0];
    expect(added).toBeDefined();
    if (!added) throw new Error('Expected watchlist item');
    expect(useProcessStore.getState().watchlist.length).toBe(beforeLen + 1);
    expect(added.port).toBe(18080);

    useProcessStore.getState().toggleWatchlistNotify(added.id);
    expect(useProcessStore.getState().watchlist[0]?.notifyOnChange).toBe(true);

    useProcessStore.getState().removeWatchlistEntry(added.id);
    expect(useProcessStore.getState().watchlist.length).toBe(beforeLen);
  });
});
