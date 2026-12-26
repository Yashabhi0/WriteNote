import { THRESHOLDS } from '../constants.ts';
import type { GestureId, NormalizedLandmark } from '../types.ts';

/**
 * Compute palm size (wrist to middle MCP) in normalized frame space.
 * Used for both scale-invariant pinch/finger geometry AND real-time distance coaching.
 */
export function computePalmSize(landmarks: NormalizedLandmark[]): number {
  if (landmarks.length < 10) return 0;
  const wrist = landmarks[0];
  const middleMcp = landmarks[9];
  return Math.hypot(middleMcp.x - wrist.x, middleMcp.y - wrist.y);
}

/**
 * Normalize landmark distance by palm size (wrist to middle MCP) so pinch
 * detection works consistently regardless of webcam distance.
 */
export function computePinchRatio(landmarks: NormalizedLandmark[]): number {
  if (landmarks.length < 10) return 1;
  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];
  const palmSize = computePalmSize(landmarks);
  if (palmSize < 0.01) return 1;

  const pinchDist = Math.hypot(thumbTip.x - indexTip.x, thumbTip.y - indexTip.y);
  return pinchDist / palmSize;
}

/**
 * Rotation-invariant finger extension check using wrist distance ratios.
 * Works accurately even when pointing horizontally or tilted toward the webcam
 * while writing curved letters like O, S, U, or crossing H/T/A.
 */
function fingerExtensionRatio(
  landmarks: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number,
): number {
  const wrist = landmarks[0];
  const tip = landmarks[tipIdx];
  const pip = landmarks[pipIdx];
  const pipDist = Math.hypot(pip.x - wrist.x, pip.y - wrist.y);
  if (pipDist < 0.01) return 0;
  return Math.hypot(tip.x - wrist.x, tip.y - wrist.y) / pipDist;
}

function isFingerExtended(
  landmarks: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number,
  mcpIdx: number,
): boolean {
  const wrist = landmarks[0];
  const tip = landmarks[tipIdx];
  const pip = landmarks[pipIdx];
  const mcp = landmarks[mcpIdx];

  const tipToWrist = Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
  const pipToWrist = Math.hypot(pip.x - wrist.x, pip.y - wrist.y);
  const mcpToWrist = Math.hypot(mcp.x - wrist.x, mcp.y - wrist.y);

  return tipToWrist > pipToWrist * 1.14 && pipToWrist > mcpToWrist * 1.02;
}

function isFingerCurled(
  landmarks: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number,
  mcpIdx?: number,
): boolean {
  const ratio = fingerExtensionRatio(landmarks, tipIdx, pipIdx);
  if (ratio < 1.06) return true;
  if (mcpIdx !== undefined) {
    const wrist = landmarks[0];
    const tipDist = Math.hypot(landmarks[tipIdx].x - wrist.x, landmarks[tipIdx].y - wrist.y);
    const mcpDist = Math.hypot(landmarks[mcpIdx].x - wrist.x, landmarks[mcpIdx].y - wrist.y);
    if (tipDist < mcpDist * 1.2) return true;
  }
  return false;
}

/**
 * Rotation-invariant index pointing test with hysteresis (`wasDrawing`):
 * - Stricter to ENTER drawing so moving a relaxed hand never draws accidental scribbles.
 * - Forgiving enough to STAY locked while tracing curves and horizontal strokes.
 * - Immediately exits when you curl/lower your index finger OR open your middle finger.
 */
function isIndexPointing(landmarks: NormalizedLandmark[], wasDrawing: boolean): boolean {
  const palmSize = computePalmSize(landmarks);
  if (palmSize < 0.03) return false;

  const wrist = landmarks[0];
  const indexRatio = fingerExtensionRatio(landmarks, 8, 6);
  const indexTipToMcp =
    Math.hypot(landmarks[8].x - landmarks[5].x, landmarks[8].y - landmarks[5].y) / palmSize;
  const indexToWrist = Math.hypot(landmarks[8].x - wrist.x, landmarks[8].y - wrist.y);
  const middleToWrist = Math.hypot(landmarks[12].x - wrist.x, landmarks[12].y - wrist.y);

  // Hysteresis thresholds (harder to start, smoother to continue a curve, instant drop on curl)
  const minIndexRatio = wasDrawing ? 1.12 : 1.2;
  const minTipToMcp = wasDrawing ? 0.56 : 0.68;
  const clearlyLongerThanMiddle = indexToWrist > middleToWrist * (wasDrawing ? 1.08 : 1.16);

  // Middle & ring must NOT be extended (if you raise your middle finger, pen lifts immediately!)
  const middleRatio = fingerExtensionRatio(landmarks, 12, 10);
  const ringRatio = fingerExtensionRatio(landmarks, 16, 14);
  const pinkyRatio = fingerExtensionRatio(landmarks, 20, 18);

  const othersDown = wasDrawing
    ? middleRatio < 1.14 && ringRatio < 1.16 && pinkyRatio < 1.2
    : middleRatio < 1.08 && ringRatio < 1.1 && pinkyRatio < 1.14;

  return indexRatio >= minIndexRatio && indexTipToMcp >= minTipToMcp && clearlyLongerThanMiddle && othersDown;
}

