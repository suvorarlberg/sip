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
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-4 sm:p-5 shadow-xl backdrop-blur flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-white p-1.5 flex items-center justify-center shadow-lg shrink-0">
            <img
              src={suLogo}
              alt="Schülerunion Vorarlberg"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-white">{sessionTitle}</h1>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 bg-slate-950/80 border border-slate-800 p-1 rounded-2xl shadow-inner">
            <div
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-black text-xs sm:text-sm"
              title="Anzahl vom Plenum angenommener Anträge"
            >
              <Check className="w-4 h-4 text-emerald-400 stroke-[3]" />
              <span>{acceptedCount}</span>
              <span className="text-[11px] text-emerald-400/80 font-semibold hidden sm:inline">
                Angenommen
              </span>
            </div>

            <div
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 font-black text-xs sm:text-sm"
              title="Anzahl vom Plenum abgelehnter Anträge"
            >
              <X className="w-4 h-4 text-rose-400 stroke-[3]" />
              <span>{rejectedCount}</span>
              <span className="text-[11px] text-rose-400/80 font-semibold hidden sm:inline">
                Abgelehnt
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-slate-950 border border-slate-800 text-xs">
            <User className="w-3.5 h-3.5 text-sky-400" />
            <span className="text-slate-400">Angemeldet:</span>
            <strong className="text-slate-200">{currentUserName}</strong>
          </div>

          {isStrategyView && (
            <button
              type="button"
              onClick={onExportProtocol}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-slate-950 hover:bg-slate-850 hover:border-sky-500/40 border border-slate-800 text-xs text-sky-300 font-semibold transition cursor-pointer shadow-sm"
              title="Sitzungsprotokoll & Audit-Log als Textdatei herunterladen"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              <span>Protokoll exportieren</span>
            </button>
          )}

          {isStrategieLeader ? (
            <div className="flex items-center gap-1 rounded-2xl border border-slate-700 bg-slate-950 p-1">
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
                  className={`rounded-xl px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                    viewMode === mode
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800'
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
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-2xl text-xs font-bold transition cursor-pointer border bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-400"
            >
              <ShieldAlert className="w-4 h-4" />
              <span>Strategieführung aktivieren</span>
            </button>
          )}
        </div>
      </div>

      {isStrategyView && (
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Anträge durchsuchen (nach Zeile, Titel, Stichwort, Redner:in, Antragsteller:in)..."
            className="w-full pl-10 pr-10 py-2.5 rounded-2xl bg-slate-900/90 border border-slate-800 text-white placeholder-slate-500 text-xs sm:text-sm focus:outline-none focus:border-sky-500 shadow-lg backdrop-blur"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-white transition cursor-pointer"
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
