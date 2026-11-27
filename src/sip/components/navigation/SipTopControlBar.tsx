import React from 'react';
import { Check, X, User, Download, ShieldAlert, Search } from 'lucide-react';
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
  onActivateStrategyLeader: () => void;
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
  onActivateStrategyLeader,
  onExportProtocol,
  searchQuery,
  onSearchChange,
}) => {
  return (
    <div className="space-y-4">
      <div className="pb-4 border-b border-[#34363C] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded bg-[#F4F2ED] p-1 flex items-center justify-center shrink-0">
            <img
              src={suLogo}
              alt="Schülerunion Vorarlberg"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-semibold text-[#F4F2ED] tracking-tight">
              {sessionTitle}
            </h1>
            <div className="flex items-center gap-2 text-xs text-[#9A9790] mt-0.5">
              <span>Angemeldet als <strong className="text-[#C6C3BC] font-medium">{currentUserName}</strong></span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Status counters without double-nested boxes */}
          <div className="flex items-center gap-2 mr-1">
            <div
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#10B981]/10 text-[#6EE7B7] text-xs font-medium"
              title="Anzahl vom Plenum angenommener Anträge"
            >
              <Check className="w-3.5 h-3.5 text-[#34D399] stroke-[2.5]" />
              <span className="font-semibold">{acceptedCount}</span>
              <span className="text-[11px] hidden sm:inline">Angenommen</span>
            </div>

            <div
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#EF4444]/10 text-[#FCA5A5] text-xs font-medium"
              title="Anzahl vom Plenum abgelehnter Anträge"
            >
              <X className="w-3.5 h-3.5 text-[#F87171] stroke-[2.5]" />
              <span className="font-semibold">{rejectedCount}</span>
              <span className="text-[11px] hidden sm:inline">Abgelehnt</span>
            </div>
          </div>

          {isStrategyView && (
            <button
              type="button"
              onClick={onExportProtocol}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#3A3C42] bg-transparent hover:bg-[#2B2C2F] text-xs text-[#C6C3BC] hover:text-[#F4F2ED] font-medium transition-colors cursor-pointer"
              title="Sitzungsprotokoll & Audit-Log als Textdatei herunterladen"
            >
              <Download className="w-3.5 h-3.5 text-[#9A9790]" />
              <span>Protokoll exportieren</span>
            </button>
          )}

          {isStrategieLeader ? (
            <div className="flex items-center gap-0.5 rounded-md border border-[#36383E] bg-[#27282B] p-0.5">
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
                  className={`rounded px-2.5 py-1 text-xs transition-colors cursor-pointer ${
                    viewMode === mode
                      ? 'bg-[#36383E] text-[#F4F2ED] font-semibold'
                      : 'text-[#9A9790] hover:text-[#F4F2ED] font-medium'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={onActivateStrategyLeader}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer border border-[#3A3C42] bg-transparent hover:bg-[#2B2C2F] text-[#C6C3BC] hover:text-[#F4F2ED]"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-[#9A9790]" />
              <span>Strategieführung aktivieren</span>
            </button>
          )}
        </div>
      </div>

      {isStrategyView && (
        <div className="relative">
          <Search className="w-4 h-4 text-[#9A9790] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Anträge durchsuchen (nach Zeile, Titel, Stichwort, Redner:in, Antragsteller:in)..."
            className="w-full pl-9 pr-9 py-2 rounded-md bg-[#2B2C2F] border border-[#36383E] text-[#F4F2ED] placeholder-[#9A9790] text-xs sm:text-sm focus:outline-none focus:border-[#52555E] transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[#9A9790] hover:text-[#F4F2ED] hover:bg-[#323438] transition-colors cursor-pointer"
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
