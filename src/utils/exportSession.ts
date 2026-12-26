import type {
  BoardMode,
  GestureEventLog,
  SensorKey,
  SessionExportPayload,
  Stroke,
  TrackingTelemetry,
} from '../types.ts';
import { renderAllStrokes } from './smoothing.ts';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function drawBoardBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  boardMode: BoardMode,
  video?: HTMLVideoElement | null,
): void {
  if (boardMode === 'camera' && video && video.readyState >= 2) {
    ctx.save();
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, width, height);
    // Match object-fit: cover and horizontal mirror
    const vw = video.videoWidth || width;
    const vh = video.videoHeight || height;
    const scale = Math.max(width / vw, height / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    const dx = (width - dw) / 2;
    const dy = (height - dh) / 2;
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, dx, dy, dw, dh);
    ctx.restore();
    return;
  }

  if (boardMode === 'blank-light') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
    ctx.lineWidth = 1;
    const step = 36;
    ctx.beginPath();
    for (let x = step; x < width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = step; y < height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
    return;
  }

  // Dark neon studio board
  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    width * 0.08,
    width * 0.5,
    height * 0.5,
    width * 0.72,
  );
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(1, '#060911');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.07)';
  ctx.lineWidth = 1;
  const step = 40;
  ctx.beginPath();
  for (let x = step; x < width; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = step; y < height; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();
}

export function exportCanvasAsPng(
  width: number,
  height: number,
  boardMode: BoardMode,
  video: HTMLVideoElement | null,
  strokes: Stroke[],
): void {
  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return;

  drawBoardBackground(ctx, width, height, boardMode, video);

  const inkCanvas = document.createElement('canvas');
  inkCanvas.width = width;
  inkCanvas.height = height;
  const inkCtx = inkCanvas.getContext('2d');
  if (inkCtx) {
    renderAllStrokes(inkCtx, strokes, null, width, height);
    ctx.drawImage(inkCanvas, 0, 0);
  }

  offscreen.toBlob((blob) => {
    if (!blob) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    downloadBlob(blob, `gesturepen-${stamp}.png`);
  }, 'image/png');
}

function summarize(samples: number[]): { avg: number; min: number; max: number } {
  if (samples.length === 0) return { avg: 0, min: 0, max: 0 };
  let sum = 0;
  let min = samples[0];
  let max = samples[0];
  for (const v of samples) {
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return {
    avg: Number((sum / samples.length).toFixed(3)),
    min: Number(min.toFixed(3)),
    max: Number(max.toFixed(3)),
  };
}

export function exportSessionJson(params: {
  width: number;
  height: number;
  boardMode: BoardMode;
  sensorsUsed: SensorKey[];
  strokes: Stroke[];
  gestureEvents: GestureEventLog[];
  telemetry: TrackingTelemetry;
  startedAt: number;
}): void {
  const { width, height, boardMode, sensorsUsed, strokes, gestureEvents, telemetry, startedAt } = params;
  const fpsStats = summarize(telemetry.fpsSamples);
  const confStats = summarize(telemetry.confidenceSamples);

  const payload: SessionExportPayload = {
    app: 'GesturePen Studio',
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    durationMs: Math.max(0, Math.round(Date.now() - startedAt)),
    boardMode,
    stageAspectRatio: height > 0 ? Number((width / height).toFixed(4)) : 1.7778,
    canvasSize: { width, height },
    sensorsUsed,
    strokes,
    gestureEvents,
    telemetrySummary: {
      frameCount: telemetry.frameCount,
      avgFps: fpsStats.avg,
      minFps: fpsStats.min,
      maxFps: fpsStats.max,
      avgConfidence: confStats.avg,
      minConfidence: confStats.min,
      maxConfidence: confStats.max,
    },
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  downloadBlob(blob, `gesturepen-session-${stamp}.json`);
}
