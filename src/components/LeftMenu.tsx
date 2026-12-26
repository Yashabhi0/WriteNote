import {
  Camera,
  CameraOff,
  Download,
  Eraser,
  FileJson,
  LayoutGrid,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Square,
  Sun,
  Undo2,
  Video,
} from 'lucide-react';
import type { BoardMode } from '../types.ts';

interface LeftMenuProps {
  open: boolean;
  onToggleOpen: () => void;
  paused: boolean;
  onTogglePause: () => void;
  boardMode: BoardMode;
  onChangeBoardMode: (mode: BoardMode) => void;
  cameraActive: boolean;
  onToggleCamera: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClearBoard: () => void;
  onSavePng: () => void;
  onExportJson: () => void;
  isRecording: boolean;
  recordingSec: number;
  onToggleRecord: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onResetAll: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function LeftMenu({
  open,
  onToggleOpen,
  paused,
  onTogglePause,
  boardMode,
  onChangeBoardMode,
  cameraActive,
  onToggleCamera,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClearBoard,
  onSavePng,
  onExportJson,
  isRecording,
  recordingSec,
  onToggleRecord,
  isFullscreen,
  onToggleFullscreen,
  onResetAll,
}: LeftMenuProps) {
  return (
    <aside className={`left-menu ${open ? 'open' : 'collapsed'}`} aria-label="Session controls">
      <div className="left-menu-header">
        {open && <span className="section-label">CONTROLS</span>}
        <button
          type="button"
          className="icon-btn"
          data-dwell="true"
          data-dwell-label={open ? 'Hide menu' : 'Show menu'}
          onClick={onToggleOpen}
          title={open ? 'Collapse menu (M / Open Palm)' : 'Expand menu (M / Open Palm)'}
        >
          {open ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
        </button>
      </div>

      <div className="menu-group">
        {open && <span className="menu-group-label">Stage</span>}
        <button
          type="button"
          className={`menu-btn ${cameraActive ? 'danger' : 'active'}`}
          data-dwell="true"
          data-dwell-label={cameraActive ? 'Stop Cam' : 'Start Cam'}
          onClick={onToggleCamera}
          title="Turn webcam completely off / on (V)"
        >
          {cameraActive ? <CameraOff size={16} /> : <Camera size={16} />}
          {open && <span>{cameraActive ? 'Stop Camera' : 'Start Camera'}</span>}
        </button>
        <button
          type="button"
          className={`menu-btn ${boardMode === 'camera' ? 'active' : ''}`}
          data-dwell="true"
          data-dwell-label="Camera View"
          onClick={() => onChangeBoardMode('camera')}
          title="Draw over live camera (B)"
        >
          <Camera size={16} />
          {open && <span>Live Camera</span>}
        </button>
        <button
          type="button"
          className={`menu-btn ${boardMode === 'blank-dark' ? 'active' : ''}`}
          data-dwell="true"
          data-dwell-label="Dark Board"
          onClick={() => onChangeBoardMode('blank-dark')}
          title="Switch to blank neon dark board (B)"
        >
          <LayoutGrid size={16} />
          {open && <span>Dark Board</span>}
        </button>
        <button
          type="button"
          className={`menu-btn ${boardMode === 'blank-light' ? 'active' : ''}`}
          data-dwell="true"
          data-dwell-label="Light Board"
          onClick={() => onChangeBoardMode('blank-light')}
          title="Switch to blank light board"
        >
          <Sun size={16} />
          {open && <span>Light Board</span>}
        </button>
      </div>

      <div className="menu-group">
        {open && <span className="menu-group-label">Canvas</span>}
        <button
          type="button"
          className={`menu-btn ${paused ? 'active-warn' : ''}`}
          data-dwell="true"
          data-dwell-label={paused ? 'Resume' : 'Pause'}
          onClick={onTogglePause}
          title="Pause / Resume drawing (M)"
        >
          {paused ? <Play size={16} /> : <Pause size={16} />}
          {open && <span>{paused ? 'Resume' : 'Pause'}</span>}
        </button>
        <button
          type="button"
          className="menu-btn"
          data-dwell="true"
          data-dwell-label="Undo"
          disabled={!canUndo}
          onClick={onUndo}
          title="Undo (Ctrl+Z)"
        >
          <Undo2 size={16} />
          {open && <span>Undo</span>}
        </button>
        <button
          type="button"
          className="menu-btn"
          data-dwell="true"
          data-dwell-label="Redo"
          disabled={!canRedo}
          onClick={onRedo}
          title="Redo (Ctrl+Y)"
        >
          <Redo2 size={16} />
          {open && <span>Redo</span>}
        </button>
        <button
          type="button"
          className="menu-btn danger"
          data-dwell="true"
          data-dwell-label="Clear Board"
          onClick={onClearBoard}
          title="Clear board with Undo (X or hold Fist 2s)"
        >
          <Eraser size={16} />
          {open && <span>Clear Board</span>}
        </button>
      </div>

      <div className="menu-group">
        {open && <span className="menu-group-label">Output</span>}
        <button
          type="button"
          className="menu-btn"
          data-dwell="true"
          data-dwell-label="Save PNG"
          onClick={onSavePng}
          title="Save snapshot as PNG (S)"
        >
          <Download size={16} />
          {open && <span>Save Image</span>}
        </button>
        <button
          type="button"
          className="menu-btn"
          data-dwell="true"
          data-dwell-label="Export JSON"
          onClick={onExportJson}
          title="Export session JSON for Python SVG/report enhancer"
        >
          <FileJson size={16} />
          {open && <span>Export JSON</span>}
        </button>
        <button
          type="button"
          className={`menu-btn ${isRecording ? 'active-rec' : ''}`}
          data-dwell="true"
          data-dwell-label={isRecording ? 'Stop Rec' : 'Record'}
          onClick={onToggleRecord}
          title="Record session with voice (R)"
        >
          {isRecording ? <Square size={15} /> : <Video size={16} />}
          {open && (
            <span>{isRecording ? `Stop ${formatDuration(recordingSec)}` : 'Record'}</span>
          )}
        </button>
        <button
          type="button"
          className="menu-btn"
          data-dwell="true"
          data-dwell-label={isFullscreen ? 'Exit Full' : 'Fullscreen'}
          onClick={onToggleFullscreen}
          title="Toggle full-screen (F)"
        >
          {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          {open && <span>{isFullscreen ? 'Exit Full' : 'Full-Screen'}</span>}
        </button>
      </div>

      <div className="menu-group menu-footer">
        <button
          type="button"
          className="menu-btn subtle"
          data-dwell="true"
          data-dwell-label="Reset Setup"
          onClick={onResetAll}
          title="Return to setup wizard"
        >
          <RotateCcw size={15} />
          {open && <span>Setup Wizard</span>}
        </button>
      </div>
    </aside>
  );
}
