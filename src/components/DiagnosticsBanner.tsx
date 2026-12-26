import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { SensorState } from '../types.ts';

interface FailedItem {
  sensor: string;
  state: SensorState;
  onRetry?: () => void;
}

interface DiagnosticsBannerProps {
  items: FailedItem[];
}

export function DiagnosticsBanner({ items }: DiagnosticsBannerProps) {
  const failures = items.filter((item) => item.state.status === 'error');
  if (failures.length === 0) return null;

  return (
    <div className="diagnostics-banner" role="alert">
      {failures.map((item) => (
        <div key={item.sensor} className="diag-row">
          <AlertTriangle size={18} className="diag-icon" />
          <div className="diag-copy">
            <strong>{item.sensor} failed:</strong> {item.state.error}
            {item.state.fix && <span className="diag-fix"> Fix: {item.state.fix}</span>}
          </div>
          {item.onRetry && (
            <button type="button" className="diag-retry" onClick={item.onRetry}>
              <RefreshCw size={14} />
              Retry
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
