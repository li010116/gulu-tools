import { Check, Copy, Pause, Play, RotateCcw, Zap } from 'lucide-react';
import { motion } from 'motion/react';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { MotionSystemSection } from '@/app/pages/design-system/MotionSystemSection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/panel';
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';

type EasingPreset = 'standard' | 'emphasized' | 'decelerate' | 'spring';

const EASING_CUBIC: Record<
  Exclude<EasingPreset, 'spring'>,
  readonly [number, number, number, number]
> = {
  standard: [0.2, 0, 0, 1],
  emphasized: [0.22, 1, 0.36, 1],
  decelerate: [0, 0, 0.2, 1],
};

export function MotionStudioPanel({
  portalContainer,
}: {
  readonly portalContainer: HTMLElement | null;
}): ReactElement {
  const { t } = useTranslation('componentLab');

  const [easingMode, setEasingMode] = useState<EasingPreset>('spring');
  const [durationMs, setDurationMs] = useState(240);
  const [delayMs, setDelayMs] = useState(0);
  const [stiffness, setStiffness] = useState(320);
  const [damping, setDamping] = useState(26);
  const [mass, setMass] = useState(1);
  const [translateY, setTranslateY] = useState(28);
  const [scale, setScale] = useState(1.06);
  const [opacity, setOpacity] = useState(1);
  const [forceReduced, setForceReduced] = useState(false);

  const [activeTarget, setActiveTarget] = useState(false);
  const [paused, setPaused] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);
  const [copied, setCopied] = useState(false);

  const effectiveTransition = forceReduced
    ? { duration: 0.01 }
    : easingMode === 'spring'
      ? {
          type: 'spring' as const,
          stiffness,
          damping,
          mass,
          delay: delayMs / 1000,
        }
      : {
          duration: durationMs / 1000,
          delay: delayMs / 1000,
          ease: EASING_CUBIC[easingMode],
        };

  const resetParams = () => {
    setEasingMode('spring');
    setDurationMs(240);
    setDelayMs(0);
    setStiffness(320);
    setDamping(26);
    setMass(1);
    setTranslateY(28);
    setScale(1.06);
    setOpacity(1);
    setForceReduced(false);
  };

  const copyConfig = async () => {
    const json = JSON.stringify(
      {
        easingMode,
        durationMs,
        delayMs,
        stiffness,
        damping,
        mass,
        translateY,
        scale,
        opacity,
        forceReduced,
      },
      null,
      2,
    );
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1300);
    } catch {
      // Ignore clipboard write error.
    }
  };

  return (
    <div className="space-y-(--dt-space-section)">
      <Panel className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-(--dt-font-size-section)">
              {t('motionStudio.playgroundTitle')}
            </h3>
            <p className="text-(--dt-font-size-caption) text-muted-foreground">
              {t('motionStudio.playgroundDesc')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="xs"
              variant="default"
              onClick={() => {
                setPaused(false);
                setActiveTarget((prev) => !prev);
              }}
            >
              <Play aria-hidden="true" className="size-3.5" />
              {t('motionStudio.triggerToggle')}
            </Button>
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                setPaused(false);
                setActiveTarget(false);
                window.setTimeout(() => setActiveTarget(true), 20);
              }}
            >
              <Zap aria-hidden="true" className="size-3.5" />
              {t('motionStudio.interruptTest')}
            </Button>
            <Button size="xs" variant="outline" onClick={() => setPaused((p) => !p)}>
              <Pause aria-hidden="true" className="size-3.5" />
              {paused ? t('motionStudio.resume') : t('motionStudio.pause')}
            </Button>
            <Button size="xs" variant="outline" onClick={() => setReplayNonce((n) => n + 1)}>
              <RotateCcw aria-hidden="true" className="size-3.5" />
              {t('motionStudio.replay')}
            </Button>
            <Button size="xs" variant="ghost" onClick={resetParams}>
              {t('motionStudio.resetParams')}
            </Button>
            <Button size="xs" variant="ghost" onClick={() => void copyConfig()}>
              {copied ? (
                <Check aria-hidden="true" className="size-3.5 text-(--dt-status-success)" />
              ) : (
                <Copy aria-hidden="true" className="size-3.5" />
              )}
              {t('motionStudio.copyConfig')}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_1fr]">
          <div className="flex min-h-44 flex-col items-center justify-center gap-3 rounded-lg border border-(--dt-border-subtle) bg-(--dt-surface-subtle)/60 p-4">
            <motion.div
              key={replayNonce}
              animate={
                paused
                  ? undefined
                  : activeTarget
                    ? { y: -translateY / 2, scale, opacity }
                    : { y: translateY / 2, scale: 1, opacity: Math.min(1, opacity) }
              }
              className="flex h-16 w-48 items-center justify-center rounded-lg border border-(--dt-brand-primary)/40 bg-(--dt-surface-base) font-medium text-(--dt-font-size-body) shadow-sm"
              initial={{ y: translateY / 2, scale: 0.96, opacity: 0.4 }}
              transition={effectiveTransition}
            >
              <span>{activeTarget ? 'Active State' : 'Rest State'}</span>
            </motion.div>

            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Badge size="sm" variant="outline">
                {easingMode}
              </Badge>
              {forceReduced ? (
                <Badge size="sm" variant="warning">
                  Reduced Motion
                </Badge>
              ) : null}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium">{t('motionStudio.easing')}</span>
              <Select
                value={easingMode}
                onValueChange={(v) => {
                  if (v) setEasingMode(v as EasingPreset);
                }}
              >
                <SelectTrigger className="w-36" size="sm">
                  <SelectValue>{easingMode}</SelectValue>
                </SelectTrigger>
                <SelectPopup portalProps={{ container: portalContainer }}>
                  <SelectItem value="spring">spring</SelectItem>
                  <SelectItem value="standard">standard</SelectItem>
                  <SelectItem value="emphasized">emphasized</SelectItem>
                  <SelectItem value="decelerate">decelerate</SelectItem>
                </SelectPopup>
              </Select>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium">{t('motionStudio.reducedToggle')}</span>
              <Switch checked={forceReduced} onCheckedChange={setForceReduced} />
            </div>

            {easingMode === 'spring' ? (
              <>
                <SliderRow
                  label="Stiffness"
                  max={600}
                  min={80}
                  step={10}
                  value={stiffness}
                  onChange={setStiffness}
                />
                <SliderRow
                  label="Damping"
                  max={60}
                  min={6}
                  step={1}
                  value={damping}
                  onChange={setDamping}
                />
                <SliderRow
                  label="Mass"
                  max={3}
                  min={0.4}
                  step={0.1}
                  value={mass}
                  onChange={setMass}
                />
              </>
            ) : (
              <SliderRow
                label="Duration (ms)"
                max={800}
                min={40}
                step={10}
                value={durationMs}
                onChange={setDurationMs}
              />
            )}

            <SliderRow
              label="Delay (ms)"
              max={400}
              min={0}
              step={10}
              value={delayMs}
              onChange={setDelayMs}
            />
            <SliderRow
              label="Translate Y (px)"
              max={80}
              min={0}
              step={2}
              value={translateY}
              onChange={setTranslateY}
            />
            <SliderRow
              label="Scale"
              max={1.3}
              min={0.85}
              step={0.01}
              value={scale}
              onChange={setScale}
            />
          </div>
        </div>
      </Panel>

      <MotionSystemSection portalContainer={portalContainer} />
    </div>
  );
}

function SliderRow({
  label,
  min,
  max,
  step,
  value,
  onChange,
}: {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
  readonly onChange: (next: number) => void;
}): ReactElement {
  return (
    <div className="grid grid-cols-[110px_1fr_44px] items-center gap-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <Slider
        getAriaLabel={() => label}
        max={max}
        min={min}
        step={step}
        value={value}
        onValueChange={(v) => onChange(Array.isArray(v) ? (v[0] ?? value) : v)}
      />
      <span className="text-right font-mono tabular-nums">{value}</span>
    </div>
  );
}
