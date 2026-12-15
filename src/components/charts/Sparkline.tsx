import { useEffect, useRef, useState } from 'react';
import { cn } from '@/shared/utils';
import {
  readChartTokens,
  resolveChartColor,
  subscribeChartThemeChanges,
  toRgba,
} from './echartsRuntime';

export interface SparklineProps {
  readonly values: readonly (number | null)[];
  readonly color?: string;
  readonly min?: number;
  readonly max?: number;
  readonly height?: number;
  readonly className?: string;
}

export function Sparkline({ values, color, min = 0, max, height = 36, className }: SparklineProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [themeRev, setThemeRev] = useState(0);

  useEffect(() => subscribeChartThemeChanges(() => setThemeRev((r) => r + 1)), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return;
      }
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, rect.width, rect.height);

      const tokens = readChartTokens();
      const stroke = resolveChartColor(color, tokens.brandPrimary);

      const numeric = values.filter(
        (v): v is number => typeof v === 'number' && Number.isFinite(v),
      );
      if (numeric.length < 2) {
        return;
      }

      const hi = typeof max === 'number' ? max : Math.max(...numeric, min + 1);
      const lo = min;
      const span = Math.max(hi - lo, 0.0001);

      const padY = 2;
      const plotH = Math.max(rect.height - padY * 2, 4);
      const n = values.length;

      ctx.beginPath();
      let started = false;
      let firstX = 0;
      let lastX = 0;

      for (let i = 0; i < n; i++) {
        const val = values[i];
        if (typeof val !== 'number' || !Number.isFinite(val)) {
          started = false;
          continue;
        }
        const x = n > 1 ? (i / (n - 1)) * rect.width : rect.width;
        const norm = Math.max(0, Math.min(1, (val - lo) / span));
        const y = padY + plotH * (1 - norm);
        if (!started) {
          ctx.moveTo(x, y);
          firstX = x;
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
        lastX = x;
      }

      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      if (started) {
        ctx.lineTo(lastX, rect.height);
        ctx.lineTo(firstX, rect.height);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, 0, 0, rect.height);
        grad.addColorStop(0, toRgba(stroke, tokens.isDark ? 0.24 : 0.18));
        grad.addColorStop(1, toRgba(stroke, 0));
        ctx.fillStyle = grad;
        ctx.fill();
      }
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [color, max, min, themeRev, values]);

  return (
    <canvas
      ref={canvasRef}
      style={{ height }}
      className={cn('block w-full select-none', className)}
    />
  );
}
