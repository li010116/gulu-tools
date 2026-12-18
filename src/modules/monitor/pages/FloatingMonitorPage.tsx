import { listen } from '@tauri-apps/api/event';
import {
  Activity,
  Blend,
  Droplets,
  Snowflake,
  ArrowDown,
  ArrowUp,
  Check,
  Contrast,
  LayoutGrid,
  MousePointerClick,
  Pin,
  PinOff,
  RotateCcw,
  SlidersHorizontal,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactElement,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkline } from '@/components/charts';
import { GlassIconButton, GlassSurface } from '@/components/effects';
import { Icon } from '@/components/icons';
import { toastManager } from '@/components/ui/toast';
import { useMaterialPreference } from '@/design-system/materials';
import { useWindowVisibility } from '@/design-system/motion';
import { translateDynamicKey } from '@/i18n';
import { formatNetworkRate, formatPercent } from '@/i18n/formatters';
import { UtilityWindowLayout } from '@/layouts/utility-window/UtilityWindowLayout';
import { formatAppError, normalizeAppError } from '@/shared/errors';
import { invokeWindowSetIgnoreCursorEvents, isTauriRuntime } from '@/shared/ipc';
import {
  startNativeWindowResize,
  WINDOW_KIND_SPECS,
  type WindowResizeDirection,
} from '@/shared/window';
import { useLocaleStore, useSettingsStore, useThemeStore, useWindowStore } from '@/stores';
import { readMonitorModuleSettings } from '../settings/registerMonitorSettings';
import { attachMonitorSubscriber, useMonitorStore } from '../stores/useMonitorStore';
import type {
  FloatingMonitorOptics,
  FloatingMonitorPrefs,
  FloatingMonitorStyle,
} from '../types/monitorTypes';

type ToolbarOptics = FloatingMonitorOptics;

const opticsControls = {
  frost: { icon: Snowflake },
  blur: { icon: Blend },
  clear: { icon: Droplets },
} as const;

const OPTICS_ORDER: readonly ToolbarOptics[] = ['frost', 'blur', 'clear'];

const nextStyle: Record<FloatingMonitorStyle, FloatingMonitorStyle> = {
  bar: 'mini-chart',
  'mini-chart': 'compact',
  compact: 'panel',
  panel: 'bar',
};

const RESIZE_HANDLES: readonly {
  readonly dir: WindowResizeDirection;
  readonly edge: string;
}[] = [
  { dir: 'North', edge: 'n' },
  { dir: 'South', edge: 's' },
  { dir: 'East', edge: 'e' },
  { dir: 'West', edge: 'w' },
  { dir: 'NorthWest', edge: 'nw' },
  { dir: 'NorthEast', edge: 'ne' },
  { dir: 'SouthWest', edge: 'sw' },
  { dir: 'SouthEast', edge: 'se' },
];

function MonitorAction({
  icon,
  label,
  onClick,
  pressed,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  pressed?: boolean;
}) {
  return (
    <GlassIconButton
      label={label}
      title={label}
      tooltip={false}
      icon={<Icon icon={icon} size={20} />}
      onClick={onClick}
      aria-pressed={pressed}
    />
  );
}

