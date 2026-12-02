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
    {/* Titel oben, die Zähler darunter in einer eigenen Zeile, die nie umbricht */}
    <div className="flex min-w-0 flex-col text-[15px]">
      <p className="font-semibold wrap-anywhere text-fg">{title}</p>
      <p className="whitespace-nowrap text-muted">
        {acceptedCount} angenommen · {rejectedCount} abgelehnt
      </p>
    </div>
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
