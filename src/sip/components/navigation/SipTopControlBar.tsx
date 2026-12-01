import React from 'react';
import { Check, X, User, Download, Search } from 'lucide-react';
import suLogo from '../../../assets/su-logo.png';

export interface SipTopControlBarProps {
  sessionTitle: string;
  acceptedCount: number;
  rejectedCount: number;
  currentUserName: string;
  isStrategyView: boolean;
  isStrategieLeader: boolean;
  viewMode: 'strategy' | 'member' | 'guest';
  onSelectViewMode: (mode: 'strategy' | 'member' | 'guest') => void;
  onExportProtocol: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
}

export const SipTopControlBar: React.FC<SipTopControlBarProps> = ({
  sessionTitle,
  acceptedCount,
  rejectedCount,
  currentUserName,
  isStrategyView,
  isStrategieLeader,
  viewMode,
  onSelectViewMode,
  onExportProtocol,
  searchQuery,
  onSearchChange,
}) => {
  return (
    <div className="space-y-4">
      <div className="pb-4 border-b border-line flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded bg-white p-1 flex items-center justify-center shrink-0">
            <img
              src={suLogo}
              alt="Schülerunion Vorarlberg"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-semibold text-fg tracking-tight">
              {sessionTitle}
            </h1>
            <div className="flex items-center gap-2 text-sm text-muted mt-0.5">
              <span>Angemeldet als <strong className="text-muted font-medium">{currentUserName}</strong></span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Status counters without double-nested boxes */}
          <div className="flex items-center gap-2 mr-1">
            <div
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-ok/10 text-ok text-sm font-medium"
              title="Anzahl vom Plenum angenommener Anträge"
            >
              <Check className="w-3.5 h-3.5 text-ok stroke-[2.5]" />
              <span className="font-semibold">{acceptedCount}</span>
              <span className="text-sm hidden sm:inline">Angenommen</span>
            </div>

            <div
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-no/10 text-no text-sm font-medium"
              title="Anzahl vom Plenum abgelehnter Anträge"
            >
              <X className="w-3.5 h-3.5 text-no stroke-[2.5]" />
              <span className="font-semibold">{rejectedCount}</span>
              <span className="text-sm hidden sm:inline">Abgelehnt</span>
            </div>
          </div>

          {isStrategyView && (
            <button
              type="button"
              onClick={onExportProtocol}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-control bg-transparent hover:bg-panel text-sm text-muted hover:text-fg font-medium transition-colors cursor-pointer"
              title="Sitzungsprotokoll & Audit-Log als Textdatei herunterladen"
            >
              <Download className="w-3.5 h-3.5 text-muted" />
              <span>Protokoll exportieren</span>
            </button>
          )}

          {isStrategieLeader ? (
            <div className="flex items-center gap-0.5 rounded-md border border-line bg-panel p-0.5">
              {(
                [
                  ['strategy', 'Strategieführung'],
                  ['member', 'Member View'],
                  ['guest', 'Guest View'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onSelectViewMode(mode)}
                  aria-pressed={viewMode === mode}
                  className={`rounded px-2.5 py-1 text-sm transition-colors cursor-pointer ${
                    viewMode === mode
                      ? 'bg-raised text-fg font-semibold'
                      : 'text-muted hover:text-fg font-medium'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {isStrategyView && (
        <div className="relative">
          <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Anträge durchsuchen (nach Zeile, Titel, Stichwort, Redner:in, Antragsteller:in)..."
            className="w-full pl-9 pr-9 py-2 rounded-md bg-panel border border-line text-fg placeholder-muted text-sm focus:outline-none focus:border-control transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-muted hover:text-fg hover:bg-raised transition-colors cursor-pointer"
              title="Suche zurücksetzen"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
