import { AlertTriangle, Minimize2, Power } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import type { CloseBehaviorMode, ExitConfirmationPayloadDto } from '@/shared/ipc';

export interface ExitConfirmationDialogProps {
  readonly prompt: ExitConfirmationPayloadDto | null;
  readonly busy?: boolean;
  readonly onCancel: () => void;
  readonly onMinimizeToTray: (rememberChoice: boolean) => Promise<void> | void;
  readonly onConfirmExit: (
    rememberChoice: boolean,
    nextBehavior?: CloseBehaviorMode,
  ) => Promise<void> | void;
}

export function ExitConfirmationDialog({
  prompt,
  busy = false,
  onCancel,
  onMinimizeToTray,
  onConfirmExit,
}: ExitConfirmationDialogProps): ReactElement {
  const { t } = useTranslation(['desktopIntegration', 'common']);
  const [rememberChoice, setRememberChoice] = useState(false);

  const open = prompt !== null;
  const hasActiveTasks = (prompt?.activeTaskCount ?? 0) > 0;

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          setRememberChoice(false);
          onCancel();
        }
      }}
    >
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertTriangle
              aria-hidden="true"
              className={
                hasActiveTasks
                  ? 'size-5 text-(--dt-status-warning)'
                  : 'size-5 text-(--dt-brand-primary)'
              }
            />
            <span>
              {hasActiveTasks
                ? t('desktopIntegration:lifecycle.exitDialog.activeTasksTitle')
                : t('desktopIntegration:lifecycle.exitDialog.title')}
            </span>
          </AlertDialogTitle>
          <AlertDialogDescription>
            {hasActiveTasks
              ? t('desktopIntegration:lifecycle.exitDialog.activeTasksDescription', {
                  count: prompt?.activeTaskCount ?? 0,
                })
              : t('desktopIntegration:lifecycle.exitDialog.description')}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {!hasActiveTasks && prompt?.canHideToTray ? (
          <div className="px-(--dt-dialog-padding) pb-2">
            <label className="flex cursor-pointer items-center gap-2 text-(--dt-font-size-secondary) text-muted-foreground">
              <Checkbox
                checked={rememberChoice}
                onCheckedChange={(checked) => setRememberChoice(Boolean(checked))}
              />
              <span>{t('desktopIntegration:lifecycle.exitDialog.rememberChoice')}</span>
            </label>
          </div>
        ) : null}

        <AlertDialogFooter>
          <Button
            disabled={busy}
            variant="outline"
            onClick={() => {
              setRememberChoice(false);
              onCancel();
            }}
          >
            {t('common:actions.cancel')}
          </Button>

          {prompt?.canHideToTray ? (
            <Button
              disabled={busy}
              variant="secondary"
              onClick={async () => {
                const save = rememberChoice && !hasActiveTasks;
                setRememberChoice(false);
                await onMinimizeToTray(save);
              }}
            >
              <Minimize2 aria-hidden="true" className="size-3.5" />
              {t('desktopIntegration:lifecycle.exitDialog.minimizeToTray')}
            </Button>
          ) : null}

          <Button
            loading={busy}
            variant={hasActiveTasks ? 'destructive' : 'default'}
            onClick={async () => {
              const save = rememberChoice && !hasActiveTasks;
              setRememberChoice(false);
              await onConfirmExit(save, save ? 'exit' : undefined);
            }}
          >
            <Power aria-hidden="true" className="size-3.5" />
            {hasActiveTasks
              ? t('desktopIntegration:lifecycle.exitDialog.forceExit')
              : t('desktopIntegration:lifecycle.exitDialog.exitApp')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
