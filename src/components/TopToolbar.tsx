import { Brush, Camera, CameraOff, Eraser, Hand, Highlighter, MousePointer, PenLine, Sparkles } from 'lucide-react';
import { COLOR_CONFIGS, PEN_CONFIGS } from '../constants.ts';
import type { ColorKey, PenType } from '../types.ts';

interface TopToolbarProps {
  selectedPen: PenType | null;
  onSelectPen: (pen: PenType) => void;
  selectedColor: ColorKey;
  onSelectColor: (color: ColorKey) => void;
  fps: number;
  confidence: number;
  cameraReady: boolean;
  cameraLoading: boolean;
  handReady: boolean;
  paused: boolean;
  isRecording: boolean;
  mouseBackupEnabled: boolean;
  onToggleMouseBackup: () => void;
  onToggleCamera: () => void;
}

function renderPenIcon(id: PenType) {
  switch (id) {
    case 'marker':
      return <Brush size={16} />;
    case 'pen':
      return <PenLine size={16} />;
    case 'highlighter':
      return <Highlighter size={16} />;
    case 'eraser':
      return <Eraser size={16} />;
  }
}

export function TopToolbar({
  selectedPen,
  onSelectPen,
  selectedColor,
  onSelectColor,
  fps,
  confidence,
  cameraReady,
  cameraLoading,
  handReady,
  paused,
  isRecording,
  mouseBackupEnabled,
  onToggleMouseBackup,
  onToggleCamera,
}: TopToolbarProps) {
  const showColors =
    selectedPen === 'marker' || selectedPen === 'pen' || selectedPen === 'highlighter';

  return (
    <header className="top-toolbar">
      <div className="brand">
        <div className="brand-icon" aria-hidden="true">
          <Sparkles size={18} />
        </div>
        <div>
          <h1 className="brand-title">GesturePen Studio</h1>
          <p className="brand-subtitle">On-device air-drawing presenter</p>
        </div>
      </div>

      <div className="toolbar-center">
        <div className="pen-bar" role="group" aria-label="Pen selector">
          {PEN_CONFIGS.map((pen) => {
            const active = selectedPen === pen.id;
            return (
              <button
                key={pen.id}
                type="button"
                data-dwell="true"
                data-dwell-label={pen.label}
                className={`pen-pill ${active ? 'active' : ''}`}
                onClick={() => onSelectPen(pen.id)}
                title={`${pen.description} (Key: ${pen.shortcut})`}
              >
                {renderPenIcon(pen.id)}
                <span>{pen.label}</span>
                <kbd>{pen.shortcut}</kbd>
              </button>
            );
          })}
        </div>

        <div className={`color-bar ${showColors ? 'visible' : 'hidden'}`} role="group" aria-label="Colour selector">
          {showColors ? (
            COLOR_CONFIGS.map((color) => {
              const active = selectedColor === color.id;
              return (
                <button
                  key={color.id}
                  type="button"
                  data-dwell="true"
                  data-dwell-label={color.label}
                  className={`color-swatch ${active ? 'active' : ''}`}
                  onClick={() => onSelectColor(color.id)}
                  title={`${color.label} (${color.shortcut})`}
                  style={{
                    ['--swatch' as string]: color.hex,
                    ['--swatch-glow' as string]: color.glow,
                  }}
                >
                  <span className="swatch-dot" />
                  <span className="swatch-label">{color.label}</span>
                </button>
              );
            })
          ) : (
            <span className="color-hint">
              {selectedPen === 'eraser'
                ? 'Eraser active — pick Marker, Pen or Highlighter for colours'
                : 'Select a drawing pen first to reveal colours'}
            </span>
          )}
        </div>
      </div>

      <div className="status-cluster">
        <button
          type="button"
          className={`cam-toggle-pill ${cameraReady || cameraLoading ? 'on' : 'off'}`}
          data-dwell="true"
          data-dwell-label={cameraReady || cameraLoading ? 'Camera Off' : 'Camera On'}
          onClick={onToggleCamera}
          title="Stop or start the webcam completely (V)"
        >
          {cameraReady || cameraLoading ? <CameraOff size={13} /> : <Camera size={13} />}
          {cameraReady || cameraLoading ? 'Stop Cam' : 'Start Cam'}
        </button>
        <button
          type="button"
          className={`mode-toggle-pill ${mouseBackupEnabled ? 'backup' : 'sensor'}`}
          data-dwell="true"
          data-dwell-label={mouseBackupEnabled ? 'Sensor Only' : 'Mouse Backup'}
          onClick={onToggleMouseBackup}
          title="Toggle between Sensor-Only Air Drawing (default) and Mouse Backup drawing"
        >
          {mouseBackupEnabled ? <MousePointer size={13} /> : <Hand size={13} />}
          {mouseBackupEnabled ? '+Mouse' : 'Air Only'}
        </button>
        {isRecording && (
          <span className="status-pill rec">
            <span className="pulse-dot" />
            REC
          </span>
        )}
        <span className={`status-pill ${paused ? 'warn' : handReady ? 'live' : ''}`}>
          {paused ? 'PAUSED' : handReady ? 'LIVE' : cameraReady ? 'CAM ON' : 'STANDBY'}
        </span>
        <div className="metric-chip" title="Measured real-time frame rate">
          <span className="metric-label">FPS</span>
          <span className="metric-val">{fps > 0 ? fps.toFixed(0) : '—'}</span>
        </div>
        <div className="metric-chip" title="Measured MediaPipe hand gesture confidence">
          <span className="metric-label">CONF</span>
          <span className="metric-val">
            {confidence > 0 ? `${Math.round(confidence * 100)}%` : '—'}
          </span>
        </div>
      </div>
    </header>
  );
}
