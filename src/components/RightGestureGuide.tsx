import {
  CheckCircle2,
  CircleDot,
  Hand,
  Pointer,
  Scissors,
  ShieldAlert,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { GESTURE_DEFINITIONS } from '../constants.ts';
import type { GestureId } from '../types.ts';

interface RightGestureGuideProps {
  activeGesture: GestureId | null;
  activeConfidence: number;
  practicedGestures: Set<GestureId>;
  fistHoldProgress: number;
  showPracticeBadges: boolean;
  onTriggerBackup: (gesture: GestureId) => void;
}

function renderGestureIcon(id: GestureId) {
  switch (id) {
    case 'index_up':
      return <Pointer size={16} />;
    case 'open_palm':
      return <Hand size={16} />;
    case 'two_fingers':
      return <Scissors size={16} />;
    case 'pinch':
      return <CircleDot size={16} />;
    case 'fist':
      return <ShieldAlert size={16} />;
    case 'thumbs_up':
      return <ThumbsUp size={16} />;
    case 'thumbs_down':
      return <ThumbsDown size={16} />;
  }
}

export function RightGestureGuide({
  activeGesture,
  activeConfidence,
  practicedGestures,
  fistHoldProgress,
  showPracticeBadges,
  onTriggerBackup,
}: RightGestureGuideProps) {
  return (
    <aside className="right-guide" aria-label="Gesture guide">
      <div className="guide-header">
        <span className="section-label">GESTURE GUIDE</span>
        <span className="guide-live-tag">
          {activeGesture ? `${Math.round(activeConfidence * 100)}%` : 'Idle'}
        </span>
      </div>

      <div className="guide-list">
        {GESTURE_DEFINITIONS.map((g) => {
          const isActive = activeGesture === g.id;
          const isDone = practicedGestures.has(g.id);
          const barPct =
            g.id === 'fist' && fistHoldProgress > 0
              ? Math.round(fistHoldProgress * 100)
              : isActive
                ? Math.round(activeConfidence * 100)
                : 0;

          return (
            <button
              key={g.id}
              type="button"
              className={`guide-card ${isActive ? 'active' : ''} ${isDone && showPracticeBadges ? 'done' : ''}`}
              style={{ ['--accent' as string]: g.badgeColor }}
              onClick={() => onTriggerBackup(g.id)}
              title={`Click or press ${g.shortcut} as backup`}
            >
              <div className="guide-card-top">
                <div className="guide-icon">{renderGestureIcon(g.id)}</div>
                <div className="guide-meta">
                  <div className="guide-name-row">
                    <span className="guide-name">{g.label}</span>
                    {showPracticeBadges && isDone && (
                      <CheckCircle2 size={14} className="guide-check" />
                    )}
                  </div>
                  <p className="guide-action">{g.action}</p>
                </div>
              </div>
              <div className="guide-card-foot">
                <kbd>{g.shortcut}</kbd>
                <span className="guide-conf">
                  {g.id === 'fist' && fistHoldProgress > 0
                    ? `Hold ${Math.round(fistHoldProgress * 100)}%`
                    : isActive
                      ? `${Math.round(activeConfidence * 100)}%`
                      : '—'}
                </span>
              </div>
              <div className="guide-progress-track">
                <div className="guide-progress-fill" style={{ width: `${barPct}%` }} />
              </div>
            </button>
          );
        })}
      </div>

      <div className="guide-tip">
        Click any card or use keyboard shortcuts as an instant backup for air gestures.
      </div>
    </aside>
  );
}
