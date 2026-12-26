import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FaceLandmarker,
  FilesetResolver,
  GestureRecognizer,
  PoseLandmarker,
} from '@mediapipe/tasks-vision';
import { MEDIAPIPE_MODELS, MEDIAPIPE_WASM_CDN, THRESHOLDS } from '../constants.ts';
import type {
  HandFrame,
  NormalizedLandmark,
  SensorKey,
  SensorState,
  TrackingTelemetry,
} from '../types.ts';
import { classifyHandGesture, computePalmSize } from '../utils/gestures.ts';

export interface TrackingFrameResult {
  timestampMs: number;
  hand: HandFrame | null;
  poseLandmarks: NormalizedLandmark[] | null;
  faceLandmarks: NormalizedLandmark[] | null;
  poseVisibility: number | null;
  facePresence: number | null;
  fps: number;
  inferenceMs: number;
}

interface UseMediaPipeOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  cameraReady: boolean;
  selectedSensors: Record<SensorKey, boolean>;
  enabled: boolean;
  onFrame: (result: TrackingFrameResult) => void;
}

const INITIAL_TELEMETRY: TrackingTelemetry = {
  fps: 0,
  inferenceMs: 0,
  handConfidence: 0,
  poseVisibility: null,
  facePresence: null,
  voiceLevel: null,
  activeGesture: null,
  activeGestureScore: 0,
  isTrackingLow: true,
  frameCount: 0,
  fpsSamples: [],
  confidenceSamples: [],
};

function explainModelError(sensorName: string, err: unknown): { error: string; fix: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (/fetch|network|failed to load|404|cors/i.test(msg)) {
    return {
      error: `${sensorName} model could not download.`,
      fix: 'Check internet access to cdn.jsdelivr.net and storage.googleapis.com, then click Load Selected Sensors again.',
    };
  }
  if (/webgl|gpu|context/i.test(msg)) {
    return {
      error: `${sensorName} WebGL initialization failed.`,
      fix: 'Enable hardware acceleration in your browser or retry; CPU fallback is attempted automatically.',
    };
  }
  return {
    error: `${sensorName} failed: ${msg}`,
    fix: 'Reload the sensor module or continue with mouse & keyboard backup controls.',
  };
}

