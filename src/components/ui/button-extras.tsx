import { Check, Copy } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';
import { useCopyToClipboard } from '@/shared/hooks/useCopyToClipboard';

export interface IconButtonProps extends Omit<ButtonProps, 'size' | 'children'> {
  /** Required accessible name — icon-only controls must always be labelled. */
  readonly label: string;
  readonly icon: ReactNode;
  readonly size?: 'icon-xs' | 'icon-sm' | 'icon' | 'icon-lg';
  /** Show the label as a tooltip (default true). Wrap an ancestor in `TooltipProvider`. */
  readonly tooltip?: boolean;
}

/** Icon-only Button with mandatory accessible label and optional tooltip. */
export function IconButton({
  label,
  icon,
  size = 'icon-sm',
  variant = 'ghost',
  tooltip = true,
  ...props
}: IconButtonProps): ReactElement {
  const button = (
    <Button aria-label={label} size={size} variant={variant} {...props}>
      {icon}
    </Button>
  );
  if (!tooltip) {
    return button;
  }
  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}

export interface CopyButtonProps extends Omit<ButtonProps, 'onClick' | 'children'> {
  readonly value: string;
  readonly onCopied?: (value: string) => void;
  /** Optional visible label; icon-only when omitted. */
  readonly children?: ReactNode;
}

/** Copies `value` to the clipboard and morphs the icon to a check for confirmation. */
export function CopyButton({
  value,
  onCopied,
  children,
  size,
  variant = 'ghost',
  ...props
}: CopyButtonProps): ReactElement {
  const { t } = useTranslation('common');
  const { copied, copy } = useCopyToClipboard();
  const label = copied ? t('actions.copied') : t('actions.copy');

  return (
    <Button
      aria-label={children ? undefined : label}
      size={size ?? (children ? 'sm' : 'icon-sm')}
      variant={variant}
      onClick={async () => {
        if (await copy(value)) {
          onCopied?.(value);
        }
      }}
      {...props}
    >
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      {children ? <span>{copied ? t('actions.copied') : children}</span> : null}
      <span aria-live="polite" className="sr-only">
        {copied ? t('actions.copied') : ''}
      </span>
    </Button>
  );
}
