import React from 'react';
import { Download, X, Clock } from 'lucide-react';
import { ANTRAG_TYPE_CONFIG, SipArchivedSession } from '../types';
import { downloadSipProtocol } from '../utils/protocolExporter';

export interface ArchivedSessionInspectorModalProps {
  archive: SipArchivedSession | null;
  onClose: () => void;
}

export const ArchivedSessionInspectorModal: React.FC<ArchivedSessionInspectorModalProps> = ({
  archive,
  onClose,
}) => {
  if (!archive) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-graphite-950/90 backdrop-blur-md animate-in fade-in">
      <div className="relative w-full max-w-4xl max-h-[90vh] bg-graphite-900 border-2 border-graphite-800 rounded-3xl p-5 sm:p-7 shadow-2xl text-white flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-graphite-800 shrink-0">
          <div>
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-amber-400">
              Archivierte Sitzung • Schreibgeschützt
            </span>
            <h3 className="text-lg sm:text-xl font-black text-white">{archive.sessionTitle}</h3>
            <span className="text-xs text-graphite-400">
              Archiviert am {new Date(archive.archivedAt).toLocaleString('de-AT')} von{' '}
              {archive.archivedBy}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadSipProtocol(archive.sessionData)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-accent-500/20 hover:bg-accent-500/30 border border-accent-500/40 text-accent-300 text-xs font-bold transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Protokoll (.txt)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-graphite-400 hover:text-white hover:bg-graphite-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1">
          <div className="bg-graphite-950/70 border border-graphite-800 rounded-2xl p-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-graphite-300 mb-2.5 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              <span>Chronologischer Sitzungsverlauf (Audit Trail)</span>
            </h4>
            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {(archive.sessionData.activityLog || []).length === 0 ? (
                <span className="text-xs text-graphite-500 italic">Keine Einträge protokolliert.</span>
              ) : (
                (archive.sessionData.activityLog || []).map((entry) => (
                  <div key={entry.id} className="text-xs text-graphite-300 flex items-start gap-2">
                    <span className="text-graphite-500 font-mono shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString('de-AT', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                    <strong className="text-accent-300 shrink-0">{entry.performedBy}:</strong>
                    <span>{entry.details}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-graphite-300 mb-2">
              Behandelte Anträge ({archive.sessionData.antraege.length})
            </h4>
            <div className="space-y-2.5">
              {archive.sessionData.antraege.map((a) => {
                const cfg = ANTRAG_TYPE_CONFIG[a.type] || ANTRAG_TYPE_CONFIG.SONSTIGES;
                return (
                  <div
                    key={a.id}
                    className="p-3.5 rounded-2xl bg-graphite-950 border border-graphite-800 text-white"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${cfg.badgeColor}`}
                        >
                          {cfg.shortLabel}
                        </span>
                        <span className="text-xs font-semibold text-graphite-300">
                          Autor: {a.author}
                        </span>
                      </div>
                      {a.claimedBy && (
                        <span className="text-xs text-emerald-400 font-medium">
                          🎙️ Redner:in: {a.claimedBy}
                        </span>
                      )}
                    </div>
                    <h5 className="font-bold text-sm text-graphite-100">{a.title}</h5>
                    {a.forderungspunkte && a.forderungspunkte.length > 0 && (
                      <div className="mt-2 space-y-1 text-xs text-graphite-300">
                        {a.forderungspunkte.map((fp, idx) => (
                          <div key={idx}>• {fp}</div>
                        ))}
                      </div>
                    )}
                    <p className="text-xs text-graphite-400 mt-2 line-clamp-3 italic">
                      {a.rede || a.content}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
