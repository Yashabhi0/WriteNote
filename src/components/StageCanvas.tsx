import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { CameraOff, ShieldAlert, Undo2 } from 'lucide-react';
import {
  COLOR_MAP,
  HAND_CONNECTIONS,
  PEN_MAP,
  POSE_CONNECTIONS,
  THRESHOLDS,
} from '../constants.ts';
import type {
  BoardMode,
  ColorKey,
  HandFrame,
  NormalizedLandmark,
  PenType,
  Stroke,
} from '../types.ts';
import { drawBoardBackground } from '../utils/exportSession.ts';
import { drawStroke, OneEuroFilter2D, pointDistance, renderAllStrokes } from '../utils/smoothing.ts';

export interface OverlayFrameInput {
  hand: HandFrame | null;
  poseLandmarks: NormalizedLandmark[] | null;
  faceLandmarks: NormalizedLandmark[] | null;
  fistHoldProgress: number;
  dwellProgress: number;
  dwellTargetLabel?: string;
  isDrawingWithHand: boolean;
  trackingLow: boolean;
}

export interface StageCanvasHandle {
  getCompositeCanvas: () => HTMLCanvasElement | null;
  getCanvasSize: () => { width: number; height: number };
  clearActiveStroke: () => void;
  clearHud: () => void;
  updateActiveStroke: (stroke: Stroke | null) => void;
  pushHudFrame: (payload: OverlayFrameInput) => void;
}

interface StageCanvasProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  boardMode: BoardMode;
  cameraReady: boolean;
  strokes: Stroke[];
  onCommitStroke: (stroke: Stroke) => void;
  selectedPen: PenType | null;
  selectedColor: ColorKey;
  paused: boolean;
  isRecording: boolean;
  isTrackingLow: boolean;
  handReady: boolean;
  mouseBackupEnabled: boolean;
  toast: { message: string; canUndo?: boolean } | null;
  onUndo: () => void;
  onDismissToast: () => void;
  onAllowCamera: () => void;
  onSwitchToDarkBoard: () => void;
  cameraLoading: boolean;
}