function Readings({ mode }: { mode: FloatingMonitorStyle }) {
  const { t } = useTranslation('monitor');
  const locale = useLocaleStore((s) => s.formattingLocale);
  const sample = useMonitorStore((s) => s.latestSample);
  const series = useMonitorStore((s) => s.liveSeries);
  const visible = useWindowVisibility();
  const refreshNow = useMonitorStore((s) => s.refreshNow);

  useEffect(() => {
    if (!visible) return;
    const detach = attachMonitorSubscriber('floating-monitor', 1000, true);
    void refreshNow();
    return detach;
  }, [refreshNow, visible]);

  const metrics = [
    { label: t('floating.cpu'), value: sample?.cpu.totalPercent, history: series.cpuTotal },
    { label: t('floating.ram'), value: sample?.memory.usagePercent, history: series.memPercent },
    {
      label: t('floating.gpu'),
      value: sample?.gpus[0]?.totalUtilizationPercent,
      history: series.gpuPercent,
    },
  ];
  const rates = [
    { label: t('network.download'), icon: ArrowDown, value: sample?.totalNetDownBps },
    { label: t('network.upload'), icon: ArrowUp, value: sample?.totalNetUpBps },
  ];

  return (
    <div
      className="dt-monitor-readings"
      data-tauri-drag-region
      data-mode={mode}
      title={t('floating.dragHint')}
    >
      {metrics.map(({ label, value, history }) => (
        <div key={label} className="dt-monitor-stat">
          <span>{label}</span>
          <strong>
            {value == null
              ? '—'
              : formatPercent(value, locale, { isRatio: false, maximumFractionDigits: 0 })}
          </strong>
          {mode === 'mini-chart' && (
            <Sparkline values={history} color="var(--dt-monitor-trend)" max={100} height={14} />
          )}
          {mode === 'panel' && value != null && (
            <meter min={0} max={100} value={value} aria-label={label} />
          )}
        </div>
      ))}
      <div className="dt-monitor-rates">
        {rates.map(({ label, icon, value }) => (
          <div key={label}>
            <Icon icon={icon} size={14} label={label} />
            <span>
              {value == null ? '—' : formatNetworkRate(value, locale, { maximumFractionDigits: 1 })}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FloatingMonitorPage(): ReactElement {
  const { t } = useTranslation('monitor');
  const theme = useThemeStore((s) => s.resolvedTheme);
  const prefs = useSettingsStore((s) => s.moduleSettings);
  const defaults = readMonitorModuleSettings(prefs).floatingPrefs;
  const alwaysOnTop = useWindowStore((s) => s.currentWindow.alwaysOnTop);
  const { setAlwaysOnTop, setWindowBounds, openWindow, closeWindow } = useWindowStore.getState();
  const material = useMaterialPreference();
  const [style, setStyle] = useState<FloatingMonitorStyle>();
  const [preferredOptics, setPreferredOptics] = useState<ToolbarOptics>();
  const [opacity, setOpacity] = useState<number>();
  const [controls, setControls] = useState(false);
  const [clickThrough, setClickThrough] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const opacitySaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingOpacity = useRef<number | null>(null);
  const mode = style ?? defaults.style;
  const optics = preferredOptics ?? defaults.optics;
  const opacityPercent = Math.round((opacity ?? defaults.opacity) * 100);
  const solid =
    material.effectiveQuality === 'off' || material.highContrast || material.forcedColors;
  const nextOptics =
    OPTICS_ORDER[(OPTICS_ORDER.indexOf(optics) + 1) % OPTICS_ORDER.length] ?? 'frost';

  const persistFloatingPrefs = (patch: Partial<FloatingMonitorPrefs>) => {
    const currentConfig = readMonitorModuleSettings(useSettingsStore.getState().moduleSettings);
    void useSettingsStore.getState().updateModuleConfig('monitor', {
      ...currentConfig,
      floatingPrefs: {
        ...currentConfig.floatingPrefs,
        ...patch,
      },
    });
  };

  const flushOpacitySave = () => {
    if (opacitySaveTimer.current !== null) {
      clearTimeout(opacitySaveTimer.current);
      opacitySaveTimer.current = null;
    }
    if (pendingOpacity.current !== null) {
      const value = pendingOpacity.current;
      pendingOpacity.current = null;
      persistFloatingPrefs({ opacity: value });
    }
  };

  useEffect(() => {
    return () => {
      if (opacitySaveTimer.current !== null) {
        clearTimeout(opacitySaveTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    const unlisten = listen<string>('app:command-triggered', ({ payload }) => {
      if (payload === 'monitor.restoreFloatingInput') setClickThrough(false);
    });
    return () => {
      void unlisten.then((dispose) => dispose()).catch(() => {});
    };
  }, []);

  const showReadings = () => {
    setControls(false);
    toggle.current?.focus();
  };

  const resetWindowSize = async () => {
    if (!isTauriRuntime()) return;
    const { defaultWidth, defaultHeight } = WINDOW_KIND_SPECS['floating-monitor'];
    const { x, y } = useWindowStore.getState().currentWindow.bounds;
    await setWindowBounds({
      label: 'floating-monitor',
      x,
      y,
      width: defaultWidth,
      height: defaultHeight,
    });
  };

  const handleResizeMouseDown = (
    event: MouseEvent<HTMLDivElement>,
    direction: WindowResizeDirection,
  ) => {
    if (event.button !== 0 || clickThrough) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.detail >= 2) {
      void resetWindowSize();
      return;
    }
    void startNativeWindowResize(direction);
  };

  const enableClickThrough = async () => {
    if (!isTauriRuntime()) return;
    try {
      await invokeWindowSetIgnoreCursorEvents(true, 'floating-monitor');
      setClickThrough(true);
      showReadings();
    } catch (error) {
      const { code, message, hint } = formatAppError(normalizeAppError(error), translateDynamicKey);
      if (code !== 'CANCELLED')
        toastManager.add({ type: 'error', title: message, description: hint });
    }
  };

  const toggleLabel = controls ? t('floating.back') : t('floating.controls');
  const mainLabel = clickThrough ? t('floating.clickThroughActiveHint') : t('floating.showMain');
  const resizeHint = t('floating.resizeHint');
  const switchOptics = controls && !solid;
  const optic = opticsControls[optics];
  const homeLabel = switchOptics
    ? t('floating.switchGlass', {
        current: t(`floating.glass.${optics}`),
        next: t(`floating.glass.${nextOptics}`),
      })
    : mainLabel;

  return (
    <UtilityWindowLayout overlay title={t('floating.title')}>
      <div className="dt-monitor-shell">
        <GlassSurface
          className="dt-monitor-glass"
          shape="rounded-rect"
          theme={theme}
          preset="floating-glass"
          data-optics={optics}
          data-dynamic-lighting={material.dynamicLightingEnabled || undefined}
          borderRadiusPx={24}
          style={{ '--dt-monitor-glass-strength': opacityPercent / 100 } as CSSProperties}
          onPointerEnter={() => {
            if (clickThrough) setClickThrough(false);
          }}
          onPointerMove={(event) => {
            if (!material.dynamicLightingEnabled || solid || event.pointerType === 'touch') return;
            const { currentTarget, clientX, clientY } = event;
            const { left, top } = currentTarget.getBoundingClientRect();
            currentTarget.style.setProperty('--dt-monitor-glint-x', `${clientX - left}px`);
            currentTarget.style.setProperty('--dt-monitor-glint-y', `${clientY - top}px`);
          }}
          onPointerLeave={(event) => {
            event.currentTarget.style.removeProperty('--dt-monitor-glint-x');
            event.currentTarget.style.removeProperty('--dt-monitor-glint-y');
          }}
          onKeyDown={(event) => {
            if (controls && event.key === 'Escape') showReadings();
          }}
        >
          <div className="dt-monitor-row" data-tauri-drag-region>
            <GlassIconButton
              className="dt-monitor-home"
              label={homeLabel}
              title={homeLabel}
              tooltip={false}
              icon={
                <Icon
                  icon={switchOptics ? optic.icon : clickThrough ? MousePointerClick : Activity}
                  size={22}
                />
              }
              onClick={() => {
                if (switchOptics) {
                  setPreferredOptics(nextOptics);
                  persistFloatingPrefs({ optics: nextOptics });
                } else {
                  void openWindow({ kind: 'main', route: '/monitor' });
                }
              }}
            />
            <div className={controls ? 'hidden' : 'contents'}>
              <Readings mode={mode} />
            </div>
            {controls && (
              <div className="dt-monitor-actions" data-tauri-drag-region>
                <label className="dt-monitor-opacity" title={t('floating.opacity')}>
                  <Icon icon={Contrast} size={16} />
                  <input
                    type="range"
                    min={45}
                    max={100}
                    value={opacityPercent}
                    disabled={solid}
                    onChange={(e) => {
                      const nextOpacity = e.target.valueAsNumber / 100;
                      setOpacity(nextOpacity);
                      pendingOpacity.current = nextOpacity;
                      if (opacitySaveTimer.current !== null) {
                        clearTimeout(opacitySaveTimer.current);
                      }
                      opacitySaveTimer.current = setTimeout(() => {
                        flushOpacitySave();
                      }, 180);
                    }}
                    onPointerUp={flushOpacitySave}
                    onBlur={flushOpacitySave}
                    aria-label={t('floating.opacity')}
                  />
                </label>
                <MonitorAction
                  icon={alwaysOnTop ? Pin : PinOff}
                  label={alwaysOnTop ? t('floating.unpin') : t('floating.pin')}
                  onClick={() => {
                    const nextPinned = !alwaysOnTop;
                    void setAlwaysOnTop(nextPinned, 'floating-monitor');
                    persistFloatingPrefs({ alwaysOnTop: nextPinned });
                  }}
                  pressed={alwaysOnTop}
                />
                <MonitorAction
                  icon={LayoutGrid}
                  label={t('floating.cycleStyle')}
                  onClick={() => {
                    const next = nextStyle[mode];
                    setStyle(next);
                    persistFloatingPrefs({ style: next });
                    showReadings();
                  }}
                />
                <MonitorAction
                  icon={RotateCcw}
                  label={t('floating.resetSize')}
                  onClick={() => {
                    void resetWindowSize();
                    showReadings();
                  }}
                />
                <MonitorAction
                  icon={MousePointerClick}
                  label={t('floating.clickThroughHint')}
                  onClick={() => void enableClickThrough()}
                />
                <MonitorAction
                  icon={X}
                  label={t('floating.close')}
                  onClick={() => {
                    flushOpacitySave();
                    void closeWindow('floating-monitor');
                  }}
                />
              </div>
            )}
            <GlassIconButton
              ref={toggle}
              className="dt-monitor-toggle"
              label={toggleLabel}
              title={toggleLabel}
              tooltip={false}
              icon={<Icon icon={controls ? Check : SlidersHorizontal} size={18} />}
              aria-expanded={controls}
              onClick={() => setControls(!controls)}
            />
          </div>
        </GlassSurface>
        {!clickThrough &&
          RESIZE_HANDLES.map(({ dir, edge }) => (
            <div
              key={dir}
              className="dt-monitor-resize"
              data-edge={edge}
              title={resizeHint}
              aria-hidden="true"
              onMouseDown={(event) => handleResizeMouseDown(event, dir)}
            />
          ))}
        {!clickThrough && <span className="dt-monitor-resize-grip" aria-hidden="true" />}
      </div>
    </UtilityWindowLayout>
  );
}
