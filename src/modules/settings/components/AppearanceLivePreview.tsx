import { CheckCircle2, Search, Terminal } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { GlassToolbar } from '@/components/effects';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/ui/panel';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { DENSITY_SPECS, type DensityMode } from '@/design-system/density';

export interface AppearanceLivePreviewProps {
  readonly densityMode: DensityMode;
  readonly accentColor: string;
}

/**
 * Live interactive workbench snippet consuming actual Design Tokens, Accent Color,
 * Typography Scale, Density Tokens, and GlassToolbar components.
 */
export function AppearanceLivePreview({
  densityMode,
  accentColor,
}: AppearanceLivePreviewProps): ReactElement {
  const { t } = useTranslation('settingsCenter');
  const [checked, setChecked] = useState(true);
  const [sampleInput, setSampleInput] = useState('127.0.0.1:8080');

  return (
    <Panel
      actions={
        <Badge className="dt-tabular font-mono" size="sm" variant="outline">
          {densityMode} ({DENSITY_SPECS[densityMode].controlHeightMd}) · {accentColor}
        </Badge>
      }
      title={t('appearance.livePreviewTitle')}
    >
      <div className="space-y-3">
        <GlassToolbar className="flex flex-wrap items-center justify-between gap-2 rounded-(--dt-radius-md) px-3 py-2">
          <div className="flex items-center gap-2">
            <Terminal className="size-4 text-primary" aria-hidden="true" />
            <span className="font-medium text-(--dt-font-size-body) text-foreground">
              {t('appearance.previewToolbarLabel')}
            </span>
            <Badge size="sm" variant="info">
              <CheckCircle2 className="size-3" />
              {t('appearance.previewBadgeActive')}
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <Button size="xs" variant="default">
              {t('appearance.previewPrimaryBtn')}
            </Button>
            <Button size="xs" variant="outline">
              {t('appearance.previewSecondaryBtn')}
            </Button>
          </div>
        </GlassToolbar>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto] md:items-center">
          <div className="flex items-center gap-2">
            <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <Input
              aria-label={t('appearance.previewInputLabel')}
              className="font-mono"
              onChange={(e) => setSampleInput(e.target.value)}
              size="sm"
              value={sampleInput}
            />
          </div>
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-(--dt-font-size-caption) text-foreground">
              <Checkbox checked={checked} onCheckedChange={(v) => setChecked(Boolean(v))} />
              <span>{t('appearance.previewToggleLabel')}</span>
            </label>
            <Switch checked={checked} onCheckedChange={setChecked} />
          </div>
        </div>

        <div className="overflow-hidden rounded-(--dt-radius-md) border border-border/80 bg-(--dt-surface-base)">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('appearance.previewTableColName')}</TableHead>
                <TableHead>{t('appearance.previewTableColEndpoint')}</TableHead>
                <TableHead>{t('appearance.previewTableColStatus')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-medium">desktop-tools</TableCell>
                <TableCell className="dt-tabular font-mono text-muted-foreground">
                  127.0.0.1:1420
                </TableCell>
                <TableCell>
                  <Badge size="sm" variant="success">
                    Listening
                  </Badge>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>
    </Panel>
  );
}
