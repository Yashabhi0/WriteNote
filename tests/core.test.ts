import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyHandGesture,
  computePalmSize,
  computePinchRatio,
  GestureStabilizer,
} from '../src/utils/gestures.ts';
import { computeStrokeLength, OneEuroFilter2D } from '../src/utils/smoothing.ts';
import type { NormalizedLandmark } from '../src/types.ts';

function makeHand(overrides: Partial<Record<number, [number, number]>> = {}): NormalizedLandmark[] {
  // Base relaxed open-ish hand: wrist at (0.5, 0.8)
  const pts: NormalizedLandmark[] = [
    { x: 0.5, y: 0.8, z: 0 },   // 0 wrist
    { x: 0.44, y: 0.74, z: 0 }, // 1 thumb cmc
    { x: 0.40, y: 0.67, z: 0 }, // 2 thumb mcp
    { x: 0.37, y: 0.60, z: 0 }, // 3 thumb ip
    { x: 0.34, y: 0.54, z: 0 }, // 4 thumb tip
    { x: 0.46, y: 0.58, z: 0 }, // 5 index mcp
    { x: 0.45, y: 0.46, z: 0 }, // 6 index pip
    { x: 0.45, y: 0.38, z: 0 }, // 7 index dip
    { x: 0.45, y: 0.30, z: 0 }, // 8 index tip
    { x: 0.50, y: 0.56, z: 0 }, // 9 middle mcp
    { x: 0.50, y: 0.43, z: 0 }, // 10 middle pip
    { x: 0.50, y: 0.34, z: 0 }, // 11 middle dip
    { x: 0.50, y: 0.26, z: 0 }, // 12 middle tip
    { x: 0.54, y: 0.58, z: 0 }, // 13 ring mcp
    { x: 0.55, y: 0.46, z: 0 }, // 14 ring pip
    { x: 0.55, y: 0.38, z: 0 }, // 15 ring dip
    { x: 0.55, y: 0.31, z: 0 }, // 16 ring tip
    { x: 0.58, y: 0.61, z: 0 }, // 17 pinky mcp
    { x: 0.60, y: 0.51, z: 0 }, // 18 pinky pip
    { x: 0.61, y: 0.44, z: 0 }, // 19 pinky dip
    { x: 0.62, y: 0.38, z: 0 }, // 20 pinky tip
  ];
  for (const [k, [x, y]] of Object.entries(overrides)) {
    const idx = Number(k);
    pts[idx] = { x, y, z: 0 };
  }
  return pts;
}

test('OneEuroFilter2D reduces jitter while tracking trend', () => {
  const f = new OneEuroFilter2D(1.2, 0.05, 1.0);
  const raw = [0.5, 0.52, 0.48, 0.51, 0.49, 0.505, 0.495];
  const outputs = raw.map((x, i) => f.filter(x, 0.5, i * 33).x);
  const rawSpread = Math.max(...raw) - Math.min(...raw);
  const outSpread = Math.max(...outputs.slice(1)) - Math.min(...outputs.slice(1));
  assert.ok(outSpread < rawSpread, 'Smoothed spread should be smaller than jittery raw spread');
});

test('computeStrokeLength accumulates Euclidean distances', () => {
  const len = computeStrokeLength([
    { x: 0, y: 0, t: 0, confidence: 1 },
    { x: 0.3, y: 0.4, t: 10, confidence: 1 },
  ]);
  assert.ok(Math.abs(len - 0.5) < 1e-6);
});

test('pinch detection fires reliably when thumb and index touch', () => {
  const hand = makeHand({ 4: [0.45, 0.46], 8: [0.46, 0.47] });
  const ratio = computePinchRatio(hand);
  assert.ok(ratio < 0.2, `Expected low pinch ratio, got ${ratio}`);
  const result = classifyHandGesture(hand, '', 0.4, false);
  assert.equal(result.gesture, 'pinch');
});