export const StageCanvas = forwardRef<StageCanvasHandle, StageCanvasProps>(
  function StageCanvas(
    {
      videoRef,
      boardMode,
      cameraReady,
      strokes,
      onCommitStroke,
      selectedPen,
      selectedColor,
      paused,
      isRecording,
      isTrackingLow,
      handReady,
      mouseBackupEnabled,
      toast,
      onUndo,
      onDismissToast,
      onAllowCamera,
      onSwitchToDarkBoard,
      cameraLoading,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const committedCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const activeCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const hudCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);

    const strokesRef = useRef<Stroke[]>(strokes);
    const activeStrokeRef = useRef<Stroke | null>(null);
    const mouseDrawingRef = useRef(false);
    const mouseFilterRef = useRef(new OneEuroFilter2D(2.1, 0.32, 1.0));
    const sizeRef = useRef({ width: 960, height: 540 });
    const selectedColorRef = useRef<ColorKey>(selectedColor);

    strokesRef.current = strokes;
    selectedColorRef.current = selectedColor;

    // Re-renders ONLY committed history (called on stroke end, undo, redo, clear, resize)
    const redrawCommitted = useCallback(() => {
      const canvas = committedCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderAllStrokes(ctx, strokesRef.current, null, canvas.width, canvas.height);
    }, []);

    // Ultra-fast single-stroke layer (zero history redraw cost during fast air writing!)
    const redrawActive = useCallback((stroke: Stroke | null) => {
      const canvas = activeCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!stroke) return;

      if (stroke.pen === 'eraser') {
        const comm = committedCanvasRef.current;
        if (comm) {
          const cctx = comm.getContext('2d');
          if (cctx) {
            const scaleFactor = Math.max(0.75, Math.min(1.6, comm.width / 1100));
            drawStroke(cctx, stroke, comm.width, comm.height, scaleFactor);
          }
        }
        return;
      }

      const scaleFactor = Math.max(0.75, Math.min(1.6, canvas.width / 1100));
      drawStroke(ctx, stroke, canvas.width, canvas.height, scaleFactor);
    }, []);

    const drawHud = useCallback((payload: OverlayFrameInput) => {
      const hud = hudCanvasRef.current;
      if (!hud) return;
      const ctx = hud.getContext('2d');
      if (!ctx) return;
      const { width, height } = hud;
      ctx.clearRect(0, 0, width, height);

      const {
        hand,
        poseLandmarks,
        faceLandmarks,
        fistHoldProgress,
        dwellProgress,
        dwellTargetLabel,
        isDrawingWithHand,
        trackingLow,
      } = payload;

      // Subtle sweet-spot writing zone corner brackets (shows best tracking region on laptop webcams)
      const zx1 = width * 0.12;
      const zy1 = height * 0.14;
      const zx2 = width * 0.88;
      const zy2 = height * 0.86;
      const bLen = 18;
      ctx.save();
      ctx.strokeStyle = isDrawingWithHand
        ? 'rgba(52, 211, 153, 0.42)'
        : 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      // top-left
      ctx.moveTo(zx1, zy1 + bLen); ctx.lineTo(zx1, zy1); ctx.lineTo(zx1 + bLen, zy1);
      // top-right
      ctx.moveTo(zx2 - bLen, zy1); ctx.lineTo(zx2, zy1); ctx.lineTo(zx2, zy1 + bLen);
      // bottom-left
      ctx.moveTo(zx1, zy2 - bLen); ctx.lineTo(zx1, zy2); ctx.lineTo(zx1 + bLen, zy2);
      // bottom-right
      ctx.moveTo(zx2 - bLen, zy2); ctx.lineTo(zx2, zy2); ctx.lineTo(zx2, zy2 - bLen);
      ctx.stroke();

      // Real-time hand-distance & writing coaching pill (zero React re-renders)
      let coachText = 'Place one hand in frame to write';
      let coachColor = '#94a3b8';
      if (hand) {
        if (hand.palmSize < THRESHOLDS.minPalmSize) {
          coachText = 'Move hand slightly CLOSER to webcam';
          coachColor = '#facc15';
        } else if (hand.palmSize > THRESHOLDS.maxPalmSize) {
          coachText = 'Move hand slightly BACK from webcam';
          coachColor = '#facc15';
        } else if (isDrawingWithHand) {
          coachText = 'WRITING · Curl index or raise 2 fingers to lift';
          coachColor = '#34d399';
        } else {
          coachText = 'READY · Point index finger alone to write';
          coachColor = '#38bdf8';
        }
      }
      ctx.font = '600 11.5px "JetBrains Mono", monospace';
      const tw = ctx.measureText(coachText).width;
      const px = width / 2 - tw / 2 - 12;
      const py = 12;
      ctx.fillStyle = 'rgba(5, 8, 16, 0.72)';
      ctx.strokeStyle = coachColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(px, py, tw + 24, 24, 999);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = coachColor;
      ctx.textAlign = 'center';
      ctx.fillText(coachText, width / 2, py + 16);
      ctx.restore();

      if (poseLandmarks) {
        ctx.save();
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (const [a, b] of POSE_CONNECTIONS) {
          const p1 = poseLandmarks[a];
          const p2 = poseLandmarks[b];
          if (!p1 || !p2) continue;
          ctx.moveTo(p1.x * width, p1.y * height);
          ctx.lineTo(p2.x * width, p2.y * height);
        }
        ctx.stroke();
        ctx.restore();
      }

      if (faceLandmarks) {
        ctx.save();
        ctx.fillStyle = 'rgba(34, 211, 238, 0.5)';
        for (let i = 0; i < faceLandmarks.length; i += 6) {
          const lm = faceLandmarks[i];
          ctx.beginPath();
          ctx.arc(lm.x * width, lm.y * height, 1.35, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (hand && hand.landmarks.length === 21) {
        const lms = hand.landmarks;
        ctx.save();
        ctx.strokeStyle = trackingLow
          ? 'rgba(250, 204, 21, 0.45)'
          : 'rgba(56, 189, 248, 0.62)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (const [a, b] of HAND_CONNECTIONS) {
          ctx.moveTo(lms[a].x * width, lms[a].y * height);
          ctx.lineTo(lms[b].x * width, lms[b].y * height);
        }
        ctx.stroke();

        for (let i = 0; i < lms.length; i++) {
          const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
          ctx.beginPath();
          ctx.arc(lms[i].x * width, lms[i].y * height, isTip ? 3.8 : 2.1, 0, Math.PI * 2);
          ctx.fillStyle = i === 8 ? '#22d3ee' : isTip ? '#e2e8f0' : 'rgba(56, 189, 248, 0.78)';
          ctx.fill();
        }
        ctx.restore();

        if (hand.indexTip) {
          const cx = hand.indexTip.x * width;
          const cy = hand.indexTip.y * height;
          const ringColor = isDrawingWithHand
            ? COLOR_MAP[selectedColorRef.current].hex
            : trackingLow
              ? '#facc15'
              : '#94a3b8';

          ctx.save();
          if (isDrawingWithHand) {
            // PEN DOWN: tight solid glowing ring + filled dot
            ctx.beginPath();
            ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
            ctx.strokeStyle = ringColor;
            ctx.lineWidth = 3;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
            ctx.fillStyle = ringColor;
            ctx.fill();

            ctx.font = '700 10px "JetBrains Mono", monospace';
            ctx.fillStyle = ringColor;
            ctx.fillText('PEN DOWN', cx + 14, cy + 3);
          } else {
            // PEN UP: hollow dashed ring so it is unmistakable that you are NOT drawing
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.arc(cx, cy, 13, 0, Math.PI * 2);
            ctx.strokeStyle = ringColor;
            ctx.lineWidth = 1.8;
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.font = '600 10px "JetBrains Mono", monospace';
            ctx.fillStyle = '#cbd5e1';
            ctx.fillText('PEN UP', cx + 16, cy + 3);
          }

          if (dwellProgress > 0 && dwellTargetLabel) {
            ctx.beginPath();
            ctx.arc(cx, cy, 22, -Math.PI / 2, -Math.PI / 2 + dwellProgress * Math.PI * 2);
            ctx.strokeStyle = '#34d399';
            ctx.lineWidth = 4;
            ctx.stroke();
          }
          ctx.restore();
        }

        if (fistHoldProgress > 0) {
          const centerX = width / 2;
          const centerY = height / 2;
          ctx.save();
          ctx.fillStyle = 'rgba(6, 9, 17, 0.74)';
          ctx.beginPath();
          ctx.arc(centerX, centerY, 56, 0, Math.PI * 2);
          ctx.fill();

          ctx.beginPath();
          ctx.arc(centerX, centerY, 48, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255, 77, 109, 0.28)';
          ctx.lineWidth = 7;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(
            centerX,
            centerY,
            48,
            -Math.PI / 2,
            -Math.PI / 2 + fistHoldProgress * Math.PI * 2,
          );
          ctx.strokeStyle = '#ff4d6d';
          ctx.lineWidth = 7;
          ctx.lineCap = 'round';
          ctx.stroke();

          ctx.font = '700 13px "Space Grotesk", sans-serif';
          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = 'center';
          ctx.fillText('CLEARING', centerX, centerY - 2);
          ctx.font = '600 12px "JetBrains Mono", monospace';
          ctx.fillStyle = '#ff8fa3';
          ctx.fillText(`${Math.round(fistHoldProgress * 100)}%`, centerX, centerY + 16);
          ctx.restore();
        }
      }
    }, []);

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const syncSize = () => {
        const rect = container.getBoundingClientRect();
        const width = Math.max(320, Math.round(rect.width));
        const height = Math.max(200, Math.round(rect.height));
        sizeRef.current = { width, height };

        for (const c of [
          committedCanvasRef.current,
          activeCanvasRef.current,
          hudCanvasRef.current,
          compositeCanvasRef.current,
        ]) {
          if (c && (c.width !== width || c.height !== height)) {
            c.width = width;
            c.height = height;
          }
        }
        redrawCommitted();
        redrawActive(activeStrokeRef.current);
      };

      syncSize();
      const observer = new ResizeObserver(syncSize);
      observer.observe(container);
      return () => observer.disconnect();
    }, [redrawActive, redrawCommitted]);

    useEffect(() => {
      redrawCommitted();
    }, [strokes, redrawCommitted]);

    useEffect(() => {
      if (!isRecording) return;
      let raf = 0;
      const loop = () => {
        raf = requestAnimationFrame(loop);
        const comp = compositeCanvasRef.current;
        const comm = committedCanvasRef.current;
        const act = activeCanvasRef.current;
        if (!comp || !comm) return;
        const ctx = comp.getContext('2d');
        if (!ctx) return;
        drawBoardBackground(ctx, comp.width, comp.height, boardMode, videoRef.current);
        ctx.drawImage(comm, 0, 0);
        if (act) ctx.drawImage(act, 0, 0);
      };
      raf = requestAnimationFrame(loop);
      return () => cancelAnimationFrame(raf);
    }, [boardMode, isRecording, videoRef]);

    const clearHud = useCallback(() => {
      const hud = hudCanvasRef.current;
      if (!hud) return;
      const ctx = hud.getContext('2d');
      ctx?.clearRect(0, 0, hud.width, hud.height);
    }, []);

    useEffect(() => {
      if (!cameraReady) {
        clearHud();
      }
    }, [cameraReady, clearHud]);

    useImperativeHandle(
      ref,
      () => ({
        getCompositeCanvas: () => compositeCanvasRef.current,
        getCanvasSize: () => sizeRef.current,
        clearActiveStroke: () => {
          activeStrokeRef.current = null;
          redrawActive(null);
          redrawCommitted();
        },
        clearHud,
        updateActiveStroke: (stroke: Stroke | null) => {
          if (mouseDrawingRef.current) return;
          activeStrokeRef.current = stroke;
          redrawActive(stroke);
        },
        pushHudFrame: (payload: OverlayFrameInput) => {
          drawHud(payload);
        },
      }),
      [clearHud, drawHud, redrawActive, redrawCommitted],
    );

    const beginMouseStroke = (x: number, y: number) => {
      if (!mouseBackupEnabled || !selectedPen || paused) return;
      const pen = PEN_MAP[selectedPen];
      const color = COLOR_MAP[selectedColor];
      mouseFilterRef.current.reset();
      const sm = mouseFilterRef.current.filter(x, y, performance.now());
      const now = Date.now();
      activeStrokeRef.current = {
        id: `stk-${now}-${Math.random().toString(36).slice(2, 7)}`,
        pen: selectedPen,
        color: selectedColor,
        hex: color.hex,
        size: pen.size,
        opacity: pen.opacity,
        points: [{ x: sm.x, y: sm.y, t: now, confidence: 1 }],
        startedAt: now,
        endedAt: now,
      };
      mouseDrawingRef.current = true;
      redrawActive(activeStrokeRef.current);
    };

    const extendMouseStroke = (x: number, y: number) => {
      if (!mouseDrawingRef.current || !activeStrokeRef.current) return;
      const sm = mouseFilterRef.current.filter(x, y, performance.now());
      const pts = activeStrokeRef.current.points;
      const prev = pts[pts.length - 1];
      if (!prev || pointDistance(prev, sm) >= THRESHOLDS.minPointDelta * 0.5) {
        const now = Date.now();
        pts.push({ x: sm.x, y: sm.y, t: now, confidence: 1 });
        activeStrokeRef.current.endedAt = now;
        redrawActive(activeStrokeRef.current);
      }
    };

    const finishMouseStroke = () => {
      if (!mouseDrawingRef.current) return;
      mouseDrawingRef.current = false;
      const stroke = activeStrokeRef.current;
      activeStrokeRef.current = null;
      redrawActive(null);
      if (stroke && stroke.points.length > 0) {
        onCommitStroke(stroke);
      }
    };

    const toNormalized = (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
      return {
        x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
      };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!mouseBackupEnabled) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const { x, y } = toNormalized(e.clientX, e.clientY);
      beginMouseStroke(x, y);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!mouseDrawingRef.current) return;
      const { x, y } = toNormalized(e.clientX, e.clientY);
      extendMouseStroke(x, y);
    };

    const handlePointerUp = () => {
      finishMouseStroke();
    };

    return (
      <div
        ref={containerRef}
        className={`stage-viewport mode-${boardMode}`}
        aria-label="Live drawing stage"
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`stage-video ${boardMode === 'camera' && cameraReady ? 'visible' : 'hidden'}`}
        />

        {boardMode !== 'camera' && <div className={`stage-board-bg ${boardMode}`} />}

        <canvas ref={compositeCanvasRef} className="stage-composite-hidden" />

        <canvas ref={committedCanvasRef} className="stage-ink-canvas" />

        <canvas
          ref={activeCanvasRef}
          className={`stage-ink-canvas ${mouseBackupEnabled && selectedPen && !paused ? 'drawable' : ''}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />

        <canvas ref={hudCanvasRef} className="stage-hud-canvas" />

        {boardMode === 'camera' && !cameraReady && (
          <div className="stage-placeholder">
            <div className="placeholder-card">
              <CameraOff size={28} />
              <h3>{cameraLoading ? 'Starting camera…' : 'Camera is OFF'}</h3>
              <p>
                {cameraLoading
                  ? 'Allow camera access to start live on-device hand tracking.'
                  : 'Your webcam stream is stopped and the camera light is off. Turn it back on anytime or sketch on the dark board.'}
              </p>
              <div className="placeholder-actions">
                <button type="button" className="primary-btn" onClick={onAllowCamera} disabled={cameraLoading}>
                  {cameraLoading ? 'Opening…' : 'Turn Camera On'}
                </button>
                <button type="button" className="secondary-btn" onClick={onSwitchToDarkBoard}>
                  Dark Board
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="stage-badges">
          <span className="stage-pill sensor">
            {mouseBackupEnabled ? 'Sensors + Mouse Backup' : 'Sensor-Only Air Mode'}
          </span>
          {paused && (
            <span className="stage-pill warn">Paused (Open Palm / M to resume)</span>
          )}
          {handReady && isTrackingLow && !paused && (
            <span className="stage-pill caution">
              <ShieldAlert size={13} /> Low tracking confidence — drawing paused
            </span>
          )}
          {!selectedPen && (
            <span className="stage-pill info">Show Two Fingers or hover a pen (1s)</span>
          )}
        </div>

        {toast && (
          <div className="stage-toast" role="status">
            <span>{toast.message}</span>
            {toast.canUndo && (
              <button
                type="button"
                className="toast-undo"
                onClick={() => {
                  onUndo();
                  onDismissToast();
                }}
              >
                <Undo2 size={14} /> Undo
              </button>
            )}
            <button type="button" className="toast-close" onClick={onDismissToast}>
              ×
            </button>
          </div>
        )}
      </div>
    );
  },
);
