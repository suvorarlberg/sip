import React, { useState } from 'react';
import {
  Target,
  Edit2,
  Check,
  Users,
  ShieldAlert,
  Sparkles,
  Award,
  BookOpen,
  UserCheck,
  UserX,
  CheckCircle2,
} from 'lucide-react';
import { ANTRAG_TYPE_CONFIG, SipAntrag } from '../types';

interface StrategyNotesTabProps {
  strategyNotes: string;
  antraege: SipAntrag[];
  isStrategieLeader: boolean;
  onSaveNotes: (notes: string) => void;
  currentUserName?: string;
  onClaim?: (antragId: string) => void;
  onUnclaim?: (antragId: string) => void;
  onAssignClaim?: (antragId: string, memberName: string) => void;
}

export const StrategyNotesTab: React.FC<StrategyNotesTabProps> = ({
  strategyNotes,
  antraege,
  isStrategieLeader,
  onSaveNotes,
  currentUserName = '',
  onClaim,
  onUnclaim,
  onAssignClaim,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [text, setText] = useState(strategyNotes);

  const claimedAntraege = antraege.filter((a) => a.claimedBy);
  const zusatzUndGoAntraege = [...antraege.filter((a) => a.type !== 'HAUPTANTRAG')].sort((a, b) => {
    if (isStrategieLeader) {
      if (!a.isPreFab && b.isPreFab) return -1;
      if (a.isPreFab && !b.isPreFab) return 1;
      if (!a.isPreFab && !b.isPreFab) {
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }
      return 0;
    } else {
      const aIsMine = !a.isPreFab && a.author === currentUserName;
      const bIsMine = !b.isPreFab && b.author === currentUserName;
      if (aIsMine && !bIsMine) return -1;
      if (!aIsMine && bIsMine) return 1;
      if (!a.isPreFab && b.isPreFab) return -1;
      if (a.isPreFab && !b.isPreFab) return 1;
      if (!a.isPreFab && !b.isPreFab) {
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }
      return 0;
    }
  });

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    onSaveNotes(text);
    setIsEditing(false);
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Top Card: Strategy Guide */}
      <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5 sm:p-7 text-fg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-graphite-800">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-raised text-fg border border-control">
              <Target className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold">SiP-Strategie & Leitfaden</h2>
              <p className="text-sm text-graphite-400">
                Zentrale Taktik und Beschlussziele der Strategieführung
              </p>
            </div>
          </div>

          {isStrategieLeader && (
            <button
              type="button"
              onClick={() => setIsEditing(!isEditing)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-graphite-800 hover:bg-graphite-700 border border-graphite-700 text-sm font-medium text-graphite-200 transition cursor-pointer self-start sm:self-auto"
            >
              <Edit2 className="w-3.5 h-3.5 text-fg" />
              <span>{isEditing ? 'Abbrechen' : 'Strategie bearbeiten'}</span>
            </button>
          )}
        </div>

        {isEditing && isStrategieLeader ? (
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-graphite-300 mb-1">
                Strategie-Text (Markdown & Formatierung möglich):
              </label>
              <textarea
                rows={10}
                value={text}
                onChange={(e) => setText(e.target.value)}
                className="w-full px-4 py-3 rounded-lg bg-graphite-950 border border-graphite-700 text-fg font-mono text-sm leading-relaxed focus:outline-none focus:border-accent-500"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setText(strategyNotes);
                  setIsEditing(false);
                }}
                className="px-4 py-2 rounded-lg text-sm font-medium text-graphite-400 hover:text-fg"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-accent-500 hover:bg-accent-400 text-on-accent font-bold text-sm cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Strategie für alle speichern</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="prose prose-invert max-w-none text-sm leading-relaxed text-graphite-300 whitespace-pre-wrap bg-graphite-950/50 p-5 rounded-lg border border-graphite-800/80">
            {strategyNotes || 'Noch keine Strategienotizen hinterlegt.'}
          </div>
        )}
      </div>

      {/* Speaker / Claimed Motions Matrix */}
      <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5 sm:p-7 text-fg">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2.5 rounded-lg bg-ok/10 text-ok border border-ok">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold">Redner:innen & Claim-Matrix</h3>
            <p className="text-sm text-graphite-400">
              Übersicht, welche Personen welche Anträge im Plenum vortragen
            </p>
          </div>
        </div>

        {claimedAntraege.length === 0 ? (
          <div className="p-6 text-center rounded-lg bg-graphite-950/50 border border-graphite-800 text-graphite-400 text-sm">
            Bislang wurden noch keine Anträge von Mitgliedern geclaimed.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {claimedAntraege.map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-lg bg-graphite-950/80 border border-graphite-800 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-bold text-ok">
                      👤 {item.claimedBy}
                    </span>
                    {item.lineOrParagraph && (
                      <span className="text-sm text-graphite-500">
                        ({item.lineOrParagraph})
                      </span>
                    )}
                  </div>
                  <h4 className="text-sm font-semibold text-fg line-clamp-1">
                    {item.title}
                  </h4>
                  <p className="text-sm text-graphite-400 line-clamp-2 mt-0.5">
                    {item.content}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Zusatz- & GO-Anträge Block (ÄA, EA, SA, WM, Ende der Debatte, Ende der Rednerliste) */}
      <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5 sm:p-7 text-fg">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2.5 rounded-lg bg-raised text-fg border border-control">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold flex items-center gap-2">
              <span>Zusatz- & GO-Anträge zum Claimen</span>
              <span className="px-2 py-0.5 rounded-full bg-raised text-fg text-sm font-bold border border-control">
                {zusatzUndGoAntraege.length}
              </span>
            </h3>
            <p className="text-sm text-graphite-400">
              ÄA, EA, SA, WM, Antrag auf Ende der Debatte & Schluss der Redner:innenliste
            </p>
          </div>
        </div>

        {zusatzUndGoAntraege.length === 0 ? (
          <div className="p-6 text-center rounded-lg bg-graphite-950/50 border border-graphite-800 text-graphite-400 text-sm">
            Keine Zusatz- oder GO-Anträge vorhanden.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {zusatzUndGoAntraege.map((item) => {
              const typeConf = ANTRAG_TYPE_CONFIG[item.type] || ANTRAG_TYPE_CONFIG.SONSTIGES;
              const isClaimedByMe = item.claimedBy === currentUserName;
              return (
                <div
                  key={item.id}
                  className="p-4 rounded-lg bg-graphite-950/80 border border-graphite-800 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className={`px-2 py-0.5 rounded text-sm font-bold border ${typeConf.badgeColor}`}>
                        {typeConf.shortLabel}
                      </span>
                      {item.claimedBy ? (
                        <span className={`inline-flex items-center gap-1 text-sm font-bold ${isClaimedByMe ? 'text-ok' : 'text-fg'}`}>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {isClaimedByMe ? 'Von dir geclaimed' : `👤 ${item.claimedBy}`}
                        </span>
                      ) : (
                        <span className="text-sm text-fg font-semibold italic">
                          🟢 Noch frei
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-fg mb-1">
                      {item.title}
                    </h4>
                    <p className="text-sm text-graphite-400 line-clamp-2">
                      {item.content}
                    </p>
                  </div>

                  {/* Claim Button: Delegierte oder Strategieführung */}
                  {onClaim && onUnclaim && item.type !== 'HAUPTANTRAG' && (
                    <div className="pt-2 border-t border-graphite-800/80 flex items-center justify-end">
                      {!isStrategieLeader ? (
                        !item.claimedBy ? (
                          <button
                            type="button"
                            onClick={() => onClaim(item.id)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent-500 hover:bg-accent-400 text-on-accent font-bold text-sm shadow transition cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Redezeit claimen</span>
                          </button>
                        ) : isClaimedByMe ? (
                          <button
                            type="button"
                            onClick={() => onUnclaim(item.id)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-graphite-800 hover:bg-no/10 text-graphite-300 hover:text-no border border-graphite-700 text-sm transition cursor-pointer"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            <span>Claim abgeben</span>
                          </button>
                        ) : null
                      ) : (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {item.claimedBy ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  const newName = prompt(
                                    `Redner:in für diesen Antrag neu zuweisen (aktuell: ${item.claimedBy}):`,
                                    item.claimedBy
                                  );
                                  if (newName && newName.trim()) {
                                    if (onAssignClaim) {
                                      onAssignClaim(item.id, newName.trim());
                                    } else {
                                      onClaim(item.id);
                                    }
                                  }
                                }}
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-graphite-800 hover:bg-graphite-700 text-fg border border-control text-sm font-semibold cursor-pointer transition"
                                title={`Claim an andere Person neu vergeben (aktuell: ${item.claimedBy})`}
                              >
                                <UserCheck className="w-3.5 h-3.5 text-fg" />
                                <span>Neu vergeben</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  if (window.confirm(`Möchtest du den Claim von ${item.claimedBy} wirklich entziehen?`)) {
                                    onUnclaim(item.id);
                                  }
                                }}
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-graphite-800 hover:bg-no/10 text-graphite-300 hover:text-no border border-graphite-700 hover:border-no text-sm font-semibold cursor-pointer transition"
                                title={`Claim von ${item.claimedBy} entziehen`}
                              >
                                <UserX className="w-3.5 h-3.5 text-no" />
                                <span>Claim entziehen</span>
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                const newName = prompt(
                                  'Wem soll dieser Antrag/Wortmeldung zugewiesen werden? (Name eingeben):'
                                );
                                if (newName && newName.trim()) {
                                  if (onAssignClaim) {
                                    onAssignClaim(item.id, newName.trim());
                                  } else {
                                    onClaim(item.id);
                                  }
                                }
                              }}
                              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-accent-500 hover:bg-accent-400 text-on-accent text-sm font-bold cursor-pointer transition"
                              title="Claim an Delegierte:n vergeben"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Claim vergeben</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
