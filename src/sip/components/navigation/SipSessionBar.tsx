import React from 'react';
import { Download } from 'lucide-react';
import { Button } from '../../../components/ui/Button';

export type ViewMode = 'strategy' | 'member' | 'guest';

const VIEWS: [ViewMode, string][] = [
  ['strategy', 'Strategieführung'],
  ['member', 'Mitglied'],
  ['guest', 'Gast'],
];

interface SipSessionBarProps {
  title: string;
  acceptedCount: number;
  rejectedCount: number;
  /** Nur für Admin und Strategieführung */
  leader?: {
    viewMode: ViewMode;
    onSelectViewMode: (mode: ViewMode) => void;
    onExport: () => void;
  };
}

export const SipSessionBar: React.FC<SipSessionBarProps> = ({
  title,
  acceptedCount,
  rejectedCount,
  leader,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pt-4 sm:px-5">
    {/* Die Zähler bleiben immer in einer Zeile. Ist zu wenig Platz, wird der Titel gekürzt. */}
    <p className="flex min-w-0 max-w-full items-baseline gap-1.5 text-[15px] text-muted">
      <strong className="min-w-0 truncate font-semibold text-fg" title={title}>
        {title}
      </strong>
      <span className="shrink-0 whitespace-nowrap">
        · {acceptedCount} angenommen · {rejectedCount} abgelehnt
      </span>
    </p>
    {leader && (
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-[15px] text-muted">
          Ansicht
          <select
            value={leader.viewMode}
            onChange={(e) => leader.onSelectViewMode(e.target.value as ViewMode)}
            className="min-h-11 rounded-lg border border-control bg-panel px-3 py-2 text-base text-fg"
          >
            {VIEWS.map(([mode, label]) => (
              <option key={mode} value={mode}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {leader.viewMode === 'strategy' && (
          <Button variant="quiet" onClick={leader.onExport}>
            <Download className="h-4 w-4" aria-hidden="true" /> Protokoll
          </Button>
        )}
      </div>
    )}
  </div>
);
