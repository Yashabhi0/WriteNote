import {
  Activity,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Eye,
  Hand,
  Loader2,
  Mic,
  Play,
  SkipForward,
  Terminal,
  User,
} from 'lucide-react';
import { GESTURE_DEFINITIONS, PRACTICE_ORDER } from '../constants.ts';
import type { GestureId, SensorKey, SensorState, SetupStep, TrackingTelemetry } from '../types.ts';

interface BottomSetupPanelProps {
  step: SetupStep;
  onChangeStep: (step: SetupStep) => void;
  cameraState: SensorState;
  cameraResolution: { width: number; height: number } | null;
  onAllowCamera: () => void;
  onStopCamera: () => void;
  selectedSensors: Record<SensorKey, boolean>;
  onToggleSensor: (sensor: SensorKey) => void;
  sensorStates: Record<'hand' | 'pose' | 'face', SensorState>;
  voiceState: SensorState;
  onLoadSensors: () => void;
  practicedGestures: Set<GestureId>;
  onResetPractice: () => void;
  onSkipPractice: () => void;
  practiceSkipped: boolean;
  onStartSession: () => void;
  telemetry: TrackingTelemetry;
  voiceLevel: number | null;
  lastVoiceTranscript?: string;
  strokeCount: number;
  selectedPenLabel: string;
}

const STEPS: { id: SetupStep; num: string; label: string }[] = [
  { id: 'camera', num: '1', label: 'Allow Camera' },
  { id: 'sensors', num: '2', label: 'Select Sensors' },
  { id: 'practice', num: '3', label: 'Calibrate & Practice' },
  { id: 'session', num: '4', label: 'Start Session' },
];

function badgeFor(status: SensorState['status']): { text: string; cls: string } {
  switch (status) {
    case 'ready':
      return { text: 'READY', cls: 'ok' };
    case 'loading':
      return { text: 'LOADING', cls: 'loading' };
    case 'error':
      return { text: 'FAILED', cls: 'err' };
    case 'disabled':
      return { text: 'OFF', cls: 'off' };
    default:
      return { text: 'IDLE', cls: 'off' };
  }
}

