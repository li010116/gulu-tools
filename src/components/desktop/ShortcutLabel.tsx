'use client';

import * as React from 'react';
import { Kbd, KbdGroup } from '@/components/ui/kbd';
import { cn } from '@/shared/utils/cn';

export interface ShortcutLabelProps extends React.HTMLAttributes<HTMLElement> {
  /** 快捷键组合字符串（例如 "Ctrl+Shift+P"）或键帽数组（例如 ["Ctrl", "K"]） */
  keys: string | readonly string[];
  /** 当传入字符串时的分隔符，默认 "+" */
  separator?: string;
}

/**
 * 桌面快捷键展示标签，自动拆分为可访问的 Kbd 按键组合。
 */
export function ShortcutLabel({
  keys,
  separator = '+',
  className,
  ...props
}: ShortcutLabelProps): React.ReactElement {
  const keyTokens = React.useMemo(() => {
    if (Array.isArray(keys)) {
      return keys.map((item) => item.trim()).filter(Boolean);
    }
    return String(keys)
      .split(separator)
      .map((item) => item.trim())
      .filter(Boolean);
  }, [keys, separator]);

  return (
    <KbdGroup
      className={cn('inline-flex items-center gap-0.5', className)}
      data-slot="shortcut-label"
      {...props}
    >
      {keyTokens.map((token, index) => (
        <React.Fragment key={`${token}-${String(index)}`}>
          <Kbd>{token}</Kbd>
        </React.Fragment>
      ))}
    </KbdGroup>
  );
}
