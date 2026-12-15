import { Accessibility, AlertTriangle, CheckCircle2, Eye, ScanSearch } from 'lucide-react';
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { translateDynamicKey } from '@/i18n';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog';
import { Panel } from '@/components/ui/panel';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useComponentLabStore } from '../stores/useComponentLabStore';

interface AccessibilityLabStudioProps {
  readonly portalContainer: HTMLElement | null;
}

interface A11yIssueItem {
  readonly id: string;
  readonly category: 'missing-name' | 'small-target';
  readonly elementTag: string;
  readonly detail: string;
}

interface ContrastPair {
  readonly labelKey: string;
  readonly fgCssVar: string;
  readonly bgCssVar: string;
  readonly ratio: number;
}

function parseCssColorToRgb(value: string): readonly [number, number, number] | null {
  const match = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (match) {
    return [Number(match[1]), Number(match[2]), Number(match[3])];
  }
  const hex = value.trim().match(/^#([0-9a-f]{6})$/i);
  const raw = hex?.[1];
  if (raw) {
    return [
      Number.parseInt(raw.slice(0, 2), 16),
      Number.parseInt(raw.slice(2, 4), 16),
      Number.parseInt(raw.slice(4, 6), 16),
    ];
  }
  return null;
}

function relativeLuminance(rgb: readonly [number, number, number]): number {
  const [r = 0, g = 0, b = 0] = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function AccessibilityLabStudio({
  portalContainer,
}: AccessibilityLabStudioProps): ReactElement {
  const { t } = useTranslation(['componentLab', 'common']);
  const sandboxTheme = useComponentLabStore((s) => s.sandboxTheme);
  const setSandboxTheme = useComponentLabStore((s) => s.setSandboxTheme);

  const [issues, setIssues] = useState<readonly A11yIssueItem[]>([]);
  const [focusableCount, setFocusableCount] = useState<number>(0);
  const [scanExecuted, setScanExecuted] = useState<boolean>(false);
  const [contrastPairs, setContrastPairs] = useState<readonly ContrastPair[]>([]);
  const [focusDialogOpen, setFocusDialogOpen] = useState<boolean>(false);
  const [activeTagLabel, setActiveTagLabel] = useState<string>('—');
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const runDomScan = useCallback(() => {
    const root = portalContainer ?? document.body;
    const interactive = root.querySelectorAll<HTMLElement>(
      'button, a[href], input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])',
    );
    const detected: A11yIssueItem[] = [];

    interactive.forEach((el, index) => {
      const rect = el.getBoundingClientRect();
      const accessibleName = (
        el.getAttribute('aria-label') ||
        el.getAttribute('aria-labelledby') ||
        el.getAttribute('title') ||
        el.textContent ||
        ''
      ).trim();

      if (!accessibleName && el.tagName !== 'INPUT') {
        detected.push({
          id: `missing-${index}`,
          category: 'missing-name',
          elementTag: el.tagName.toLowerCase(),
          detail: el.className.slice(0, 60) || el.tagName.toLowerCase(),
        });
      }

      if (rect.width > 0 && rect.height > 0 && (rect.width < 24 || rect.height < 24)) {
        detected.push({
          id: `target-${index}`,
          category: 'small-target',
          elementTag: el.tagName.toLowerCase(),
          detail: `${Math.round(rect.width)}x${Math.round(rect.height)}px`,
        });
      }
    });

    const probe = document.createElement('div');
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    root.appendChild(probe);

    const measurePair = (labelKey: string, fgVar: string, bgVar: string): ContrastPair => {
      probe.style.color = `var(${fgVar})`;
      probe.style.backgroundColor = `var(${bgVar})`;
      const computed = getComputedStyle(probe);
      const fgRgb = parseCssColorToRgb(computed.color) ?? [15, 23, 42];
      const bgRgb = parseCssColorToRgb(computed.backgroundColor) ?? [255, 255, 255];
      return {
        labelKey,
        fgCssVar: fgVar,
        bgCssVar: bgVar,
        ratio: Number(contrastRatio(fgRgb, bgRgb).toFixed(2)),
      };
    };

    const measuredPairs = [
      measurePair('primaryText', '--foreground', '--background'),
      measurePair('mutedText', '--muted-foreground', '--background'),
      measurePair('primaryAction', '--primary-foreground', '--primary'),
    ];
    root.removeChild(probe);

    setFocusableCount(interactive.length);
    setIssues(detected.slice(0, 30));
    setContrastPairs(measuredPairs);
    setScanExecuted(true);
  }, [portalContainer]);

  return (
    <div
      className="space-y-(--dt-space-section)"
      onFocusCapture={(event) => {
        const target = event.target as HTMLElement;
        setActiveTagLabel(
          `${target.tagName.toLowerCase()}${target.getAttribute('aria-label') ? ` (${target.getAttribute('aria-label')})` : ''}`,
        );
      }}
    >
      <Panel className="space-y-4 p-(--dt-space-panel)">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Accessibility className="size-4 text-primary" aria-hidden="true" />
              <h3 className="font-semibold text-(--dt-font-size-section) text-foreground">
                {t('componentLab:accessibility.title')}
              </h3>
              <Badge variant="outline">{sandboxTheme}</Badge>
            </div>
            <p className="text-muted-foreground text-(--dt-font-size-secondary)">
              {t('componentLab:accessibility.description')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={sandboxTheme === 'high-contrast' ? 'default' : 'outline'}
              onClick={() =>
                setSandboxTheme(sandboxTheme === 'high-contrast' ? 'inherit' : 'high-contrast')
              }
            >
              <Eye className="size-3.5" aria-hidden="true" />
              {t('componentLab:accessibility.toggleHighContrast')}
            </Button>
            <Button
              size="sm"
              variant={sandboxTheme === 'dark' ? 'default' : 'outline'}
              onClick={() => setSandboxTheme(sandboxTheme === 'dark' ? 'inherit' : 'dark')}
            >
              <Eye className="size-3.5" aria-hidden="true" />
              {t('componentLab:accessibility.toggleDarkCheck')}
            </Button>
            <Button size="sm" onClick={runDomScan}>
              <ScanSearch className="size-3.5" aria-hidden="true" />
              {t('componentLab:accessibility.runScan')}
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-(--dt-radius-md) border border-border bg-card p-3">
            <div className="text-muted-foreground text-xs">
              {t('componentLab:accessibility.focusableNodes')}
            </div>
            <div className="mt-1 font-semibold font-mono text-lg text-foreground tabular-nums">
              {scanExecuted ? focusableCount : '—'}
            </div>
          </div>
          <div className="rounded-(--dt-radius-md) border border-border bg-card p-3">
            <div className="text-muted-foreground text-xs">
              {t('componentLab:accessibility.findingsCount')}
            </div>
            <div className="mt-1 font-semibold font-mono text-lg text-foreground tabular-nums">
              {scanExecuted ? issues.length : '—'}
            </div>
          </div>
          <div className="rounded-(--dt-radius-md) border border-border bg-card p-3">
            <div className="text-muted-foreground text-xs">
              {t('componentLab:accessibility.lastFocused')}
            </div>
            <div className="mt-1 truncate font-mono text-xs text-foreground">{activeTagLabel}</div>
          </div>
        </div>
      </Panel>

      <Panel className="space-y-3 p-(--dt-space-panel)">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-sm text-foreground">
            {t('componentLab:accessibility.focusRestoreTestTitle')}
          </h4>
          <Button
            ref={triggerRef}
            size="sm"
            variant="outline"
            onClick={() => setFocusDialogOpen(true)}
          >
            {t('componentLab:accessibility.openFocusDialog')}
          </Button>
        </div>
        <p className="text-muted-foreground text-xs">
          {t('componentLab:accessibility.disclaimer')}
        </p>
      </Panel>

      {contrastPairs.length > 0 && (
        <Panel className="space-y-3 p-(--dt-space-panel)">
          <h4 className="font-semibold text-sm text-foreground">
            {t('componentLab:accessibility.contrastTableTitle')}
          </h4>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('componentLab:accessibility.colPair')}</TableHead>
                <TableHead>{t('componentLab:accessibility.colRatio')}</TableHead>
                <TableHead>{t('componentLab:accessibility.colResult')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contrastPairs.map((pair) => (
                <TableRow key={pair.labelKey}>
                  <TableCell className="text-xs">
                    {translateDynamicKey(`componentLab:accessibility.pairs.${pair.labelKey}`)}
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">{pair.ratio}:1</TableCell>
                  <TableCell>
                    <Badge variant={pair.ratio >= 4.5 ? 'success' : 'warning'}>
                      {pair.ratio >= 4.5 ? 'WCAG AA Pass' : 'Below 4.5:1'}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>
      )}

      {scanExecuted && (
        <Panel className="space-y-3 p-(--dt-space-panel)">
          <div className="flex items-center gap-2">
            {issues.length === 0 ? (
              <CheckCircle2 className="size-4 text-emerald-500" aria-hidden="true" />
            ) : (
              <AlertTriangle className="size-4 text-amber-500" aria-hidden="true" />
            )}
            <h4 className="font-semibold text-sm text-foreground">
              {t('componentLab:accessibility.scanResultsTitle')}
            </h4>
          </div>
          {issues.length === 0 ? (
            <p className="text-muted-foreground text-xs">
              {t('componentLab:accessibility.noFindings')}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('componentLab:accessibility.colCategory')}</TableHead>
                  <TableHead>{t('componentLab:accessibility.colElement')}</TableHead>
                  <TableHead>{t('componentLab:accessibility.colDetail')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {issues.map((issue) => (
                  <TableRow key={issue.id}>
                    <TableCell>
                      <Badge variant="warning">{issue.category}</Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{issue.elementTag}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {issue.detail}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      )}

      <Dialog open={focusDialogOpen} onOpenChange={setFocusDialogOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>{t('componentLab:accessibility.focusDialogTitle')}</DialogTitle>
            <DialogDescription>
              {t('componentLab:accessibility.focusDialogDescription')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              size="sm"
              onClick={() => {
                setFocusDialogOpen(false);
                queueMicrotask(() => triggerRef.current?.focus());
              }}
            >
              {t('common:actions.close')}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