export interface ClassifiedGesture {
  gesture: GestureId | null;
  confidence: number;
  pinchRatio: number;
}

/**
 * Combine MediaPipe GestureRecognizer category with landmark geometry
 * (including scale-invariant pinch detection with hysteresis).
 */
export function classifyHandGesture(
  landmarks: NormalizedLandmark[],
  mpGestureName: string,
  mpScore: number,
  wasPinching: boolean,
  wasDrawing = false,
): ClassifiedGesture {
  if (landmarks.length < 21) {
    return { gesture: null, confidence: 0, pinchRatio: 1 };
  }

  const pinchRatio = computePinchRatio(landmarks);
  const indexExt = isFingerExtended(landmarks, 8, 6, 5);
  const middleExt = isFingerExtended(landmarks, 12, 10, 9);
  const ringExt = isFingerExtended(landmarks, 16, 14, 13);
  const pinkyExt = isFingerExtended(landmarks, 20, 18, 17);
  const ringCurled = isFingerCurled(landmarks, 16, 14, 13);
  const pinkyCurled = isFingerCurled(landmarks, 20, 18, 17);

  // Explicit thumb poses from MediaPipe classifier first when confident
  if (mpGestureName === 'Thumb_Up' && mpScore >= 0.58) {
    return { gesture: 'thumbs_up', confidence: mpScore, pinchRatio };
  }
  if (mpGestureName === 'Thumb_Down' && mpScore >= 0.58) {
    return { gesture: 'thumbs_down', confidence: mpScore, pinchRatio };
  }

  // Pinch detection with hysteresis (thumb tip close to index tip, not a fist)
  const pinchThreshold = wasPinching ? THRESHOLDS.pinchOffRatio : THRESHOLDS.pinchOnRatio;
  if (
    pinchRatio < pinchThreshold &&
    mpGestureName !== 'Closed_Fist' &&
    (middleExt || ringExt || pinkyExt)
  ) {
    const score = Math.max(0.65, Math.min(0.99, 1 - pinchRatio / 0.65));
    return { gesture: 'pinch', confidence: Math.max(score, mpScore * 0.85), pinchRatio };
  }

  // Fist (MediaPipe Closed_Fist)
  if (mpGestureName === 'Closed_Fist' && mpScore >= 0.55) {
    return { gesture: 'fist', confidence: mpScore, pinchRatio };
  }

  // Two fingers (Victory / Peace) — lifts pen immediately & switches pen if held steady
  if ((mpGestureName === 'Victory' && mpScore >= 0.55) || (indexExt && middleExt && ringCurled && pinkyCurled)) {
    const score = mpGestureName === 'Victory' ? mpScore : 0.78;
    return { gesture: 'two_fingers', confidence: score, pinchRatio };
  }

  // Open palm (pause & show/hide menu)
  if (
    (mpGestureName === 'Open_Palm' && mpScore >= 0.55) ||
    (indexExt && middleExt && ringExt && pinkyExt && pinchRatio > THRESHOLDS.pinchOffRatio)
  ) {
    const score = mpGestureName === 'Open_Palm' ? mpScore : 0.76;
    return { gesture: 'open_palm', confidence: score, pinchRatio };
  }

  // Index up (draw / hover-dwell) — rotation-invariant with enter/stay hysteresis
  if (
    (isIndexPointing(landmarks, wasDrawing) && pinchRatio > THRESHOLDS.pinchOffRatio) ||
    (mpGestureName === 'Pointing_Up' && mpScore >= 0.65 && pinchRatio > THRESHOLDS.pinchOffRatio)
  ) {
    const score = mpGestureName === 'Pointing_Up' ? Math.max(mpScore, 0.82) : 0.86;
    return { gesture: 'index_up', confidence: score, pinchRatio };
  }

  return { gesture: null, confidence: mpScore, pinchRatio };
}

