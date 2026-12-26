import type { Point, Stroke } from '../types.ts';

/**
 * Low-pass filter used inside OneEuroFilter.
 */
class LowPassFilter {
  private y: number | null = null;
  private s: number | null = null;

  filter(value: number, alpha: number): number {
    if (this.s === null) {
      this.s = value;
    } else {
      this.s = alpha * value + (1 - alpha) * this.s;
    }
    this.y = value;
    return this.s;
  }

  lastRaw(): number {
    return this.y ?? 0;
  }

  hasValue(): boolean {
    return this.s !== null;
  }

  reset(): void {
    this.y = null;
    this.s = null;
  }
}

function smoothingFactor(te: number, cutoff: number): number {
  const r = 2 * Math.PI * cutoff * te;
  return r / (r + 1);
}

/**
 * Adaptive 1€ Filter for jitter-free, low-latency air drawing.
 */
export class OneEuroFilter2D {
  private xFilter = new LowPassFilter();
  private yFilter = new LowPassFilter();
  private dxFilter = new LowPassFilter();
  private dyFilter = new LowPassFilter();
  private lastTime: number | null = null;
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;

  constructor(minCutoff = 2.1, beta = 0.32, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  filter(x: number, y: number, timestampMs: number): { x: number; y: number } {
    if (this.lastTime === null || timestampMs <= this.lastTime) {
      this.lastTime = timestampMs;
      return {
        x: this.xFilter.filter(x, 1),
        y: this.yFilter.filter(y, 1),
      };
    }

    const te = Math.max(0.001, (timestampMs - this.lastTime) / 1000);
    this.lastTime = timestampMs;

    const aD = smoothingFactor(te, this.dCutoff);
    const dx = this.xFilter.hasValue() ? (x - this.xFilter.lastRaw()) / te : 0;
    const dy = this.yFilter.hasValue() ? (y - this.yFilter.lastRaw()) / te : 0;

    const edx = this.dxFilter.filter(dx, aD);
    const edy = this.dyFilter.filter(dy, aD);
    const speed = Math.hypot(edx, edy);

    const cutoff = this.minCutoff + this.beta * speed;
    const a = smoothingFactor(te, cutoff);

    return {
      x: this.xFilter.filter(x, a),
      y: this.yFilter.filter(y, a),
    };
  }

  reset(): void {
    this.xFilter.reset();
    this.yFilter.reset();
    this.dxFilter.reset();
    this.dyFilter.reset();
    this.lastTime = null;
  }
}

export function pointDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Draw a smoothed stroke using quadratic midpoint Bézier interpolation.
 */
export function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  width: number,
  height: number,
  scaleFactor = 1,
): void {
  const pts = stroke.points;
  if (pts.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (stroke.pen === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.fillStyle = 'rgba(0,0,0,1)';
    ctx.globalAlpha = 1;
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = stroke.hex;
    ctx.fillStyle = stroke.hex;
    ctx.globalAlpha = stroke.opacity;
    if (stroke.pen === 'marker') {
      ctx.shadowColor = stroke.hex;
      ctx.shadowBlur = 5 * scaleFactor;
    } else if (stroke.pen === 'pen') {
      ctx.shadowColor = stroke.hex;
      ctx.shadowBlur = 2 * scaleFactor;
    } else {
      ctx.shadowBlur = 0;
    }
  }

  const lineWidth = Math.max(1.5, stroke.size * scaleFactor);
  ctx.lineWidth = lineWidth;

  if (pts.length === 1) {
    const p = pts[0];
    ctx.beginPath();
    ctx.arc(p.x * width, p.y * height, lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x * width, pts[0].y * height);

  if (pts.length === 2) {
    ctx.lineTo(pts[1].x * width, pts[1].y * height);
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const curr = pts[i];
      const next = pts[i + 1];
      const midX = ((curr.x + next.x) / 2) * width;
      const midY = ((curr.y + next.y) / 2) * height;
      ctx.quadraticCurveTo(curr.x * width, curr.y * height, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x * width, last.y * height);
  }

  ctx.stroke();
  ctx.restore();
}

export function renderAllStrokes(
  ctx: CanvasRenderingContext2D,
  strokes: Stroke[],
  activeStroke: Stroke | null,
  width: number,
  height: number,
): void {
  ctx.clearRect(0, 0, width, height);
  const scaleFactor = Math.max(0.75, Math.min(1.6, width / 1100));
  for (const stroke of strokes) {
    drawStroke(ctx, stroke, width, height, scaleFactor);
  }
  if (activeStroke) {
    drawStroke(ctx, activeStroke, width, height, scaleFactor);
  }
}

export function computeStrokeLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
}
