import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { translateDynamicKey } from '@/i18n';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Link2,
  Loader2,
  PauseCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/input-extras';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type {
  ConnectionState,
  CredentialKind,
  CredentialMetadataDto,
  ProcessRunState,
  ProxyHealthBreakdownDto,
} from '@/shared/ipc';
import {
  statusToneBadgeVariant,
  statusToneDotClass,
  type UnifiedInstanceStatus,
} from '../utils/frpStatus';

export function UnifiedStatusBadge({
  status,
  className,
}: {
  readonly status: UnifiedInstanceStatus;
  readonly className?: string;
}): ReactElement {
  return (
    <Badge
      variant={statusToneBadgeVariant(status.tone)}
      className={className ? `gap-1.5 ${className}` : 'gap-1.5'}
    >
      <span
        aria-hidden="true"
        className={`size-1.5 rounded-full ${statusToneDotClass(status.tone)} ${
          status.pulse ? 'animate-pulse' : ''
        }`}
      />
      {translateDynamicKey(`frp:${status.labelKey}`, { defaultValue: status.kind })}
    </Badge>
  );
}

export function ProcessStateBadge({ state }: { readonly state: ProcessRunState }): ReactElement {
  const { t } = useTranslation('frp');
  switch (state) {
    case 'running':
      return (
        <Badge variant="success" className="gap-1">
          <CheckCircle2 className="size-3" />
          {t('processState.running')}
        </Badge>
      );
    case 'starting':
    case 'stopping':
      return (
        <Badge variant="info" className="gap-1">
          <Loader2 className="size-3 animate-spin" />
          {t(`processState.${state}`)}
        </Badge>
      );
    case 'crashed':
      return (
        <Badge variant="error" className="gap-1">
          <AlertCircle className="size-3" />
          {t('processState.crashed')}
        </Badge>
      );
    case 'exited':
    case 'stopped':
      return (
        <Badge variant="secondary" className="gap-1">
          <PauseCircle className="size-3" />
          {t(`processState.${state}`)}
        </Badge>
      );
    default:
      return <Badge variant="outline">{t('processState.unknown')}</Badge>;
  }
}

export function ConnectionStatusBadge({
  state,
}: {
  readonly state: ConnectionState;
}): ReactElement {
  const { t } = useTranslation('frp');
  switch (state) {
    case 'connected':
      return (
        <Badge variant="success" className="gap-1">
          <Link2 className="size-3" />
          {t('connectionState.connected')}
        </Badge>
      );
    case 'connecting':
    case 'reconnecting':
      return (
        <Badge variant="warning" className="gap-1">
          <RefreshCw className="size-3 animate-spin" />
          {t(`connectionState.${state}`)}
        </Badge>
      );
    case 'authenticationFailed':
      return (
        <Badge variant="error" className="gap-1">
          <ShieldAlert className="size-3" />
          {t('connectionState.authenticationFailed')}
        </Badge>
      );
    case 'connectionFailed':
      return (
        <Badge variant="error" className="gap-1">
          <WifiOff className="size-3" />
          {t('connectionState.connectionFailed')}
        </Badge>
      );
    case 'disconnected':
      return (
        <Badge variant="secondary" className="gap-1">
          <WifiOff className="size-3" />
          {t('connectionState.disconnected')}
        </Badge>
      );
    default:
      return <Badge variant="outline">{t('connectionState.unknown')}</Badge>;
  }
}

export function ProxyTypeBadge({ type }: { readonly type: string }): ReactElement {
  const upper = type.toUpperCase();
  const isPrivate = type === 'stcp' || type === 'sudp' || type === 'xtcp';
  return (
    <Badge variant={isPrivate ? 'info' : 'outline'} className="font-mono uppercase">
      {upper}
    </Badge>
  );
}

export function ProxyHealthIndicator({
  health,
}: {
  readonly health: ProxyHealthBreakdownDto;
}): ReactElement {
  const { t } = useTranslation('frp');
  const variant =
    health.grade === 'healthy'
      ? 'success'
      : health.grade === 'degraded'
        ? 'warning'
        : health.grade === 'unhealthy'
          ? 'error'
          : health.grade === 'disabled'
            ? 'secondary'
            : 'outline';

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge variant={variant}>{t(`proxyHealth.grade.${health.grade}`)}</Badge>
      <span className="text-[11px] text-[var(--dt-text-muted)]">
        {translateDynamicKey(`frp:proxyHealth.reg.${health.registration}`)}
      </span>
    </div>
  );
}

export interface CredentialSelectorProps {
  readonly ariaLabel?: string;
  readonly value: string | null | undefined;
  readonly onChange: (credId: string | null) => void;
  readonly credentials: readonly CredentialMetadataDto[];
  readonly kind: CredentialKind;
  readonly defaultLabel: string;
  readonly onSaveCredential: (args: {
    id: string;
    label: string;
    kind: CredentialKind;
    secretValue: string;
  }) => Promise<CredentialMetadataDto>;
}

export function CredentialSelector({
  ariaLabel,
  value,
  onChange,
  credentials,
  kind,
  defaultLabel,
  onSaveCredential,
}: CredentialSelectorProps): ReactElement {
  const { t } = useTranslation('frp');
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState(defaultLabel);
  const [secret, setSecret] = useState('');
  const [saving, setSaving] = useState(false);

  const selectedMeta = credentials.find((c) => c.id === value);

  const handleSaveNew = async () => {
    if (!secret.trim()) return;
    setSaving(true);
    try {
      const id = `cred_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const saved = await onSaveCredential({
        id,
        label: label.trim() || defaultLabel,
        kind,
        secretValue: secret,
      });
      onChange(saved.id);
      setSecret('');
      setCreating(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Select
          value={value ?? '__none__'}
          onValueChange={(val) => onChange(val === '__none__' ? null : val)}
        >
          <SelectTrigger aria-label={ariaLabel} className="flex-1">
            <SelectValue>
              {selectedMeta
                ? `${selectedMeta.label} (${selectedMeta.id})`
                : t('credentials.selectNone')}
            </SelectValue>
          </SelectTrigger>
          <SelectPopup>
            <SelectItem value="__none__">{t('credentials.selectNone')}</SelectItem>
            {credentials.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.label} · {c.id}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <Button type="button" size="sm" variant="outline" onClick={() => setCreating((v) => !v)}>
          <Plus className="size-3.5" />
          {t('credentials.newInline')}
        </Button>
      </div>

      {creating ? (
        <div className="space-y-2 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] p-2.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--dt-text-secondary)]">
            <KeyRound className="size-3.5 text-[var(--dt-brand-primary)]" />
            <span>{t('credentials.dpapiVaultHint')}</span>
          </div>
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t('credentials.labelPlaceholder')}
          />
          <PasswordInput
            value={secret}
            onValueChange={setSecret}
            placeholder={t('credentials.secretPlaceholder')}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" size="xs" variant="ghost" onClick={() => setCreating(false)}>
              {translateDynamicKey('common:actions.cancel')}
            </Button>
            <Button
              type="button"
              size="xs"
              disabled={saving || !secret.trim()}
              onClick={() => void handleSaveNew()}
            >
              {t('credentials.saveToVault')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