test('GestureStabilizer requires stability and triggers once until released', () => {
  const s = new GestureStabilizer(250, 300, 2000);
  assert.equal(s.update('two_fingers', 0, true).triggeredGesture, null);
  assert.equal(s.update('two_fingers', 260, true).triggeredGesture, null);
  // Two fingers intentionally requires extra stability (360ms) so quick pen lifts don't switch pens
  assert.equal(s.update('two_fingers', 370, true).triggeredGesture, 'two_fingers');
  // Holding longer must NOT re-trigger
  assert.equal(s.update('two_fingers', 600, true).triggeredGesture, null);
  // Brief glitch doesn't release
  assert.equal(s.update(null, 700, true).triggeredGesture, null);
  // Full release cooldown resets latch
  assert.equal(s.update(null, 1050, true).stableGesture, null);
  // Next intentional gesture triggers again
  assert.equal(s.update('two_fingers', 1100, true).triggeredGesture, null);
  assert.equal(s.update('two_fingers', 1470, true).triggeredGesture, 'two_fingers');
});

test('Fist hold requires continuous 2 seconds and cancels cleanly on early release', () => {
  const s = new GestureStabilizer(200, 300, 2000);
  s.update('fist', 0, true);
  // Confirmed stable at 200ms -> fist timer begins at 200ms
  const start = s.update('fist', 200, true);
  assert.equal(start.clearTriggered, false);
  assert.equal(start.fistHoldProgress, 0);

  const mid = s.update('fist', 1200, true);
  assert.equal(mid.clearTriggered, false);
  assert.ok(mid.fistHoldProgress > 0.45 && mid.fistHoldProgress < 0.55);

  // Release early -> cancels immediately
  const cancelled = s.update(null, 1300, true);
  assert.equal(cancelled.fistHoldProgress, 0);
  assert.equal(cancelled.clearTriggered, false);

  // Now hold full duration
  s.update('fist', 2000, true);
  const stableStart = s.update('fist', 2200, true);
  assert.equal(stableStart.clearTriggered, false);
  const cleared = s.update('fist', 4250, true);
  assert.equal(cleared.clearTriggered, true);
  assert.equal(cleared.fistHoldProgress, 1);
  // Still holding must NOT clear repeatedly
  assert.equal(s.update('fist', 5000, true).clearTriggered, false);
});

test('Index up enters drawing fast path without discrete gesture lag', () => {
  const s = new GestureStabilizer(220, 280, 2000, 45);
  assert.equal(s.update('index_up', 0, true).stableGesture, null);
  // Available after just 45ms instead of waiting 220ms
  assert.equal(s.update('index_up', 50, true).stableGesture, 'index_up');
  // CRITICAL: lowering the finger lifts the pen IMMEDIATELY (0ms cooldown, no scribbles!)
  assert.equal(s.update(null, 51, true).stableGesture, null);
});

test('Relaxed/bent index finger does NOT trigger index_up drawing', () => {
  const hand = makeHand({
    // Curl middle, ring, pinky tightly
    12: [0.5, 0.62],
    16: [0.54, 0.64],
    20: [0.58, 0.66],
    // Slightly bend/lower index tip near pip
    7: [0.45, 0.45],
    8: [0.46, 0.48],
  });
  const res = classifyHandGesture(hand, '', 0.3, false, false);
  assert.notEqual(res.gesture, 'index_up');
});

test('Horizontal / tilted index finger stays locked for writing curves and crossbars', () => {
  // Hand tilted sideways while drawing a horizontal bar — middle/ring/pinky curled
  const hand = makeHand({
    4: [0.34, 0.72],
    5: [0.46, 0.66],
    6: [0.36, 0.65],
    7: [0.29, 0.64],
    8: [0.22, 0.64], // pointing sideways horizontally!
    10: [0.50, 0.64],
    12: [0.50, 0.72],
    14: [0.54, 0.66],
    16: [0.54, 0.74],
    18: [0.58, 0.68],
    20: [0.58, 0.75],
  });
  assert.ok(computePalmSize(hand) > 0.15);
  const res = classifyHandGesture(hand, '', 0.1, false, true);
  assert.equal(res.gesture, 'index_up');
});

test('Raising middle finger immediately lifts pen out of index_up', () => {
  const hand = makeHand({
    // Index extended + Middle extended (2 fingers = pen lift!)
    12: [0.50, 0.25],
    // Ring & pinky curled
    16: [0.54, 0.64],
    20: [0.58, 0.66],
  });
  const res = classifyHandGesture(hand, '', 0.2, false, true);
  assert.notEqual(res.gesture, 'index_up');
});