export interface StabilizerOutput {
  stableGesture: GestureId | null;
  triggeredGesture: GestureId | null;
  fistHoldProgress: number; // 0..1
  clearTriggered: boolean;
}

/**
 * Ensures gestures must stay stable for `stabilityMs` before triggering,
 * fire only ONCE until released, and fist clearing requires a continuous 2s hold.
 */
export class GestureStabilizer {
  private candidate: GestureId | null = null;
  private candidateSince = 0;
  private stableGesture: GestureId | null = null;
  private latchedGesture: GestureId | null = null;
  private releaseCandidateSince = 0;
  private fistStart: number | null = null;
  private fistFired = false;

  private readonly stabilityMs: number;
  private readonly releaseCooldownMs: number;
  private readonly fistClearMs: number;
  private readonly drawStartMs: number;

  constructor(
    stabilityMs = THRESHOLDS.stabilityMs,
    releaseCooldownMs = THRESHOLDS.releaseCooldownMs,
    fistClearMs = THRESHOLDS.fistClearMs,
    drawStartMs = THRESHOLDS.drawStartMs,
  ) {
    this.stabilityMs = stabilityMs;
    this.releaseCooldownMs = releaseCooldownMs;
    this.fistClearMs = fistClearMs;
    this.drawStartMs = drawStartMs;
  }

  update(rawGesture: GestureId | null, nowMs: number, trackingValid: boolean): StabilizerOutput {
    const effectiveGesture = trackingValid ? rawGesture : null;
    let triggeredGesture: GestureId | null = null;
    let clearTriggered = false;
    let fistHoldProgress = 0;

    if (effectiveGesture !== this.candidate) {
      this.candidate = effectiveGesture;
      this.candidateSince = nowMs;
    }

    const candidateDuration = nowMs - this.candidateSince;

    if (effectiveGesture === null) {
      this.fistStart = null;
      this.fistFired = false;

      // CRITICAL: Lift the drawing pen IMMEDIATELY (0ms cooldown!) when the user lowers
      // their index finger or transitions between letters so letters NEVER connect into scribbles.
      if (this.stableGesture === 'index_up') {
        this.stableGesture = null;
        this.latchedGesture = null;
        this.releaseCandidateSince = nowMs;
        return { stableGesture: null, triggeredGesture: null, fistHoldProgress: 0, clearTriggered: false };
      }

      if (this.releaseCandidateSince === 0) {
        this.releaseCandidateSince = nowMs;
      }
      if (nowMs - this.releaseCandidateSince >= this.releaseCooldownMs) {
        this.stableGesture = null;
        this.latchedGesture = null;
      }
      return { stableGesture: this.stableGesture, triggeredGesture: null, fistHoldProgress: 0, clearTriggered: false };
    }

    this.releaseCandidateSince = 0;

    // Also drop out of `index_up` immediately if the user switched to another pose (e.g. open palm / two fingers / pinch)
    if (this.stableGesture === 'index_up' && effectiveGesture !== 'index_up') {
      this.stableGesture = null;
    }

    const requiredMs =
      effectiveGesture === 'index_up'
        ? this.drawStartMs
        : effectiveGesture === 'two_fingers'
          ? THRESHOLDS.twoFingerStabilityMs
          : this.stabilityMs;

    if (candidateDuration >= requiredMs) {
      this.stableGesture = effectiveGesture;

      if (effectiveGesture !== this.latchedGesture) {
        this.latchedGesture = effectiveGesture;
        if (effectiveGesture !== 'fist' && effectiveGesture !== 'index_up') {
          triggeredGesture = effectiveGesture;
        }
      }

      if (effectiveGesture === 'fist') {
        if (this.fistStart === null) {
          this.fistStart = nowMs;
          this.fistFired = false;
        }
        const elapsed = nowMs - this.fistStart;
        fistHoldProgress = Math.min(1, elapsed / this.fistClearMs);
        if (elapsed >= this.fistClearMs && !this.fistFired) {
          this.fistFired = true;
          clearTriggered = true;
          triggeredGesture = 'fist';
        }
      } else {
        this.fistStart = null;
        this.fistFired = false;
      }
    } else if (effectiveGesture !== 'fist') {
      this.fistStart = null;
      this.fistFired = false;
    }

    return {
      stableGesture: this.stableGesture,
      triggeredGesture,
      fistHoldProgress,
      clearTriggered,
    };
  }

  reset(): void {
    this.candidate = null;
    this.candidateSince = 0;
    this.stableGesture = null;
    this.latchedGesture = null;
    this.releaseCandidateSince = 0;
    this.fistStart = null;
    this.fistFired = false;
  }
}
