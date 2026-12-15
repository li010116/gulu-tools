import {
  BookmarkPlus,
  Box,
  Grid3x3,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type {
  LabBackgroundKind,
  SandboxDensityMode,
  SandboxLocaleMode,
  SandboxMaterialMode,
  SandboxMotionMode,
  SandboxThemeMode,
  ViewportPreset,
} from '../registry/labTypes';
import { useComponentLabStore } from '../stores/useComponentLabStore';

export function PreviewToolbar(): ReactElement {
  const { t } = useTranslation('componentLab');
  const sandboxTheme = useComponentLabStore((s) => s.sandboxTheme);
  const sandboxDensity = useComponentLabStore((s) => s.sandboxDensity);
  const sandboxLocale = useComponentLabStore((s) => s.sandboxLocale);
  const sandboxMotion = useComponentLabStore((s) => s.sandboxMotion);
  const sandboxMaterial = useComponentLabStore((s) => s.sandboxMaterial);
  const viewportPreset = useComponentLabStore((s) => s.viewportPreset);
  const customWidth = useComponentLabStore((s) => s.customWidth);
  const customHeight = useComponentLabStore((s) => s.customHeight);
  const backgroundKind = useComponentLabStore((s) => s.backgroundKind);
  const showBoundaries = useComponentLabStore((s) => s.showBoundaries);
  const showGrid = useComponentLabStore((s) => s.showGrid);
  const fullscreenPreview = useComponentLabStore((s) => s.fullscreenPreview);

  const [presetSavedFlash, setPresetSavedFlash] = useState(false);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-(--dt-border-subtle) bg-(--dt-surface-base) px-2.5 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={sandboxTheme}
          onValueChange={(val) => {
            if (val) useComponentLabStore.getState().setSandboxTheme(val as SandboxThemeMode);
          }}
        >
          <SelectTrigger aria-label={t('toolbar.theme')} className="w-34" size="sm">
            <SelectValue>{t(`toolbar.themes.${sandboxTheme}`)}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {(['inherit', 'light', 'dark', 'high-contrast'] as const).map((m) => (
              <SelectItem key={m} value={m}>
                {t(`toolbar.themes.${m}`)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>

        <Select
          value={sandboxDensity}
          onValueChange={(val) => {
            if (val) useComponentLabStore.getState().setSandboxDensity(val as SandboxDensityMode);
          }}
        >
          <SelectTrigger aria-label={t('toolbar.density')} className="w-32" size="sm">
            <SelectValue>{t(`toolbar.densities.${sandboxDensity}`)}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {(['inherit', 'compact', 'standard', 'comfortable'] as const).map((m) => (
              <SelectItem key={m} value={m}>
                {t(`toolbar.densities.${m}`)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>

        <Select
          value={sandboxLocale}
          onValueChange={(val) => {
            if (val) useComponentLabStore.getState().setSandboxLocale(val as SandboxLocaleMode);
          }}
        >
          <SelectTrigger aria-label={t('toolbar.locale')} className="w-34" size="sm">
            <SelectValue>{t(`toolbar.locales.${sandboxLocale}`)}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {(['inherit', 'zh-CN', 'zh-TW', 'en-US', 'pseudo'] as const).map((m) => (
              <SelectItem key={m} value={m}>
                {t(`toolbar.locales.${m}`)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>

        <Select
          value={sandboxMotion}
          onValueChange={(val) => {
            if (val) useComponentLabStore.getState().setSandboxMotion(val as SandboxMotionMode);
          }}
        >
          <SelectTrigger aria-label={t('toolbar.motion')} className="w-32" size="sm">
            <SelectValue>{t(`toolbar.motions.${sandboxMotion}`)}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {(['inherit', 'full', 'reduced', 'off'] as const).map((m) => (
              <SelectItem key={m} value={m}>
                {t(`toolbar.motions.${m}`)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>

        <Select
          value={sandboxMaterial}
          onValueChange={(val) => {
            if (val) useComponentLabStore.getState().setSandboxMaterial(val as SandboxMaterialMode);
          }}
        >
          <SelectTrigger aria-label={t('toolbar.material')} className="w-32" size="sm">
            <SelectValue>{t(`toolbar.materials.${sandboxMaterial}`)}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {(['inherit', 'solid', 'css-glass', 'glsl-glass'] as const).map((m) => (
              <SelectItem key={m} value={m}>
                {t(`toolbar.materials.${m}`)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>

        <Select
          value={viewportPreset}
          onValueChange={(val) => {
            if (val) useComponentLabStore.getState().setViewportPreset(val as ViewportPreset);
          }}
        >
          <SelectTrigger aria-label={t('toolbar.viewport')} className="w-32" size="sm">
            <SelectValue>{t(`toolbar.viewports.${viewportPreset}`)}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {(
              [
                'auto',
                '800x600',
                '1024x768',
                '1280x800',
                '1440x900',
                '1920x1080',
                'custom',
              ] as const
            ).map((v) => (
              <SelectItem key={v} value={v}>
                {t(`toolbar.viewports.${v}`)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>

        {viewportPreset === 'custom' ? (
          <div className="flex items-center gap-1">
            <Input
              aria-label={t('toolbar.customWidth')}
              className="w-18 font-mono text-xs tabular-nums"
              max={2560}
              min={320}
              type="number"
              value={customWidth}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) {
                  useComponentLabStore.getState().setCustomViewportSize(n, customHeight);
                }
              }}
            />
            <span className="text-xs text-muted-foreground">×</span>
            <Input
              aria-label={t('toolbar.customHeight')}
              className="w-18 font-mono text-xs tabular-nums"
              max={1600}
              min={240}
              type="number"
              value={customHeight}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) {
                  useComponentLabStore.getState().setCustomViewportSize(customWidth, n);
                }
              }}
            />
          </div>
        ) : null}

        <Select
          value={backgroundKind}
          onValueChange={(val) => {
            if (val) useComponentLabStore.getState().setBackgroundKind(val as LabBackgroundKind);
          }}
        >
          <SelectTrigger aria-label={t('toolbar.background')} className="w-32" size="sm">
            <SelectValue>{t(`toolbar.backgrounds.${backgroundKind}`)}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {(
              ['app-canvas', 'solid', 'grid', 'checkerboard', 'gradient', 'local-image'] as const
            ).map((bg) => (
              <SelectItem key={bg} value={bg}>
                {t(`toolbar.backgrounds.${bg}`)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <Button
          aria-pressed={showBoundaries}
          size="xs"
          title={t('toolbar.boundaries')}
          variant={showBoundaries ? 'secondary' : 'ghost'}
          onClick={() => useComponentLabStore.getState().setShowBoundaries(!showBoundaries)}
        >
          <Box aria-hidden="true" className="size-3.5" />
          {t('toolbar.boundariesShort')}
        </Button>

        <Button
          aria-pressed={showGrid}
          size="xs"
          title={t('toolbar.grid')}
          variant={showGrid ? 'secondary' : 'ghost'}
          onClick={() => useComponentLabStore.getState().setShowGrid(!showGrid)}
        >
          <Grid3x3 aria-hidden="true" className="size-3.5" />
          {t('toolbar.gridShort')}
        </Button>

        <Button
          size="xs"
          title={t('toolbar.remount')}
          variant="ghost"
          onClick={() => useComponentLabStore.getState().triggerRemount()}
        >
          <RefreshCw aria-hidden="true" className="size-3.5" />
          {t('toolbar.remountShort')}
        </Button>

        <Button
          size="xs"
          title={t('toolbar.savePreset')}
          variant="ghost"
          onClick={() => {
            useComponentLabStore
              .getState()
              .saveCurrentPreset(`${sandboxTheme}/${sandboxDensity}/${sandboxLocale}`);
            setPresetSavedFlash(true);
            window.setTimeout(() => setPresetSavedFlash(false), 1200);
          }}
        >
          <BookmarkPlus aria-hidden="true" className="size-3.5" />
          {presetSavedFlash ? t('toolbar.saved') : t('toolbar.savePresetShort')}
        </Button>

        <Button
          size="xs"
          title={t('toolbar.resetSandbox')}
          variant="ghost"
          onClick={() => useComponentLabStore.getState().resetSandboxEnvironment()}
        >
          <RotateCcw aria-hidden="true" className="size-3.5" />
          {t('toolbar.resetShort')}
        </Button>

        <Button
          aria-pressed={fullscreenPreview}
          size="icon-xs"
          title={fullscreenPreview ? t('toolbar.exitFullscreen') : t('toolbar.fullscreen')}
          variant="outline"
          onClick={() => useComponentLabStore.getState().setFullscreenPreview(!fullscreenPreview)}
        >
          {fullscreenPreview ? (
            <Minimize2 aria-hidden="true" className="size-3.5" />
          ) : (
            <Maximize2 aria-hidden="true" className="size-3.5" />
          )}
        </Button>
      </div>
    </div>
  );
}
