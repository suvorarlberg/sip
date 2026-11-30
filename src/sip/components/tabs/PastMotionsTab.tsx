import React, { useState } from 'react';
import {
  Check,
  X,
  Target,
  ChevronUp,
  ChevronDown,
  Mic,
  Copy,
  Sparkles,
  History,
} from 'lucide-react';
import { ANTRAG_TYPE_CONFIG, SipAntrag } from '../../types';
import { cleanSubMotionTitle } from '../../utils/sipAutoImporter';

export interface PastAntragCardProps {
  hauptAntrag: SipAntrag;
  subAntraege: SipAntrag[];
  canEditResults: boolean;
  onSetResult: (antragId: string, result: 'ANGENOMMEN' | 'ABGELEHNT') => void;
  onRestore: (antragId: string) => void;
}

export const PastAntragCard: React.FC<PastAntragCardProps> = ({
  hauptAntrag,
  subAntraege,
  canEditResults,
  onSetResult,
  onRestore,
}) => {
  const [showForderungen, setShowForderungen] = useState(false);
  const [showText, setShowText] = useState(false);
  const [showSubAntraege, setShowSubAntraege] = useState(false);
  const [hasCopiedRede, setHasCopiedRede] = useState(false);

  return (
    <div
      className={`rounded-3xl border-2 p-4 sm:p-5 shadow-xl space-y-3 transition-all ${
        hauptAntrag.plenumResult === 'ANGENOMMEN'
          ? 'bg-graphite-900/90 border-emerald-500/40 shadow-emerald-500/5'
          : 'bg-graphite-900/90 border-rose-500/40 shadow-rose-500/5'
      }`}
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2 border-b border-graphite-800/80">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black uppercase tracking-wider border ${
                hauptAntrag.plenumResult === 'ANGENOMMEN'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
              }`}
            >
              {hauptAntrag.plenumResult === 'ANGENOMMEN' ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400 stroke-[3]" />
                  <span>ANGENOMMEN</span>
                </>
              ) : (
                <>
                  <X className="w-4 h-4 text-rose-400 stroke-[3]" />
                  <span>ABGELEHNT</span>
                </>
              )}
            </span>

            {canEditResults && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-pressed={hauptAntrag.plenumResult === 'ANGENOMMEN'}
                  onClick={() => onSetResult(hauptAntrag.id, 'ANGENOMMEN')}
                  className="rounded-lg border border-emerald-500/40 px-2 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                >
                  Angenommen
                </button>
                <button
                  type="button"
                  aria-pressed={hauptAntrag.plenumResult === 'ABGELEHNT'}
                  onClick={() => onSetResult(hauptAntrag.id, 'ABGELEHNT')}
                  className="rounded-lg border border-rose-500/40 px-2 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                >
                  Abgelehnt
                </button>
                <button
                  type="button"
                  onClick={() => onRestore(hauptAntrag.id)}
                  className="rounded-lg border border-accent-500/40 px-2 py-1 text-[10px] font-bold text-accent-300 hover:bg-accent-500/20 cursor-pointer"
                >
                  Zurück zu offenen Anträgen
                </button>
              </div>
            )}

            <span className="text-xs font-mono px-2.5 py-1 rounded-xl bg-graphite-950 border border-graphite-800 text-graphite-300">
              {ANTRAG_TYPE_CONFIG[hauptAntrag.type]?.shortLabel}
            </span>

            {hauptAntrag.lineOrParagraph && (
              <span className="text-xs font-mono px-2.5 py-1 rounded-xl bg-graphite-950 border border-graphite-800 text-graphite-300">
                📍 {hauptAntrag.lineOrParagraph}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-graphite-400">
            <span>
              Antragsteller:in: <strong className="text-white">{hauptAntrag.author}</strong>
            </span>
            {hauptAntrag.plenumResultAt && (
              <span className="text-[11px] text-graphite-500">
                •{' '}
                {new Date(hauptAntrag.plenumResultAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                Uhr
              </span>
            )}
          </div>
        </div>

        <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
          {hauptAntrag.title}
        </h3>
      </div>

      <div className="space-y-2 pt-1">
        {hauptAntrag.forderungspunkte && hauptAntrag.forderungspunkte.length > 0 && (
          <div className="rounded-2xl border border-graphite-800 bg-graphite-950/70 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowForderungen(!showForderungen)}
              className="w-full flex items-center justify-between p-3 text-left text-xs font-bold text-accent-300 hover:bg-graphite-900/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 text-accent-400" />
                <span>
                  Daher fordert das Vorarlberger Schüler:innenparlament (
                  {hauptAntrag.forderungspunkte.length})
                </span>
              </div>
              <div className="flex items-center gap-1 text-graphite-400">
                <span className="text-[11px] font-normal">
                  {showForderungen ? 'Einklappen' : 'Aufklappen'}
                </span>
                {showForderungen ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </div>
            </button>

            {showForderungen && (
              <div className="p-3.5 pt-0 border-t border-graphite-800/80 mt-1 animate-in fade-in">
                <ul className="space-y-2 text-xs sm:text-sm text-graphite-200 mt-2">
                  {hauptAntrag.forderungspunkte.map((fp, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="flex items-center justify-center w-5 h-5 rounded-full bg-accent-500/20 text-accent-300 font-bold text-xs shrink-0 mt-0.5 border border-accent-500/30">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed font-medium">{fp}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {(hauptAntrag.rede || hauptAntrag.content) && (
          <div className="rounded-2xl border border-graphite-800 bg-graphite-950/70 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowText(!showText)}
              className="w-full flex items-center justify-between p-3 text-left text-xs font-bold text-accent-300 hover:bg-graphite-900/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Mic className="w-4 h-4 text-accent-400" />
                <span>
                  {hauptAntrag.rede ? `Vorbereitete Rede (${hauptAntrag.author})` : 'Antragstext'}
                </span>
              </div>
              <div className="flex items-center gap-1 text-graphite-400">
                <span className="text-[11px] font-normal">
                  {showText ? 'Einklappen' : 'Aufklappen'}
                </span>
                {showText ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </div>
            </button>

            {showText && (
              <div className="p-3.5 pt-0 border-t border-graphite-800/80 mt-1 animate-in fade-in space-y-2">
                <div className="text-xs sm:text-sm text-graphite-200 whitespace-pre-wrap leading-relaxed mt-2">
                  {hauptAntrag.rede || hauptAntrag.content}
                </div>
                {hauptAntrag.rede && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(hauptAntrag.rede || '');
                      setHasCopiedRede(true);
                      setTimeout(() => setHasCopiedRede(false), 2000);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-graphite-800 hover:bg-graphite-700 text-graphite-300 text-xs font-semibold cursor-pointer"
                  >
                    {hasCopiedRede ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{hasCopiedRede ? 'Kopiert!' : 'Rede kopieren'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className="rounded-2xl border border-graphite-800 bg-graphite-950/70 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowSubAntraege(!showSubAntraege)}
            className="w-full flex items-center justify-between p-3 text-left text-xs font-bold text-purple-300 hover:bg-graphite-900/60 transition cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-purple-400" />
              <span>Dazugehörige Nebenanträge ({subAntraege.length})</span>
            </div>
            <div className="flex items-center gap-1 text-graphite-400">
              <span className="text-[11px] font-normal">
                {showSubAntraege ? 'Einklappen' : 'Aufklappen'}
              </span>
              {showSubAntraege ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </div>
          </button>

          {showSubAntraege && (
            <div className="p-3.5 pt-0 border-t border-graphite-800/80 mt-1 animate-in fade-in">
              {subAntraege.length === 0 ? (
                <p className="text-xs text-graphite-500 italic mt-2">
                  Zu diesem Hauptantrag wurden keine Nebenanträge eingereicht.
                </p>
              ) : (
                <div className="space-y-2 mt-2">
                  {subAntraege.map((sub) => (
                    <div
                      key={sub.id}
                      className="p-3 rounded-2xl bg-graphite-900/80 border border-graphite-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                              ANTRAG_TYPE_CONFIG[sub.type]?.badgeColor || 'bg-graphite-800'
                            }`}
                          >
                            {ANTRAG_TYPE_CONFIG[sub.type]?.shortLabel}
                          </span>
                          {sub.lineOrParagraph && (
                            <span className="text-graphite-400 font-mono text-[11px]">
                              📍 {sub.lineOrParagraph}
                            </span>
                          )}
                          <span className="font-semibold text-graphite-200">
                            {cleanSubMotionTitle(sub.title)}
                          </span>
                        </div>
                        <p className="text-graphite-400 text-xs line-clamp-2">{sub.content}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-start sm:self-center flex-wrap">
                        {sub.claimedBy ? (
                          <span className="px-2.5 py-1 rounded-xl bg-accent-500/20 text-accent-300 border border-accent-500/30 text-[11px] font-bold">
                            🎙️ {sub.claimedBy}
                          </span>
                        ) : (
                          <span className="text-graphite-500 text-[11px] italic">Nicht geclaimed</span>
                        )}

                        {sub.plenumResult && (
                          <span
                            className={`rounded-lg border px-2 py-1 text-[10px] font-bold ${
                              sub.plenumResult === 'ANGENOMMEN'
                                ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                                : 'border-rose-500/40 bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {sub.plenumResult}
                          </span>
                        )}

                        {canEditResults && sub.type !== 'WM' && (
                          <>
                            <button
                              type="button"
                              aria-pressed={sub.plenumResult === 'ANGENOMMEN'}
                              onClick={() => onSetResult(sub.id, 'ANGENOMMEN')}
                              className="rounded-lg border border-emerald-500/40 px-2 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                            >
                              Angenommen
                            </button>
                            <button
                              type="button"
                              aria-pressed={sub.plenumResult === 'ABGELEHNT'}
                              onClick={() => onSetResult(sub.id, 'ABGELEHNT')}
                              className="rounded-lg border border-rose-500/40 px-2 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                            >
                              Abgelehnt
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export interface PastMotionsTabProps {
  pastHauptAntraege: SipAntrag[];
  allAntraege: SipAntrag[];
  canEditResults: boolean;
  onSetResult: (antragId: string, result: 'ANGENOMMEN' | 'ABGELEHNT') => void;
  onRestore: (antragId: string) => void;
}

export const PastMotionsTab: React.FC<PastMotionsTabProps> = ({
  pastHauptAntraege,
  allAntraege,
  canEditResults,
  onSetResult,
  onRestore,
}) => {
  return (
    <div className="space-y-4">
      <div className="bg-graphite-900/90 border border-graphite-800 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-accent-500/20 text-accent-400 border border-accent-500/30">
            <History className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-white">
              Vergangene Anträge des Plenums
            </h2>
            <p className="text-xs text-graphite-400">
              Bereits abgestimmte Hauptanträge inklusive aller dazugehörigen Nebenanträge
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
            <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[3]" />
            <span>
              {pastHauptAntraege.filter((a) => a.plenumResult === 'ANGENOMMEN').length} Angenommen
            </span>
          </span>
          <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-bold">
            <X className="w-3.5 h-3.5 text-rose-400 stroke-[3]" />
            <span>
              {pastHauptAntraege.filter((a) => a.plenumResult === 'ABGELEHNT').length} Abgelehnt
            </span>
          </span>
        </div>
      </div>

      {pastHauptAntraege.length === 0 ? (
        <div className="bg-graphite-900/50 border border-graphite-800 rounded-3xl p-8 sm:p-12 text-center text-graphite-400">
          <History className="w-10 h-10 mx-auto text-graphite-600 mb-2" />
          <h3 className="text-base font-bold text-graphite-300 mb-1">
            Noch keine vergangenen Anträge
          </h3>
          <p className="text-xs text-graphite-500 max-w-md mx-auto mb-6 leading-relaxed">
            Sobald im Plenum ein Antrag als ANGENOMMEN oder ABGELEHNT markiert wird und ausfadet,
            erscheint er hier dauerhaft mit allen dazugehörigen Nebenanträgen.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {pastHauptAntraege.map((hauptAntrag) => {
            const subAntraege = allAntraege.filter(
              (a) => a.parentAntragId === hauptAntrag.id && a.type !== 'HAUPTANTRAG',
            );

            return (
              <PastAntragCard
                key={hauptAntrag.id}
                hauptAntrag={hauptAntrag}
                subAntraege={subAntraege}
                canEditResults={canEditResults}
                onSetResult={onSetResult}
                onRestore={onRestore}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