export function useMediaPipe({
  videoRef,
  cameraReady,
  selectedSensors,
  enabled,
  onFrame,
}: UseMediaPipeOptions) {
  const [sensorStates, setSensorStates] = useState<Record<'hand' | 'pose' | 'face', SensorState>>({
    hand: { status: 'idle' },
    pose: { status: 'disabled' },
    face: { status: 'disabled' },
  });
  const [telemetry, setTelemetry] = useState<TrackingTelemetry>(INITIAL_TELEMETRY);
  const [loadedKey, setLoadedKey] = useState('');

  const visionRef = useRef<Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> | null>(null);
  const gestureRef = useRef<GestureRecognizer | null>(null);
  const poseRef = useRef<PoseLandmarker | null>(null);
  const faceRef = useRef<FaceLandmarker | null>(null);
  const onFrameRef = useRef(onFrame);
  const wasPinchingRef = useRef(false);
  const wasDrawingRef = useRef(false);
  const mpTimestampRef = useRef(0);
  const telemetryRef = useRef<TrackingTelemetry>(INITIAL_TELEMETRY);
  const lastVideoTimeRef = useRef(-1);
  const lastFrameTsRef = useRef(0);
  const fpsWindowRef = useRef<number[]>([]);
  const lastUiPushRef = useRef(0);
  const cachedPoseRef = useRef<{ landmarks: NormalizedLandmark[] | null; visibility: number | null }>({
    landmarks: null,
    visibility: null,
  });
  const cachedFaceRef = useRef<{ landmarks: NormalizedLandmark[] | null; presence: number | null }>({
    landmarks: null,
    presence: null,
  });

  onFrameRef.current = onFrame;

  const disposeAll = useCallback(() => {
    try {
      gestureRef.current?.close();
    } catch {
      /* ignore */
    }
    try {
      poseRef.current?.close();
    } catch {
      /* ignore */
    }
    try {
      faceRef.current?.close();
    } catch {
      /* ignore */
    }
    gestureRef.current = null;
    poseRef.current = null;
    faceRef.current = null;
  }, []);

  const createWithDelegateFallback = useCallback(
    async <T,>(
      factory: (delegate: 'GPU' | 'CPU') => Promise<T>,
    ): Promise<T> => {
      try {
        return await factory('GPU');
      } catch {
        return await factory('CPU');
      }
    },
    [],
  );

  const loadSelectedSensors = useCallback(async () => {
    if (!visionRef.current) {
      try {
        visionRef.current = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);
      } catch (err) {
        const detail = explainModelError('MediaPipe WASM', err);
        setSensorStates({
          hand: { status: 'error', ...detail },
          pose: selectedSensors.pose ? { status: 'error', ...detail } : { status: 'disabled' },
          face: selectedSensors.face ? { status: 'error', ...detail } : { status: 'disabled' },
        });
        return;
      }
    }

    const vision = visionRef.current;

    // HAND (always required)
    if (!gestureRef.current) {
      setSensorStates((prev) => ({ ...prev, hand: { status: 'loading' } }));
      try {
        gestureRef.current = await createWithDelegateFallback((delegate) =>
          GestureRecognizer.createFromOptions(vision, {
            baseOptions: { modelAssetPath: MEDIAPIPE_MODELS.gesture, delegate },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.58,
            minHandPresenceConfidence: 0.58,
            minTrackingConfidence: 0.55,
          }),
        );
        setSensorStates((prev) => ({ ...prev, hand: { status: 'ready' } }));
      } catch (err) {
        setSensorStates((prev) => ({
          ...prev,
          hand: { status: 'error', ...explainModelError('Hand Gesture Recognizer', err) },
        }));
      }
    } else {
      setSensorStates((prev) => ({ ...prev, hand: { status: 'ready' } }));
    }

    // POSE (load ONLY when selected)
    if (selectedSensors.pose) {
      if (!poseRef.current) {
        setSensorStates((prev) => ({ ...prev, pose: { status: 'loading' } }));
        try {
          poseRef.current = await createWithDelegateFallback((delegate) =>
            PoseLandmarker.createFromOptions(vision, {
              baseOptions: { modelAssetPath: MEDIAPIPE_MODELS.pose, delegate },
              runningMode: 'VIDEO',
              numPoses: 1,
              minPoseDetectionConfidence: 0.55,
              minPosePresenceConfidence: 0.55,
              minTrackingConfidence: 0.5,
            }),
          );
          setSensorStates((prev) => ({ ...prev, pose: { status: 'ready' } }));
        } catch (err) {
          setSensorStates((prev) => ({
            ...prev,
            pose: { status: 'error', ...explainModelError('Pose Landmarker', err) },
          }));
        }
      } else {
        setSensorStates((prev) => ({ ...prev, pose: { status: 'ready' } }));
      }
    } else {
      try {
        poseRef.current?.close();
      } catch {
        /* ignore */
      }
      poseRef.current = null;
      setSensorStates((prev) => ({ ...prev, pose: { status: 'disabled' } }));
    }

    // FACE (load ONLY when selected)
    if (selectedSensors.face) {
      if (!faceRef.current) {
        setSensorStates((prev) => ({ ...prev, face: { status: 'loading' } }));
        try {
          faceRef.current = await createWithDelegateFallback((delegate) =>
            FaceLandmarker.createFromOptions(vision, {
              baseOptions: { modelAssetPath: MEDIAPIPE_MODELS.face, delegate },
              runningMode: 'VIDEO',
              numFaces: 1,
              minFaceDetectionConfidence: 0.55,
              minFacePresenceConfidence: 0.55,
              minTrackingConfidence: 0.5,
            }),
          );
          setSensorStates((prev) => ({ ...prev, face: { status: 'ready' } }));
        } catch (err) {
          setSensorStates((prev) => ({
            ...prev,
            face: { status: 'error', ...explainModelError('Face Landmarker', err) },
          }));
        }
      } else {
        setSensorStates((prev) => ({ ...prev, face: { status: 'ready' } }));
      }
    } else {
      try {
        faceRef.current?.close();
      } catch {
        /* ignore */
      }
      faceRef.current = null;
      setSensorStates((prev) => ({ ...prev, face: { status: 'disabled' } }));
    }

    setLoadedKey(`${selectedSensors.hand}-${selectedSensors.pose}-${selectedSensors.face}`);
  }, [createWithDelegateFallback, selectedSensors.face, selectedSensors.hand, selectedSensors.pose]);

  // Run real frame-by-frame inference at maximum camera speed using requestVideoFrameCallback
  // when supported, with requestAnimationFrame fallback. Optional Pose/Face run throttled
  // so air drawing stays zero-lag.
  // When camera turns OFF, immediately clear stale FPS/confidence/gesture telemetry
  useEffect(() => {
    if (!enabled || !cameraReady) {
      lastVideoTimeRef.current = -1;
      lastFrameTsRef.current = 0;
      fpsWindowRef.current = [];
      wasPinchingRef.current = false;
      wasDrawingRef.current = false;
      cachedPoseRef.current = { landmarks: null, visibility: null };
      cachedFaceRef.current = { landmarks: null, presence: null };
      telemetryRef.current = {
        ...INITIAL_TELEMETRY,
        fpsSamples: telemetryRef.current.fpsSamples,
        confidenceSamples: telemetryRef.current.confidenceSamples,
      };
      setTelemetry({
        ...INITIAL_TELEMETRY,
        fpsSamples: telemetryRef.current.fpsSamples,
        confidenceSamples: telemetryRef.current.confidenceSamples,
      });
      return;
    }
    let active = true;
    let rafId = 0;
    let rvfcId = 0;
    const video = videoRef.current;

    const processFrame = () => {
      if (!active) return;
      const vid = videoRef.current;
      if (!vid || vid.readyState < 2 || vid.currentTime === lastVideoTimeRef.current) {
        return;
      }

      const nowMs = performance.now();
      lastVideoTimeRef.current = vid.currentTime;

      if (lastFrameTsRef.current > 0) {
        const dt = nowMs - lastFrameTsRef.current;
        if (dt > 0) {
          const instantFps = 1000 / dt;
          fpsWindowRef.current.push(instantFps);
          if (fpsWindowRef.current.length > 20) fpsWindowRef.current.shift();
        }
      }
      lastFrameTsRef.current = nowMs;

      const avgFps =
        fpsWindowRef.current.length > 0
          ? fpsWindowRef.current.reduce((a, b) => a + b, 0) / fpsWindowRef.current.length
          : 0;

      const infStart = performance.now();
      // MediaPipe VIDEO mode requires strictly increasing integer millisecond timestamps
      const mpTs = Math.max(mpTimestampRef.current + 1, Math.round(nowMs));
      mpTimestampRef.current = mpTs;
      let handFrame: HandFrame | null = null;
      const frameIdx = telemetryRef.current.frameCount;

      if (gestureRef.current) {
        try {
          const result = gestureRef.current.recognizeForVideo(vid, mpTs);
          const rawLandmarks = result.landmarks?.[0];
          const topGesture = result.gestures?.[0]?.[0];
          const handed = result.handednesses?.[0]?.[0];

          if (rawLandmarks && rawLandmarks.length === 21) {
            // Mirror x coordinates to match mirrored webcam view
            const mirrored: NormalizedLandmark[] = rawLandmarks.map((lm) => ({
              x: 1 - lm.x,
              y: lm.y,
              z: lm.z,
              visibility: lm.visibility,
            }));

            const mpName = topGesture?.categoryName ?? '';
            const mpScore = topGesture?.score ?? 0;
            const palmSize = computePalmSize(mirrored);
            const classified = classifyHandGesture(
              mirrored,
              mpName,
              mpScore,
              wasPinchingRef.current,
              wasDrawingRef.current,
            );
            wasPinchingRef.current = classified.gesture === 'pinch';
            wasDrawingRef.current = classified.gesture === 'index_up';

            handFrame = {
              landmarks: mirrored,
              gestureName: mpName,
              gestureScore: mpScore,
              handedness: handed?.categoryName ?? 'Hand',
              palmSize,
              indexTip: { x: mirrored[8].x, y: mirrored[8].y },
              thumbTip: { x: mirrored[4].x, y: mirrored[4].y },
              pinchDistance: classified.pinchRatio,
              detectedGesture: classified.gesture,
              gestureConfidence: classified.confidence,
            };
          } else {
            wasPinchingRef.current = false;
            wasDrawingRef.current = false;
          }
        } catch (err) {
          wasPinchingRef.current = false;
          wasDrawingRef.current = false;
          console.warn('GestureRecognizer frame skipped:', err);
        }
      }

      // Throttle optional Pose to every 3rd frame so hand drawing never lags
      if (poseRef.current) {
        if (frameIdx % 3 === 0) {
          try {
            const poseRes = poseRef.current.detectForVideo(vid, mpTs);
            const rawPose = poseRes.landmarks?.[0];
            if (rawPose && rawPose.length > 0) {
              const mirroredPose = rawPose.map((lm) => ({
                x: 1 - lm.x,
                y: lm.y,
                z: lm.z,
                visibility: lm.visibility,
              }));
              const visValues = rawPose.map((lm) => lm.visibility ?? 0).filter((v) => v > 0);
              const vis = visValues.length > 0
                ? visValues.reduce((a, b) => a + b, 0) / visValues.length
                : 0;
              cachedPoseRef.current = { landmarks: mirroredPose, visibility: vis };
            } else {
              cachedPoseRef.current = { landmarks: null, visibility: 0 };
            }
          } catch {
            /* ignore */
          }
        }
      } else {
        cachedPoseRef.current = { landmarks: null, visibility: null };
      }

      // Throttle optional Face to every 4th frame so hand drawing never lags
      if (faceRef.current) {
        if (frameIdx % 4 === 0) {
          try {
            const faceRes = faceRef.current.detectForVideo(vid, mpTs);
            const rawFace = faceRes.faceLandmarks?.[0];
            if (rawFace && rawFace.length > 0) {
              const mirroredFace = rawFace.map((lm) => ({
                x: 1 - lm.x,
                y: lm.y,
                z: lm.z,
              }));
              cachedFaceRef.current = { landmarks: mirroredFace, presence: 1 };
            } else {
              cachedFaceRef.current = { landmarks: null, presence: 0 };
            }
          } catch {
            /* ignore */
          }
        }
      } else {
        cachedFaceRef.current = { landmarks: null, presence: null };
      }

      const poseLandmarks = cachedPoseRef.current.landmarks;
      const poseVisibility = cachedPoseRef.current.visibility;
      const faceLandmarks = cachedFaceRef.current.landmarks;
      const facePresence = cachedFaceRef.current.presence;

      const inferenceMs = performance.now() - infStart;
      const handConfidence = handFrame?.gestureConfidence ?? 0;
      const isTrackingLow = !handFrame || handConfidence < THRESHOLDS.minDrawConfidence;

      const nextTele = telemetryRef.current;
      nextTele.fps = avgFps;
      nextTele.inferenceMs = inferenceMs;
      nextTele.handConfidence = handConfidence;
      nextTele.poseVisibility = poseVisibility;
      nextTele.facePresence = facePresence;
      nextTele.activeGesture = handFrame?.detectedGesture ?? null;
      nextTele.activeGestureScore = handConfidence;
      nextTele.isTrackingLow = isTrackingLow;
      nextTele.frameCount += 1;

      if (nextTele.frameCount % 6 === 0 && avgFps > 0) {
        nextTele.fpsSamples.push(Number(avgFps.toFixed(1)));
        if (nextTele.fpsSamples.length > 240) nextTele.fpsSamples.shift();
        if (handConfidence > 0) {
          nextTele.confidenceSamples.push(Number(handConfidence.toFixed(3)));
          if (nextTele.confidenceSamples.length > 240) nextTele.confidenceSamples.shift();
        }
      }

      onFrameRef.current({
        timestampMs: nowMs,
        hand: handFrame,
        poseLandmarks,
        faceLandmarks,
        poseVisibility,
        facePresence,
        fps: avgFps,
        inferenceMs,
      });

      if (nowMs - lastUiPushRef.current >= 140) {
        lastUiPushRef.current = nowMs;
        setTelemetry({
          ...nextTele,
          fpsSamples: nextTele.fpsSamples,
          confidenceSamples: nextTele.confidenceSamples,
        });
      }
    };

    const rvfcVideo = video as (HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
      cancelVideoFrameCallback?: (id: number) => void;
    }) | null;

    if (rvfcVideo && typeof rvfcVideo.requestVideoFrameCallback === 'function') {
      const onVideoFrame = () => {
        if (!active) return;
        processFrame();
        rvfcId = rvfcVideo.requestVideoFrameCallback!(onVideoFrame);
      };
      rvfcId = rvfcVideo.requestVideoFrameCallback(onVideoFrame);
      return () => {
        active = false;
        rvfcVideo.cancelVideoFrameCallback?.(rvfcId);
      };
    }

    const tick = () => {
      if (!active) return;
      rafId = requestAnimationFrame(tick);
      processFrame();
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      active = false;
      cancelAnimationFrame(rafId);
    };
  }, [cameraReady, enabled, videoRef]);

  useEffect(() => {
    return () => disposeAll();
  }, [disposeAll]);

  return {
    sensorStates,
    telemetry,
    telemetryRef,
    loadedKey,
    loadSelectedSensors,
    disposeAll,
  };
}
