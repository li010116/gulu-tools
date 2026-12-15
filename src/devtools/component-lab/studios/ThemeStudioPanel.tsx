import { Check, Copy, RotateCcw } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/ui/panel';
import { Switch } from '@/components/ui/switch';
import { ACCENT_PRESETS, type AccentPresetId } from '@/design-system/themes';
import { useSettingsStore, useThemeStore } from '@/stores';

export function ThemeStudioPanel(): ReactElement {
  const { t } = useTranslation(['componentLab', 'common']);
  const [previewAccent, setPreviewAccent] = useState<AccentPresetId>('cobalt');
  const [confirmApplyOpen, setConfirmApplyOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const exportThemeConfig = JSON.stringify(
    {
      accentPreset: previewAccent,
      modes: ['light', 'dark', 'high-contrast'],
    },
    null,
    2,
  );

  const handleCopyTheme = async () => {
    try {
      await navigator.clipboard.writeText(exportThemeConfig);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Ignore clipboard write errors.
    }
  };

  return (
    <div className="space-y-(--dt-space-section)">
      <Alert variant="info">
        <AlertTitle>{t('themeStudio.isolatedTitle')}</AlertTitle>
        <AlertDescription>{t('themeStudio.isolatedDesc')}</AlertDescription>
      </Alert>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-(--dt-border-subtle) bg-(--dt-surface-base) p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-(--dt-font-size-caption)">
            {t('themeStudio.accentTesterLabel')}
          </span>
          {ACCENT_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              size="xs"
              variant={previewAccent === preset.id ? 'default' : 'outline'}
              onClick={() => setPreviewAccent(preset.id)}
            >
              {preset.id}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <Button size="xs" variant="outline" onClick={() => setPreviewAccent('cobalt')}>
            <RotateCcw aria-hidden="true" className="size-3.5" />
            {t('themeStudio.resetPreview')}
          </Button>
          <Button size="xs" variant="outline" onClick={() => void handleCopyTheme()}>
            {copied ? (
              <Check aria-hidden="true" className="size-3.5 text-(--dt-status-success)" />
            ) : (
              <Copy aria-hidden="true" className="size-3.5" />
            )}
            {t('themeStudio.copyConfig')}
          </Button>
          <Button size="xs" variant="default" onClick={() => setConfirmApplyOpen(true)}>
            {t('themeStudio.applyToApp')}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {(
          [
            { key: 'light', theme: 'light', contrast: 'normal', label: 'Light' },
            { key: 'dark', theme: 'dark', contrast: 'normal', label: 'Dark' },
            { key: 'high', theme: 'light', contrast: 'high', label: 'High Contrast' },
          ] as const
        ).map((card) => (
          <div
            key={card.key}
            className={`space-y-3 rounded-xl border border-(--dt-border-default) bg-(--dt-surface-canvas) p-4 text-foreground ${card.theme === 'dark' ? 'dark' : ''}`}
            data-accent={previewAccent}
            data-contrast={card.contrast}
            data-theme={card.theme}
            style={{ colorScheme: card.theme }}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-(--dt-font-size-body)">{card.label}</span>
              <Badge size="sm" variant="outline">
                {previewAccent}
              </Badge>
            </div>

            <Panel className="space-y-3 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="default">
                  Primary
                </Button>
                <Button size="sm" variant="outline">
                  Outline
                </Button>
                <Switch checked />
              </div>
              <Input defaultValue="http://127.0.0.1:8080" />
              <div className="flex flex-wrap gap-1.5">
                <Badge size="sm" variant="success">
                  Success
                </Badge>
                <Badge size="sm" variant="warning">
                  Warning
                </Badge>
                <Badge size="sm" variant="error">
                  Error
                </Badge>
                <Badge size="sm" variant="info">
                  Info
                </Badge>
              </div>
            </Panel>
          </div>
        ))}
      </div>

      <ConfirmDialog
        confirmLabel={t('common:actions.confirm')}
        description={t('themeStudio.applyConfirmDesc', { accent: previewAccent })}
        open={confirmApplyOpen}
        title={t('themeStudio.applyConfirmTitle')}
        onConfirm={async () => {
          await useSettingsStore.getState().updateAppearance({ accentColor: previewAccent });
          await useThemeStore.getState().setThemeMode(useThemeStore.getState().mode);
        }}
        onOpenChange={setConfirmApplyOpen}
      />
    </div>
  );
}
