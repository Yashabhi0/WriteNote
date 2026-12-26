export type PenType = 'marker' | 'pen' | 'highlighter' | 'eraser';

export type ColorKey = 'red' | 'blue' | 'green' | 'yellow';

export type SensorKey = 'hand' | 'pose' | 'face' | 'voice';

export type SetupStep = 'camera' | 'sensors' | 'practice' | 'session';

export type BoardMode = 'camera' | 'blank-dark' | 'blank-light';

export type GestureId =
  | 'index_up'
  | 'open_palm'
  | 'two_fingers'
  | 'pinch'
  | 'fist'
  | 'thumbs_up'
  | 'thumbs_down';

export type SensorStatus = 'idle' | 'loading' | 'ready' | 'error' | 'disabled';

export interface SensorState {
  status: SensorStatus;
  error?: string;
  fix?: string;
}

export interface Point {
  x: number; // normalized [0..1] in mirrored stage space
  y: number; // normalized [0..1] in stage space
  t: number; // timestamp (ms)
  confidence: number;
}

export interface Stroke {
  id: string;
  pen: PenType;
  color: ColorKey;
  hex: string;
  size: number;
  opacity: number;
  points: Point[];
  startedAt: number;
  endedAt: number;
}

export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface HandFrame {
  landmarks: NormalizedLandmark[];
  gestureName: string;
  gestureScore: number;
  handedness: string;
  palmSize: number;
  indexTip: { x: number; y: number } | null;
  thumbTip: { x: number; y: number } | null;
  pinchDistance: number;
  detectedGesture: GestureId | null;
  gestureConfidence: number;
}

export interface TrackingTelemetry {
  fps: number;
  inferenceMs: number;
  handConfidence: number;
  poseVisibility: number | null;
  facePresence: number | null;
  voiceLevel: number | null;
  activeGesture: GestureId | null;
  activeGestureScore: number;
  isTrackingLow: boolean;
  frameCount: number;
  fpsSamples: number[];
  confidenceSamples: number[];
}

export interface GestureEventLog {
  gesture: GestureId;
  timestamp: number;
  confidence: number;
  source: 'gesture' | 'keyboard' | 'mouse';
}

export interface HoldProgress {
  gesture: 'fist' | 'dwell' | null;
  progress: number; // 0..1
  targetLabel?: string;
}

export interface PenConfig {
  id: PenType;
  label: string;
  size: number;
  opacity: number;
  shortcut: string;
  isDrawing: boolean;
  description: string;
}

export interface ColorConfig {
  id: ColorKey;
  label: string;
  hex: string;
  glow: string;
  shortcut: string;
}

export interface GestureDefinition {
  id: GestureId;
  label: string;
  action: string;
  shortcut: string;
  holdMs?: number;
  badgeColor: string;
}

export interface SessionExportPayload {
  app: 'GesturePen Studio';
  version: '1.0.0';
  exportedAt: string;
  durationMs: number;
  boardMode: BoardMode;
  stageAspectRatio: number;
  canvasSize: { width: number; height: number };
  sensorsUsed: SensorKey[];
  strokes: Stroke[];
  gestureEvents: GestureEventLog[];
  telemetrySummary: {
    frameCount: number;
    avgFps: number;
    minFps: number;
    maxFps: number;
    avgConfidence: number;
    minConfidence: number;
    maxConfidence: number;
  };
}
