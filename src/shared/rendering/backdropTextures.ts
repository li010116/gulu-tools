import type { ResolvedTheme } from '@/design-system/themes';

export const BACKDROP_TEXTURE_KINDS = [
  'gradient',
  'grid',
  'checkerboard',
  'geometric',
  'labeled-ui',
  'solid',
  'image',
] as const;
export type BackdropTextureKind = (typeof BACKDROP_TEXTURE_KINDS)[number];

/**
 * Generates an SVG-backed local sample image (deterministic, offline-safe, zero remote CDN).
 */
export function buildLocalSampleBackdropSvgUrl(theme: ResolvedTheme): string {
  const bg = theme === 'dark' ? '#0f172a' : '#f1f5f9';
  const c1 = theme === 'dark' ? '#2563eb' : '#3b82f6';
  const c2 = theme === 'dark' ? '#0d9488' : '#14b8a6';
  const c3 = theme === 'dark' ? '#f59e0b' : '#fb923c';
  const stroke = theme === 'dark' ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.14)';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
    <defs>
      <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg}"/>
        <stop offset="55%" stop-color="${c1}" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="${c2}" stop-opacity="0.5"/>
      </linearGradient>
    </defs>
    <rect width="640" height="360" fill="url(#g1)"/>
    <circle cx="150" cy="120" r="88" fill="${c1}" opacity="0.62"/>
    <circle cx="465" cy="105" r="72" fill="${c2}" opacity="0.58"/>
    <rect x="235" y="155" width="210" height="130" rx="22" fill="${c3}" opacity="0.52" transform="rotate(-8 340 220)"/>
    <path d="M0 290 Q 170 210 340 275 T 640 235 L 640 360 L 0 360 Z" fill="${c1}" opacity="0.28"/>
    <g stroke="${stroke}" stroke-width="1.5" fill="none">
      <line x1="0" y1="90" x2="640" y2="90"/>
      <line x1="0" y1="180" x2="640" y2="180"/>
      <line x1="0" y1="270" x2="640" y2="270"/>
      <line x1="160" y1="0" x2="160" y2="360"/>
      <line x1="320" y1="0" x2="320" y2="360"/>
      <line x1="480" y1="0" x2="480" y2="360"/>
    </g>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Draws a controlled local test backdrop onto a 2D canvas so WebGL shaders can sample
 * genuine pixel data without ever scraping arbitrary DOM nodes or OS screens.
 */
export function renderBackdropToCanvas(
  canvas: HTMLCanvasElement,
  kind: BackdropTextureKind,
  theme: ResolvedTheme,
  customImage?: HTMLImageElement | null,
): void {
  const width = Math.max(2, canvas.width);
  const height = Math.max(2, canvas.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }

  const isDark = theme === 'dark';
  ctx.clearRect(0, 0, width, height);

  if (kind === 'solid') {
    ctx.fillStyle = isDark ? '#151b26' : '#e6ebf4';
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (kind === 'image' && customImage && customImage.complete && customImage.naturalWidth > 0) {
    const scale = Math.max(width / customImage.naturalWidth, height / customImage.naturalHeight);
    const drawW = customImage.naturalWidth * scale;
    const drawH = customImage.naturalHeight * scale;
    ctx.drawImage(customImage, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
    return;
  }

  if (kind === 'gradient' || kind === 'image') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    if (isDark) {
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(0.45, '#1d4ed8');
      grad.addColorStop(0.8, '#0f766e');
      grad.addColorStop(1, '#1e293b');
    } else {
      grad.addColorStop(0, '#e0ecff');
      grad.addColorStop(0.45, '#60a5fa');
      grad.addColorStop(0.8, '#2dd4bf');
      grad.addColorStop(1, '#f8fafc');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = isDark ? 'rgba(56, 189, 248, 0.35)' : 'rgba(37, 99, 235, 0.28)';
    ctx.beginPath();
    ctx.arc(width * 0.28, height * 0.35, Math.min(width, height) * 0.28, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isDark ? 'rgba(244, 114, 182, 0.28)' : 'rgba(249, 115, 22, 0.26)';
    ctx.beginPath();
    ctx.arc(width * 0.72, height * 0.65, Math.min(width, height) * 0.24, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (kind === 'grid') {
    ctx.fillStyle = isDark ? '#111622' : '#eef3fa';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = isDark ? 'rgba(96, 165, 250, 0.26)' : 'rgba(37, 99, 235, 0.22)';
    ctx.lineWidth = 1;
    const step = 24;
    for (let x = 0; x <= width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
      ctx.stroke();
    }
    // Diagonal technical accent lines
    ctx.strokeStyle = isDark ? 'rgba(45, 212, 191, 0.55)' : 'rgba(13, 148, 136, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, height * 0.78);
    ctx.lineTo(width * 0.48, height * 0.25);
    ctx.lineTo(width, height * 0.52);
    ctx.stroke();
    return;
  }

  if (kind === 'checkerboard') {
    const cell = 24;
    const cA = isDark ? '#182030' : '#dce5f2';
    const cB = isDark ? '#26334d' : '#f7f9fc';
    for (let y = 0; y < height; y += cell) {
      for (let x = 0; x < width; x += cell) {
        const even = ((x / cell + y / cell) & 1) === 0;
        ctx.fillStyle = even ? cA : cB;
        ctx.fillRect(x, y, cell, cell);
      }
    }
    // Crisp high-contrast stripe to clearly inspect refraction & CA
    ctx.fillStyle = isDark ? '#38bdf8' : '#2563eb';
    ctx.fillRect(width * 0.14, height * 0.46, width * 0.72, 10);
    return;
  }

  if (kind === 'geometric') {
    ctx.fillStyle = isDark ? '#0d1320' : '#edf2fb';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.arc(width * 0.24, height * 0.5, 62, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#14b8a6';
    ctx.beginPath();
    ctx.moveTo(width * 0.52, height * 0.18);
    ctx.lineTo(width * 0.72, height * 0.82);
    ctx.lineTo(width * 0.34, height * 0.82);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(width * 0.68, height * 0.24, 96, 96);
    return;
  }

  // 'labeled-ui': Controlled background with crisp text & structured chrome cards
  ctx.fillStyle = isDark ? '#0f1522' : '#f1f5fc';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = isDark ? '#1e293b' : '#ffffff';
  ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.28)' : 'rgba(15,23,42,0.14)';
  ctx.lineWidth = 1.5;
  ctx.fillRect(24, 24, width - 48, height - 48);
  ctx.strokeRect(24, 24, width - 48, height - 48);

  ctx.fillStyle = isDark ? '#38bdf8' : '#2563eb';
  ctx.fillRect(44, 44, 130, 14);
  ctx.fillStyle = isDark ? '#2dd4bf' : '#0d9488';
  ctx.fillRect(186, 44, 86, 14);

  ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
  ctx.font = '600 18px "Segoe UI Variable", system-ui, sans-serif';
  ctx.fillText('DESKTOP TOOLS // PORT 8080 ACTIVE', 44, 96);

  ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
  ctx.font = '500 14px "Cascadia Code", monospace';
  ctx.fillText('127.0.0.1:443  ->  10.0.12.48:8443   [TLS 1.3]', 44, 128);
  ctx.fillText('IOR 1.28 · FRESNEL · TEXTURE REFRACTION PASS', 44, 156);

  ctx.fillStyle = isDark ? '#334155' : '#e2e8f0';
  ctx.fillRect(44, 180, width - 88, 12);
  ctx.fillStyle = isDark ? '#3b82f6' : '#2563eb';
  ctx.fillRect(44, 180, (width - 88) * 0.68, 12);
}
