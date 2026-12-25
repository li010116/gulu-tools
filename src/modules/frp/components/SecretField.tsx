import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, KeyRound, Link2, Lock, Sparkles, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/ui/input-extras';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { CredentialKind, CredentialMetadataDto } from '@/shared/ipc';
import { generateRandomSecret } from '../utils/frpStatus';

export interface SecretFieldProps {
  readonly ariaLabel?: string;
  readonly value: string | null | undefined;
  readonly onChange: (credId: string | null) => void;
  readonly credentials: readonly CredentialMetadataDto[];
  readonly kind: CredentialKind;
  readonly defaultLabel: string;
  readonly placeholder?: string;
  readonly allowGenerate?: boolean;
  readonly onSaveCredential: (args: {
    id: string;
    label: string;
    kind: CredentialKind;
    secretValue: string;
  }) => Promise<CredentialMetadataDto>;
  /**
   * Optional uncontrolled draft secret callback: if provided, typing into the field
   * notifies the parent immediately so saving the outer dialog can silently persist
   * the secret into Windows Credential Manager without requiring an extra click.
   */
  readonly pendingSecret?: string;
  readonly onPendingSecretChange?: (secret: string) => void;
}

/**
 * Secret Input First, Vault Second:
 * Users type or generate a secret directly like a normal password input.
 * Existing secrets show a clean "Stored in Windows Credential Manager" pill with
 * one-click Replace / Clear / Reuse existing credential controls—no raw `cred_xxx` IDs.
 */
export function SecretField({
  ariaLabel,
  value,
  onChange,
  credentials,
  kind,
  defaultLabel,
  placeholder,
  allowGenerate = true,
  onSaveCredential,
  pendingSecret,
  onPendingSecretChange,
}: SecretFieldProps): ReactElement {
  const { t } = useTranslation('frp');
  const [localSecret, setLocalSecret] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [reusing, setReusing] = useState(false);
  const [saving, setSaving] = useState(false);

  const selectedMeta = value ? credentials.find((c) => c.id === value) : undefined;
  const hasStoredSecret = Boolean(value && (!selectedMeta || selectedMeta.hasSecret));
  const controlledMode = typeof onPendingSecretChange === 'function';
  const currentSecret = controlledMode ? (pendingSecret ?? '') : localSecret;

  const setSecretValue = (next: string) => {
    if (controlledMode) {
      onPendingSecretChange(next);
    } else {
      setLocalSecret(next);
    }
  };

  const handlePersistInline = async () => {
    const trimmed = currentSecret.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      const id =
        value && replacing
          ? value
          : `cred_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const saved = await onSaveCredential({
        id,
        label: selectedMeta?.label || defaultLabel,
        kind,
        secretValue: trimmed,
      });
      onChange(saved.id);
      setSecretValue('');
      setReplacing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleGenerate = () => {
    const generated = generateRandomSecret(24);
    setSecretValue(generated);
    setReplacing(true);
    setReusing(false);
  };

  const showStoredBanner = hasStoredSecret && !replacing && !reusing && !currentSecret;

  return (
    <div className="space-y-1.5">
      {showStoredBanner ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--dt-radius-md)] border border-[var(--dt-border-subtle)] bg-[var(--dt-bg-subtle)] px-2.5 py-1.5">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <Lock className="size-3.5 shrink-0 text-[var(--dt-status-success-fg)]" />
            <span className="truncate font-medium text-[var(--dt-text-primary)]">
              {selectedMeta?.label ?? t('secretField.storedSecurely')}
            </span>
            <Badge variant="success" className="text-[10px]">
              {t('secretField.vaultSecuredBadge')}
            </Badge>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => {
                setReplacing(true);
                setReusing(false);
              }}
            >
              {t('secretField.replace')}
            </Button>
            {credentials.length > 1 ? (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => {
                  setReusing(true);
                  setReplacing(false);
                }}
              >
                {t('secretField.switchExisting')}
              </Button>
            ) : null}
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              aria-label={t('secretField.clear')}
              title={t('secretField.clear')}
              onClick={() => {
                onChange(null);
                setSecretValue('');
                setReplacing(false);
              }}
            >
              <X className="size-3.5" />
            </Button>
          </div>
        </div>
      ) : reusing ? (
        <div className="flex items-center gap-1.5">
          <Select
            value={value ?? '__none__'}
            onValueChange={(val) => {
              onChange(val === '__none__' ? null : val);
              setSecretValue('');
              setReusing(false);
            }}
          >
            <SelectTrigger aria-label={ariaLabel} className="flex-1">
              <SelectValue>
                {selectedMeta ? selectedMeta.label : t('credentials.selectNone')}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="__none__">{t('credentials.selectNone')}</SelectItem>
              {credentials.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setReusing(false);
            }}
          >
            {t('secretField.enterDirectly')}
          </Button>
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <div className="min-w-0 flex-1">
              <PasswordInput
                aria-label={ariaLabel}
                value={currentSecret}
                onValueChange={setSecretValue}
                placeholder={placeholder ?? t('secretField.inputPlaceholder')}
              />
            </div>
            {allowGenerate ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                title={t('secretField.generateRandom')}
                aria-label={t('secretField.generateRandom')}
                onClick={handleGenerate}
              >
                <Sparkles className="size-3.5" />
              </Button>
            ) : null}
            {!controlledMode ? (
              <Button
                type="button"
                size="sm"
                disabled={saving || !currentSecret.trim()}
                onClick={() => void handlePersistInline()}
              >
                <Check className="size-3.5" />
                {t('secretField.applySecret')}
              </Button>
            ) : null}
            {replacing ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setReplacing(false);
                  setSecretValue('');
                }}
              >
                <X className="size-3.5" />
              </Button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--dt-text-muted)]">
            <span className="inline-flex items-center gap-1">
              <KeyRound className="size-3" />
              {t('secretField.autoVaultHint')}
            </span>
            {credentials.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setReusing(true);
                  setReplacing(false);
                }}
                className="inline-flex items-center gap-1 text-[var(--dt-brand-primary)] hover:underline"
              >
                <Link2 className="size-3" />
                {t('secretField.reuseExisting', { count: credentials.length })}
              </button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
