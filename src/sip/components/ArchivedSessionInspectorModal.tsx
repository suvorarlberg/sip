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
      <div className="relative w-full max-w-4xl max-h-[90vh] bg-graphite-900 border-2 border-graphite-800 rounded-lg p-5 sm:p-7 text-fg flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-graphite-800 shrink-0">
          <div>
            <span className="text-sm font-bold uppercase tracking-wider text-fg">
              Archivierte Sitzung • Schreibgeschützt
            </span>
            <h3 className="text-lg sm:text-xl font-bold text-fg">{archive.sessionTitle}</h3>
            <span className="text-sm text-graphite-400">
              Archiviert am {new Date(archive.archivedAt).toLocaleString('de-AT')} von{' '}
              {archive.archivedBy}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadSipProtocol(archive.sessionData)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-raised hover:bg-raised border border-control text-fg text-sm font-bold transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Protokoll (.txt)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-graphite-400 hover:text-fg hover:bg-graphite-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1">
          <div className="bg-graphite-950/70 border border-graphite-800 rounded-lg p-4">
            <h4 className="text-sm font-bold uppercase tracking-wider text-graphite-300 mb-2.5 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-fg" />
              <span>Chronologischer Sitzungsverlauf (Audit Trail)</span>
            </h4>
            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {(archive.sessionData.activityLog || []).length === 0 ? (
                <span className="text-sm text-graphite-500 italic">Keine Einträge protokolliert.</span>
              ) : (
                (archive.sessionData.activityLog || []).map((entry) => (
                  <div key={entry.id} className="text-sm text-graphite-300 flex items-start gap-2">
                    <span className="text-graphite-500 font-mono shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString('de-AT', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                    <strong className="text-fg shrink-0">{entry.performedBy}:</strong>
                    <span>{entry.details}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div>
            <h4 className="text-sm font-bold uppercase tracking-wider text-graphite-300 mb-2">
              Behandelte Anträge ({archive.sessionData.antraege.length})
            </h4>
            <div className="space-y-2.5">
              {archive.sessionData.antraege.map((a) => {
                const cfg = ANTRAG_TYPE_CONFIG[a.type] || ANTRAG_TYPE_CONFIG.SONSTIGES;
                return (
                  <div
                    key={a.id}
                    className="p-3.5 rounded-lg bg-graphite-950 border border-graphite-800 text-fg"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-sm font-bold border ${cfg.badgeColor}`}
                        >
                          {cfg.shortLabel}
                        </span>
                        <span className="text-sm font-semibold text-graphite-300">
                          Autor: {a.author}
                        </span>
                      </div>
                      {a.claimedBy && (
                        <span className="text-sm text-ok font-medium">
                          🎙️ Redner:in: {a.claimedBy}
                        </span>
                      )}
                    </div>
                    <h5 className="font-bold text-sm text-graphite-100">{a.title}</h5>
                    {a.forderungspunkte && a.forderungspunkte.length > 0 && (
                      <div className="mt-2 space-y-1 text-sm text-graphite-300">
                        {a.forderungspunkte.map((fp, idx) => (
                          <div key={idx}>• {fp}</div>
                        ))}
                      </div>
                    )}
                    <p className="text-sm text-graphite-400 mt-2 line-clamp-3 italic">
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
