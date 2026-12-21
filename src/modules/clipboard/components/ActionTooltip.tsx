import type { ReactElement } from 'react';
import { Kbd, KbdGroup } from '@/components/ui/kbd';
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip';

interface ActionTooltipProps {
  readonly label: string;
  readonly shortcut?: string | readonly string[];
  readonly side?: 'top' | 'bottom' | 'left' | 'right';
  readonly sideOffset?: number;
  readonly children: ReactElement;
}

export function ActionTooltip({
  label,
  shortcut,
  side = 'top',
  sideOffset = 5,
  children,
}: ActionTooltipProps): ReactElement {
  const keys =
    typeof shortcut === 'string'
      ? shortcut
          .split('+')
          .map((s) => s.trim())
          .filter(Boolean)
      : shortcut;

  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup side={side} sideOffset={sideOffset}>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span>{label}</span>
          {keys && keys.length > 0 ? (
            <KbdGroup className="inline-flex items-center gap-0.5">
              {keys.map((k, idx) => (
                <Kbd key={`${k}-${String(idx)}`} className="text-[10px]">
                  {k}
                </Kbd>
              ))}
            </KbdGroup>
          ) : null}
        </span>
      </TooltipPopup>
    </Tooltip>
  );
}
