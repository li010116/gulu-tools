import type { ReactElement } from 'react';
import { AlertCircle, AlertTriangle, Bug, Info, Terminal } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export type LogLevelKind = 'trace' | 'debug' | 'info' | 'warn' | 'error';

export function LogLevelBadge({ level }: { readonly level: string }): ReactElement {
  const norm = level.toLowerCase();
  if (norm === 'error') {
    return (
      <Badge variant="error" className="gap-1 px-1.5 py-0 text-[10px] uppercase">
        <AlertCircle className="size-2.5" />
        ERR
      </Badge>
    );
  }
  if (norm === 'warn') {
    return (
      <Badge variant="warning" className="gap-1 px-1.5 py-0 text-[10px] uppercase">
        <AlertTriangle className="size-2.5" />
        WRN
      </Badge>
    );
  }
  if (norm === 'debug') {
    return (
      <Badge variant="secondary" className="gap-1 px-1.5 py-0 text-[10px] uppercase">
        <Bug className="size-2.5" />
        DBG
      </Badge>
    );
  }
  if (norm === 'trace') {
    return (
      <Badge variant="outline" className="gap-1 px-1.5 py-0 text-[10px] uppercase">
        <Terminal className="size-2.5" />
        TRC
      </Badge>
    );
  }
  return (
    <Badge variant="info" className="gap-1 px-1.5 py-0 text-[10px] uppercase">
      <Info className="size-2.5" />
      INF
    </Badge>
  );
}