export function BottomSetupPanel({
  step,
  onChangeStep,
  cameraState,
  cameraResolution,
  onAllowCamera,
  onStopCamera,
  selectedSensors,
  onToggleSensor,
  sensorStates,
  voiceState,
  onLoadSensors,
  practicedGestures,
  onResetPractice,
  onSkipPractice,
  practiceSkipped,
  onStartSession,
  telemetry,
  voiceLevel,
  lastVoiceTranscript,
  strokeCount,
  selectedPenLabel,
}: BottomSetupPanelProps) {
  const allPracticed = PRACTICE_ORDER.every((g) => practicedGestures.has(g));
  const sessionUnlocked = allPracticed || practiceSkipped;
  const anySensorLoading =
    sensorStates.hand.status === 'loading' ||
    sensorStates.pose.status === 'loading' ||
    sensorStates.face.status === 'loading' ||
    voiceState.status === 'loading';

  const statusForSensor = (key: SensorKey): SensorState =>
    key === 'voice' ? voiceState : sensorStates[key];

  return (
    <section className="bottom-panel" aria-label="Setup and practice panels">
      <div className="step-rail">
        {STEPS.map((s) => {
          const isCurrent = step === s.id;
          const locked = s.id === 'session' && !sessionUnlocked;
          return (
            <button
              key={s.id}
              type="button"
              className={`step-tab ${isCurrent ? 'active' : ''} ${locked ? 'locked' : ''}`}
              disabled={locked}
              onClick={() => onChangeStep(s.id)}
            >
              <span className="step-num">{s.num}</span>
              <span>{s.label}</span>
            </button>
          );
        })}

        <div className="rail-spacer" />

        <div className="live-telemetry-mini">
          <span title="Measured FPS">
            <Activity size={13} /> {telemetry.fps > 0 ? `${telemetry.fps.toFixed(1)} FPS` : '— FPS'}
          </span>
          <span title="Model inference duration">
            <Cpu size={13} /> {telemetry.inferenceMs > 0 ? `${telemetry.inferenceMs.toFixed(1)} ms` : '— ms'}
          </span>
          <span title="Strokes drawn on board">{strokeCount} strokes</span>
        </div>
      </div>

      <div className="bottom-content">
        {step === 'camera' && (
          <div className="setup-grid camera-step">
            <div className="setup-info">
              <h2>Step 1 — Allow Camera</h2>
              <p>
                Video is processed 100% locally on your device with MediaPipe Tasks Vision. Nothing
                is uploaded, and no account or backend is used.
              </p>
              <div className="setup-meta-row">
                <span className={`mini-badge ${badgeFor(cameraState.status).cls}`}>
                  Camera: {badgeFor(cameraState.status).text}
                </span>
                {cameraResolution && (
                  <span className="mini-badge ok">
                    {cameraResolution.width}×{cameraResolution.height} mirrored
                  </span>
                )}
              </div>
            </div>
            <div className="setup-actions">
              {cameraState.status === 'ready' || cameraState.status === 'loading' ? (
                <button
                  type="button"
                  className="danger-btn"
                  onClick={onStopCamera}
                >
                  <CameraOff size={16} />
                  Stop Camera
                </button>
              ) : (
                <button
                  type="button"
                  className="primary-btn"
                  onClick={onAllowCamera}
                >
                  <Camera size={16} />
                  Turn Camera On
                </button>
              )}
              <button
                type="button"
                className="secondary-btn"
                onClick={() => onChangeStep('sensors')}
              >
                Next: Sensors
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}

        {step === 'sensors' && (
          <div className="setup-grid sensors-step">
            <div className="sensor-cards">
              {(
                [
                  {
                    key: 'hand' as const,
                    label: 'Hand Tracking',
                    desc: 'Required for drawing & all 7 air gestures',
                    required: true,
                    icon: <Hand size={16} />,
                  },
                  {
                    key: 'pose' as const,
                    label: 'Pose Landmarker',
                    desc: 'Optional upper-body posture overlay',
                    required: false,
                    icon: <User size={16} />,
                  },
                  {
                    key: 'face' as const,
                    label: 'Face Landmarker',
                    desc: 'Optional presenter face mesh presence',
                    required: false,
                    icon: <Eye size={16} />,
                  },
                  {
                    key: 'voice' as const,
                    label: 'Voice Mic',
                    desc: 'Optional; requests mic ONLY if selected',
                    required: false,
                    icon: <Mic size={16} />,
                  },
                ] as const
              ).map((item) => {
                const checked = selectedSensors[item.key];
                const st = badgeFor(statusForSensor(item.key).status);
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`sensor-card ${checked ? 'selected' : ''}`}
                    onClick={() => !item.required && onToggleSensor(item.key)}
                    disabled={item.required}
                  >
                    <div className="sensor-card-top">
                      <span className="sensor-icon">{item.icon}</span>
                      <span className={`mini-badge ${st.cls}`}>{st.text}</span>
                    </div>
                    <div className="sensor-card-title">
                      {item.label} {item.required && <em>(Required)</em>}
                    </div>
                    <p className="sensor-card-desc">{item.desc}</p>
                    <span className="sensor-check">{checked ? <Check size={13} /> : 'Off'}</span>
                  </button>
                );
              })}
            </div>
            <div className="setup-actions column">
              <button
                type="button"
                className="primary-btn"
                onClick={onLoadSensors}
                disabled={anySensorLoading}
              >
                {anySensorLoading ? <Loader2 size={16} className="spin" /> : <Cpu size={16} />}
                Load Selected Sensors
              </button>
              <div className="nav-pair">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => onChangeStep('camera')}
                >
                  <ChevronLeft size={15} /> Back
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => onChangeStep('practice')}
                >
                  Practice <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 'practice' && (
          <div className="practice-wrap">
            <div className="practice-head">
              <div>
                <h2>Step 3 — Calibrate &amp; Practice</h2>
                <p>
                  Perform each gesture once (or use backup keys). Done:{' '}
                  <strong>
                    {practicedGestures.size}/{PRACTICE_ORDER.length}
                  </strong>
                </p>
              </div>
              <div className="practice-actions">
                <button type="button" className="secondary-btn" onClick={onResetPractice}>
                  Reset
                </button>
                <button type="button" className="secondary-btn" onClick={onSkipPractice}>
                  <SkipForward size={14} /> Skip Practice
                </button>
                <button
                  type="button"
                  className="primary-btn"
                  disabled={!sessionUnlocked}
                  onClick={onStartSession}
                >
                  <Play size={15} /> Start Session
                </button>
              </div>
            </div>
            <div className="practice-strip">
              {PRACTICE_ORDER.map((id) => {
                const def = GESTURE_DEFINITIONS.find((g) => g.id === id)!;
                const done = practicedGestures.has(id);
                const live = telemetry.activeGesture === id;
                return (
                  <div
                    key={id}
                    className={`practice-chip ${done ? 'done' : ''} ${live ? 'live' : ''}`}
                  >
                    <span className="practice-chip-icon">
                      {done ? <CheckCircle2 size={15} /> : <span className="empty-dot" />}
                    </span>
                    <div>
                      <div className="practice-chip-label">{def.label}</div>
                      <div className="practice-chip-sub">
                        {done
                          ? 'Verified'
                          : live
                            ? `${Math.round(telemetry.activeGestureScore * 100)}%`
                            : def.shortcut}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {step === 'session' && (
          <div className="session-strip">
            <div className="telemetry-tile">
              <span className="tile-label">Hand Confidence</span>
              <span className="tile-value">
                {telemetry.handConfidence > 0
                  ? `${Math.round(telemetry.handConfidence * 100)}%`
                  : '—'}
              </span>
              <div className="tile-bar">
                <div
                  className={`tile-fill ${telemetry.isTrackingLow ? 'warn' : ''}`}
                  style={{ width: `${Math.round(telemetry.handConfidence * 100)}%` }}
                />
              </div>
            </div>
            <div className="telemetry-tile">
              <span className="tile-label">Active Tool</span>
              <span className="tile-value">{selectedPenLabel}</span>
              <span className="tile-sub">Index up to draw • Hold 1s on buttons</span>
            </div>
            <div className="telemetry-tile">
              <span className="tile-label">Optional Sensors</span>
              <span className="tile-sub-list">
                Pose:{' '}
                <strong>
                  {telemetry.poseVisibility !== null
                    ? `${Math.round(telemetry.poseVisibility * 100)}%`
                    : 'Off'}
                </strong>{' '}
                · Face:{' '}
                <strong>
                  {telemetry.facePresence !== null
                    ? telemetry.facePresence > 0
                      ? 'Detected'
                      : 'Searching'
                    : 'Off'}
                </strong>
              </span>
              <span className="tile-sub">
                Voice:{' '}
                {voiceLevel !== null ? (
                  <span className="voice-meter">
                    <span style={{ width: `${Math.round(voiceLevel * 100)}%` }} />
                  </span>
                ) : (
                  'Off (say commands once enabled)'
                )}
              </span>
              {lastVoiceTranscript && (
                <span className="tile-sub">Heard: “{lastVoiceTranscript}”</span>
              )}
            </div>
            <div className="telemetry-tile python-tile">
              <span className="tile-label">
                <Terminal size={12} /> Python Enhancer
              </span>
              <span className="tile-sub">
                Export JSON from the left menu, then run:
              </span>
              <code className="mini-cmd">python python/export_enhancer.py session.json</code>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
