import { Keyboard, RotateCcw, X } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { ShortcutLabel } from '@/components/desktop/ShortcutLabel';
import { Button } from '@/components/ui/button';
import { translateDynamicKey } from '@/i18n';
import {
  formatAcceleratorParts,
  parseKeyboardEventToAccelerator,
  validateShortcutBinding,
  type ShortcutScope,
} from '@/shared/shortcuts';
import { cn } from '@/shared/utils/cn';

export interface HotkeyRecorderProps {
  readonly value?: string;
  readonly defaultAccelerator?: string;
  readonly scope: ShortcutScope;
  readonly disabled?: boolean;
  readonly busy?: boolean;
  readonly externalError?: string | null;
  readonly onCapture: (accelerator: string) => Promise<void> | void;
  readonly onClear?: () => Promise<void> | void;
  readonly onReset?: () => Promise<void> | void;
  readonly onRecordingChange?: (recording: boolean) => void;
  readonly className?: string;
}

export function HotkeyRecorder({
  value,
  defaultAccelerator,
  scope,
  disabled = false,
  busy = false,
  externalError,
  onCapture,
  onClear,
  onReset,
  onRecordingChange,
  className,
}: HotkeyRecorderProps): ReactElement {
  const { t } = useTranslation(['desktopIntegration', 'common']);
  const [recording, setRecording] = useState(false);
  const [heldModifiers, setHeldModifiers] = useState<readonly string[]>([]);
  const [localErrorKey, setLocalErrorKey] = useState<string | null>(null);

  useEffect(() => {
    onRecordingChange?.(recording);
  }, [onRecordingChange, recording]);

  useEffect(() => {
    if (!recording) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat || event.isComposing) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();

      if (event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.shiftKey) {
        setLocalErrorKey(null);
        setHeldModifiers([]);
        setRecording(false);
        return;
      }

      const parsed = parseKeyboardEventToAccelerator(event);
      setHeldModifiers(parsed.pressedModifiers);

      if (parsed.unsupportedReason) {
        setLocalErrorKey(parsed.unsupportedReason);
        return;
      }
      if (parsed.incomplete || !parsed.accelerator) {
        setLocalErrorKey(null);
        return;
      }

      const validation = validateShortcutBinding(parsed.accelerator, scope);
      if (!validation.valid || !validation.normalized) {
        setLocalErrorKey(
          validation.errorKey ?? 'desktopIntegration:shortcuts.validation.incomplete',
        );
        return;
      }

      setLocalErrorKey(null);
      setHeldModifiers([]);
      setRecording(false);
      void onCapture(validation.normalized);
    };

    const handleKeyUp = (event: KeyboardEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      const parsed = parseKeyboardEventToAccelerator(event);
      setHeldModifiers(parsed.pressedModifiers);
    };

    const handleBlur = (): void => {
      setHeldModifiers([]);
      setRecording(false);
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('keyup', handleKeyUp, { capture: true });
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('keyup', handleKeyUp, { capture: true });
      window.removeEventListener('blur', handleBlur);
    };
  }, [onCapture, recording, scope]);

  const displayError = externalError ?? (localErrorKey ? translateDynamicKey(localErrorKey) : null);
  const parts = formatAcceleratorParts(value);
  const isModified = Boolean(defaultAccelerator && value !== defaultAccelerator);

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          aria-pressed={recording}
          className={cn(
            'inline-flex h-(--dt-control-h-md) min-w-[148px] items-center justify-between gap-2 rounded-md border px-2.5 text-(--dt-font-size-caption) transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--dt-focus-ring)',
            recording
              ? 'border-(--dt-brand-primary) bg-(--dt-brand-primary)/10 text-foreground'
              : 'border-(--dt-border-default) bg-(--dt-bg-surface) text-foreground hover:border-(--dt-border-strong)',
            (disabled || busy) && 'cursor-not-allowed opacity-55',
          )}
          disabled={disabled || busy}
          type="button"
          onClick={() => {
            setLocalErrorKey(null);
            setHeldModifiers([]);
            setRecording((prev) => !prev);
          }}
        >
          <span className="flex items-center gap-1.5">
            <Keyboard aria-hidden="true" className="size-3.5 text-muted-foreground" />
            {recording ? (
              <span className="font-medium text-(--dt-brand-primary)">
                {heldModifiers.length > 0
                  ? `${heldModifiers.join(' + ')} + ...`
                  : t('desktopIntegration:shortcuts.recorder.listening')}
              </span>
            ) : parts.length > 0 ? (
              <ShortcutLabel keys={parts} />
            ) : (
              <span className="text-muted-foreground">
                {t('desktopIntegration:shortcuts.recorder.unassigned')}
              </span>
            )}
          </span>
          <span className="text-[11px] text-muted-foreground">
            {recording
              ? t('desktopIntegration:shortcuts.recorder.escToCancel')
              : t('desktopIntegration:shortcuts.recorder.clickToRecord')}
          </span>
        </button>

        {onClear && value ? (
          <Button
            aria-label={t('desktopIntegration:shortcuts.recorder.clear')}
            disabled={disabled || busy || recording}
            size="icon-sm"
            title={t('desktopIntegration:shortcuts.recorder.clear')}
            variant="ghost"
            onClick={() => void onClear()}
          >
            <X aria-hidden="true" className="size-3.5" />
          </Button>
        ) : null}

        {onReset && isModified ? (
          <Button
            aria-label={t('desktopIntegration:shortcuts.recorder.reset')}
            disabled={disabled || busy || recording}
            size="icon-sm"
            title={t('desktopIntegration:shortcuts.recorder.reset')}
            variant="ghost"
            onClick={() => void onReset()}
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
          </Button>
        ) : null}
      </div>

      {displayError ? (
        <p className="text-(--dt-font-size-caption) text-(--dt-status-error)" role="alert">
          {displayError}
        </p>
      ) : null}
    </div>
  );
}
