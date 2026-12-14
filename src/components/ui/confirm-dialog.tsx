import { useRef, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

export interface ConfirmDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly confirmLabel?: ReactNode;
  readonly cancelLabel?: ReactNode;
  readonly onConfirm: () => void | Promise<void>;
  readonly loading?: boolean;
  readonly portalContainer?: HTMLElement | null;
  /** Danger styling: destructive confirm button and initial focus on Cancel (never on Confirm). */
  readonly variant?: 'default' | 'danger';
}

/**
 * AlertDialog-based confirmation. AlertDialog never closes on outside click, and the danger
 * variant moves initial focus to Cancel so a stray Enter/Space can never confirm.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  loading = false,
  portalContainer,
  variant = 'default',
}: ConfirmDialogProps): ReactElement {
  const { t } = useTranslation('common');
  const cancelRef = useRef<HTMLButtonElement>(null);
  const danger = variant === 'danger';

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogPopup
        initialFocus={danger ? cancelRef : undefined}
        portalProps={portalContainer ? { container: portalContainer } : undefined}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose
            render={<Button ref={cancelRef} disabled={loading} variant="outline" />}
          >
            {cancelLabel ?? t('actions.cancel')}
          </AlertDialogClose>
          <Button
            loading={loading}
            variant={danger ? 'destructive' : 'default'}
            onClick={async () => {
              await onConfirm();
              onOpenChange(false);
            }}
          >
            {confirmLabel ?? t('actions.confirm')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}

/** Convenience alias that always applies the danger variant. */
export function DangerDialog(props: Omit<ConfirmDialogProps, 'variant'>): ReactElement {
  return <ConfirmDialog {...props} variant="danger" />;
}
