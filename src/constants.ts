import type { ColorConfig, ColorKey, GestureDefinition, GestureId, PenConfig, PenType } from './types.ts';

export const PEN_CONFIGS: PenConfig[] = [
  {
    id: 'marker',
    label: 'Marker',
    size: 7.5,
    opacity: 0.96,
    shortcut: '1',
    isDrawing: true,
    description: 'Bold neon stroke for headlines & diagrams',
  },
  {
    id: 'pen',
    label: 'Pen',
    size: 4.5,
    opacity: 1,
    shortcut: '2',
    isDrawing: true,
    description: 'Crisp legible line for clear letters & math',
  },
  {
    id: 'highlighter',
    label: 'Highlighter',
    size: 20,
    opacity: 0.32,
    shortcut: '3',
    isDrawing: true,
    description: 'Wide translucent accent swipe',
  },
  {
    id: 'eraser',
    label: 'Eraser',
    size: 32,
    opacity: 1,
    shortcut: '4',
    isDrawing: false,
    description: 'Rub out existing strokes cleanly',
  },
];

export const PEN_ORDER: PenType[] = ['marker', 'pen', 'highlighter', 'eraser'];

export const PEN_MAP: Record<PenType, PenConfig> = Object.fromEntries(
  PEN_CONFIGS.map((p) => [p.id, p]),
) as Record<PenType, PenConfig>;

export const COLOR_CONFIGS: ColorConfig[] = [
  {
    id: 'red',
    label: 'Red',
    hex: '#ff4d6d',
    glow: 'rgba(255, 77, 109, 0.55)',
    shortcut: 'Shift+R',
  },
  {
    id: 'blue',
    label: 'Blue',
    hex: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.55)',
    shortcut: 'Shift+B',
  },
  {
    id: 'green',
    label: 'Green',
    hex: '#34d399',
    glow: 'rgba(52, 211, 153, 0.55)',
    shortcut: 'Shift+G',
  },
  {
    id: 'yellow',
    label: 'Yellow',
    hex: '#facc15',
    glow: 'rgba(250, 204, 21, 0.55)',
    shortcut: 'Shift+Y',
  },
];

export const COLOR_ORDER: ColorKey[] = ['red', 'blue', 'green', 'yellow'];

export const COLOR_MAP: Record<ColorKey, ColorConfig> = Object.fromEntries(
  COLOR_CONFIGS.map((c) => [c.id, c]),
) as Record<ColorKey, ColorConfig>;

export const GESTURE_DEFINITIONS: GestureDefinition[] = [
  {
    id: 'index_up',
    label: 'Index Up',
    action: 'Draw on board; hover button 1s to select',
    shortcut: 'Mouse drag',
    badgeColor: '#38bdf8',
  },
  {
    id: 'open_palm',
    label: 'Open Palm',
    action: 'Pause & show / hide left menu',
    shortcut: 'M',
    badgeColor: '#a78bfa',
  },
  {
    id: 'two_fingers',
    label: 'Two Fingers',
    action: 'Cycle next pen type',
    shortcut: 'P',
    badgeColor: '#34d399',
  },
  {
    id: 'pinch',
    label: 'Pinch',
    action: 'Cycle next colour',
    shortcut: 'C',
    badgeColor: '#facc15',
  },
  {
    id: 'fist',
    label: 'Fist Hold (2s)',
    action: 'Clear board safely (with Undo)',
    shortcut: 'X',
    holdMs: 2000,
    badgeColor: '#ff4d6d',
  },
  {
    id: 'thumbs_up',
    label: 'Thumbs Up',
    action: 'Start session or next step',
    shortcut: 'Enter / →',
    badgeColor: '#22d3ee',
  },
  {
    id: 'thumbs_down',
    label: 'Thumbs Down',
    action: 'Go back one step',
    shortcut: 'Backspace / ←',
    badgeColor: '#fb923c',
  },
];

export const PRACTICE_ORDER: GestureId[] = [
  'index_up',
  'open_palm',
  'two_fingers',
  'pinch',
  'fist',
  'thumbs_up',
  'thumbs_down',
];

export const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';

export const MEDIAPIPE_MODELS = {
  gesture:
    'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
  pose: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  face: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
} as const;

export const THRESHOLDS = {
  minDrawConfidence: 0.5,
  drawStartMs: 50,
  drawGraceMs: 0,
  stabilityMs: 280,
  twoFingerStabilityMs: 360,
  releaseCooldownMs: 240,
  dwellSelectMs: 900,
  fistClearMs: 2000,
  pinchOnRatio: 0.34,
  pinchOffRatio: 0.48,
  minPointDelta: 0.0022,
  maxPointJump: 0.085,
  minPalmSize: 0.09,
  maxPalmSize: 0.36,
  reachMarginX: 0.08,
  reachMarginY: 0.08,
} as const;

export const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export const POSE_CONNECTIONS: [number, number][] = [
  [11, 12], [11, 13], [13, 15],
  [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
];
