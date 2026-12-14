import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Circle,
  CircleDot,
  Clock,
  HelpCircle,
  Link2,
  Loader2,
  PauseCircle,
  RefreshCw,
  ShieldAlert,
  Square,
  Unlink,
  Wifi,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import type { IconStatus, IconTone } from '../types';

export interface StatusIconSpec {
  readonly status: IconStatus;
  readonly icon: LucideIcon;
  readonly tone: IconTone;
  readonly labelKey: string;
  readonly motionKind: 'spin' | 'pulse' | 'none';
}

export const ICON_STATUS_SPECS: Record<IconStatus, StatusIconSpec> = {
  idle: {
    status: 'idle',
    icon: Circle,
    tone: 'muted',
    labelKey: 'iconStatus.idle',
    motionKind: 'none',
  },
  loading: {
    status: 'loading',
    icon: Loader2,
    tone: 'primary',
    labelKey: 'iconStatus.loading',
    motionKind: 'spin',
  },
  connecting: {
    status: 'connecting',
    icon: Wifi,
    tone: 'info',
    labelKey: 'iconStatus.connecting',
    motionKind: 'pulse',
  },
  connected: {
    status: 'connected',
    icon: Link2,
    tone: 'success',
    labelKey: 'iconStatus.connected',
    motionKind: 'none',
  },
  reconnecting: {
    status: 'reconnecting',
    icon: RefreshCw,
    tone: 'warning',
    labelKey: 'iconStatus.reconnecting',
    motionKind: 'spin',
  },
  disconnected: {
    status: 'disconnected',
    icon: Unlink,
    tone: 'muted',
    labelKey: 'iconStatus.disconnected',
    motionKind: 'none',
  },
  running: {
    status: 'running',
    icon: CircleDot,
    tone: 'success',
    labelKey: 'iconStatus.running',
    motionKind: 'pulse',
  },
  stopped: {
    status: 'stopped',
    icon: Square,
    tone: 'muted',
    labelKey: 'iconStatus.stopped',
    motionKind: 'none',
  },
  paused: {
    status: 'paused',
    icon: PauseCircle,
    tone: 'warning',
    labelKey: 'iconStatus.paused',
    motionKind: 'none',
  },
  recording: {
    status: 'recording',
    icon: CircleDot,
    tone: 'error',
    labelKey: 'iconStatus.recording',
    motionKind: 'pulse',
  },
  success: {
    status: 'success',
    icon: CheckCircle2,
    tone: 'success',
    labelKey: 'iconStatus.success',
    motionKind: 'none',
  },
  warning: {
    status: 'warning',
    icon: AlertTriangle,
    tone: 'warning',
    labelKey: 'iconStatus.warning',
    motionKind: 'none',
  },
  error: {
    status: 'error',
    icon: XCircle,
    tone: 'error',
    labelKey: 'iconStatus.error',
    motionKind: 'none',
  },
  timeout: {
    status: 'timeout',
    icon: Clock,
    tone: 'warning',
    labelKey: 'iconStatus.timeout',
    motionKind: 'none',
  },
  disabled: {
    status: 'disabled',
    icon: Ban,
    tone: 'muted',
    labelKey: 'iconStatus.disabled',
    motionKind: 'none',
  },
  'permission-denied': {
    status: 'permission-denied',
    icon: ShieldAlert,
    tone: 'error',
    labelKey: 'iconStatus.permissionDenied',
    motionKind: 'none',
  },
  unavailable: {
    status: 'unavailable',
    icon: HelpCircle,
    tone: 'muted',
    labelKey: 'iconStatus.unavailable',
    motionKind: 'none',
  },
};

export const ICON_STATUS_LIST: readonly IconStatus[] = Object.keys(
  ICON_STATUS_SPECS,
) as IconStatus[];
