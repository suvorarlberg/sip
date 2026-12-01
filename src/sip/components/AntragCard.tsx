import React, { useState } from 'react';
import {
  UserCheck,
  UserX,
  Play,
  Edit2,
  Trash2,
  CheckCircle2,
  Clock,
  Sparkles,
  FileText,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Target,
  Mic,
  Copy,
  Check,
} from 'lucide-react';
import { ANTRAG_TYPE_CONFIG, SipAntrag } from '../types';
import { cleanSubMotionTitle } from '../utils/sipAutoImporter';

interface AntragCardProps {
  antrag: SipAntrag;
  currentUserName: string;
  isStrategieLeader: boolean;
  onClaim: (antragId: string) => void;
  onUnclaim: (antragId: string) => void;
  onAssignClaim?: (antragId: string, memberName: string) => void;
  onActivate: (antrag: SipAntrag) => void;
  onEdit: (antrag: SipAntrag) => void;
  onDelete: (antragId: string) => void;
  onApprove?: (antragId: string) => void;
  onReject?: (antragId: string) => void;
}

export const AntragCard: React.FC<AntragCardProps> = ({
  antrag,
  currentUserName,
  isStrategieLeader,
  onClaim,
  onUnclaim,
  onAssignClaim,
  onActivate,
  onEdit,
  onDelete,
  onApprove,
  onReject,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [hasCopiedRede, setHasCopiedRede] = useState(false);
  const typeConfig = ANTRAG_TYPE_CONFIG[antrag.type] || ANTRAG_TYPE_CONFIG.SONSTIGES;
  const isClaimedByMe = antrag.claimedBy === currentUserName;
  const isPending = antrag.status === 'pending_approval';
  const isReleased = antrag.status === 'approved' || antrag.status === 'completed';
  const isClosed = Boolean(antrag.plenumResult || antrag.notCalled);

  return (
    <div
      id={`antrag-${antrag.id}`}
      className={`relative rounded-lg border bg-panel text-fg transition-colors duration-150 p-4 sm:p-5 ${
        antrag.plenumResult === 'ANGENOMMEN'
          ? 'border-ok/35'
          : antrag.plenumResult === 'ABGELEHNT'
          ? 'border-no/35'
          : 'border-line hover:border-control'
      }`}
    >
      {/* Top Banner if Active in Plenum */}
      {antrag.isActive && (
        <div className="mb-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-raised text-fg text-sm font-semibold uppercase tracking-wider">
          <span className="w-1.5 h-1.5 rounded-full bg-ok" />
          <span>Aktuell im Plenum</span>
        </div>
      )}

      {/* Status banner for custom motions */}
      {!antrag.isPreFab &&
        (antrag.id.startsWith('antrag_custom_') ||
          antrag.status !== 'approved' ||
          antrag.isEditedByAdmin) && (
        <div className="mb-3 pb-2.5 border-b border-line">
          {antrag.status === 'pending_approval' ? (
            <div className="w-full flex items-center justify-between gap-2 text-sm text-fg">
              <span className="flex items-center gap-1.5 font-semibold text-fg">
                <Clock className="w-3.5 h-3.5 text-muted" />
                Bestätigung ausstehend
              </span>
              <span className="text-sm text-muted">
                Wartet auf Prüfung durch die Strategieführung
              </span>
              {isStrategieLeader && onApprove && onReject && (
                <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onApprove(antrag.id);
                    }}
                    className="px-2.5 py-1 rounded-md bg-ok/15 hover:bg-ok/25 text-ok border border-ok/30 font-semibold text-sm transition-colors cursor-pointer"
                  >
                    Bestätigen
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onReject(antrag.id);
                    }}
                    className="px-2.5 py-1 rounded-md bg-no/12 hover:bg-no/20 text-no border border-no/30 font-medium text-sm transition-colors cursor-pointer"
                  >
                    Ablehnen
                  </button>
                </div>
              )}
            </div>
          ) : antrag.status === 'approved' ? (
            <div className="w-full flex items-center justify-between gap-2 text-sm text-fg">
              <span className="flex items-center gap-1.5 font-medium text-ok">
                <CheckCircle2 className="w-3.5 h-3.5 text-ok" />
                {antrag.isEditedByAdmin ? 'Geändert durch Strategieführung' : 'Bestätigt & freigegeben'}
              </span>
              <span className="text-sm text-muted">
                Im Plenum zugelassen
              </span>
            </div>
          ) : antrag.status === 'rejected' ? (
            <div className="w-full flex items-center justify-between gap-2 text-sm text-fg">
              <span className="flex items-center gap-1.5 font-medium text-no">
                <Clock className="w-3.5 h-3.5 text-no" />
                Von Strategieführung abgelehnt
              </span>
              <span className="text-sm text-muted">
                Nicht im Plenum zugelassen
              </span>
            </div>
          ) : null}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        {/* Left: Badges, Author & Title */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 mb-1.5 text-sm text-muted">
            {antrag.type !== 'HAUPTANTRAG' && (
              <span
                title={typeConfig.description}
                className="inline-flex items-center rounded bg-raised px-2 py-0.5 text-sm font-medium text-fg"
              >
                {typeConfig.label}
              </span>
            )}

            {antrag.lineOrParagraph && (
              <span className="font-mono text-sm text-muted">
                {antrag.lineOrParagraph}
              </span>
            )}

            {antrag.lineOrParagraph && antrag.type === 'HAUPTANTRAG' && (
              <span className="text-muted">•</span>
            )}

            {/* Antragsteller:in nur bei Hauptanträgen anzeigen */}
            {antrag.type === 'HAUPTANTRAG' && (
              <span>
                Antragsteller:in: <strong className="text-muted font-medium">{antrag.author}</strong>
              </span>
            )}

            {/* Plenums-Ergebnis Badge falls bereits entschieden */}
            {antrag.plenumResult && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-sm font-semibold ${
                  antrag.plenumResult === 'ANGENOMMEN'
                    ? 'bg-ok/15 text-ok'
                    : 'bg-no/15 text-no'
                }`}
              >
                {antrag.plenumResult === 'ANGENOMMEN' ? (
                  <>
                    <Check className="w-3 h-3 text-ok stroke-[2.5]" />
                    <span>ANGENOMMEN</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3 h-3 text-no" />
                    <span>ABGELEHNT</span>
                  </>
                )}
              </span>
            )}
          </div>

          <h3 className="text-base font-semibold text-fg mb-2 leading-snug">
            {antrag.type !== 'HAUPTANTRAG' ? cleanSubMotionTitle(antrag.title) : antrag.title}
          </h3>

          {/* Main Content Area: directly on card surface without nested dark box */}
          <div>
            {antrag.rede ? (
              <>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-1.5 text-sm font-medium text-muted">
                    <Mic className="w-3.5 h-3.5 text-muted" />
                    <span>Antragstext ({antrag.author})</span>
                  </div>
                  {isExpanded && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigator.clipboard.writeText(antrag.rede || '');
                        setHasCopiedRede(true);
                        setTimeout(() => setHasCopiedRede(false), 2000);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-control bg-transparent hover:bg-raised text-muted hover:text-fg text-sm font-medium transition-colors cursor-pointer"
                      title="Antragstext kopieren"
                    >
                      {hasCopiedRede ? (
                        <>
                          <Check className="w-3 h-3 text-ok" />
                          <span className="text-fg">Kopiert!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Text kopieren</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <p
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsExpanded(!isExpanded);
                  }}
                  className={`text-sm text-muted leading-relaxed whitespace-pre-wrap font-sans cursor-pointer hover:text-fg transition-colors ${isExpanded ? '' : 'line-clamp-2'}`}
                  title={isExpanded ? 'Klicken zum Einklappen' : 'Klicken zum Aufklappen'}
                >
                  {antrag.rede}
                </p>
              </>
            ) : (
              <p
                onClick={(e) => {
                  e.stopPropagation();
                  setIsExpanded(!isExpanded);
                }}
                className={`text-sm text-muted leading-relaxed whitespace-pre-wrap font-sans cursor-pointer hover:text-fg transition-colors ${isExpanded ? '' : 'line-clamp-2'}`}
                title={isExpanded ? 'Klicken zum Einklappen' : 'Klicken zum Aufklappen'}
              >
                {antrag.content}
              </p>
            )}

            {/* Expanded section: Forderungspunkte */}
            {isExpanded && (
              <div className="mt-3 pt-3 border-t border-line">
                {antrag.forderungspunkte && antrag.forderungspunkte.length > 0 && (
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-fg mb-2">
                      <Target className="w-3.5 h-3.5 text-muted" />
                      <span>Daher fordert das Vorarlberger Schüler:innenparlament ({antrag.forderungspunkte.length}):</span>
                    </div>
                    <ul className="space-y-1.5">
                      {antrag.forderungspunkte.map((f, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-sm text-muted">
                          <span className="text-muted font-semibold shrink-0 mt-0.5">•</span>
                          <span className="leading-snug">{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Toggle button if there is overflow or extra details */}
            {((antrag.rede && (antrag.rede.length > 120 || antrag.rede.includes('\n'))) ||
              (antrag.content && (antrag.content.length > 120 || antrag.content.includes('\n'))) ||
              (antrag.forderungspunkte && antrag.forderungspunkte.length > 0)) && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsExpanded(!isExpanded);
                }}
                className="inline-flex items-center gap-1 mt-2 text-sm font-medium text-muted hover:text-fg transition-colors cursor-pointer"
              >
                {isExpanded ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>Weniger anzeigen (Einklappen)</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>Ganzen Antragstext & Details zeigen (Aufklappen)</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Right / Bottom: Claim Status & Actions */}
        <div className="flex flex-col sm:items-end justify-between gap-2.5 shrink-0 pt-2 sm:pt-0">
          {/* Claim Status Display: Hauptanträge können nicht geclaimed werden, daher nur für Nebenanträge */}
          {antrag.type !== 'HAUPTANTRAG' && (
            <div className="flex items-center gap-1.5 text-sm">
              {antrag.claimedBy ? (
                <div
                  className={`inline-flex items-center gap-1.5 text-sm font-medium ${
                    isClaimedByMe ? 'text-ok' : 'text-muted'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-ok" />
                  <span>
                    {isClaimedByMe ? (
                      <>Von dir geclaimed</>
                    ) : (
                      <>
                        Geclaimed von: <strong className="font-semibold text-fg">{antrag.claimedBy}</strong>
                      </>
                    )}
                  </span>
                </div>
              ) : (
                <span className="text-muted text-sm">
                  Noch nicht vergeben
                </span>
              )}
            </div>
          )}

          {/* Claiming & Management Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            {antrag.type !== 'HAUPTANTRAG' && !isStrategieLeader && isReleased && (
              !antrag.claimedBy ? isClosed ? null : (
                <button
                  type="button"
                  onClick={() => onClaim(antrag.id)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-control bg-transparent hover:bg-raised text-fg hover:text-fg font-medium text-sm transition-colors cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5 text-muted" />
                  <span>Antrag claimen</span>
                </button>
              ) : isClaimedByMe ? (
                <button
                  type="button"
                  onClick={() => onUnclaim(antrag.id)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-control bg-transparent hover:bg-raised text-muted hover:text-fg font-medium text-sm transition-colors cursor-pointer"
                  title="Claim freigeben"
                >
                  <UserX className="w-3.5 h-3.5 text-muted" />
                  <span>Claim abgeben</span>
                </button>
              ) : null
            )}

            {/* Strategieführung Claim Controls: Claim entziehen oder vergeben */}
            {antrag.type !== 'HAUPTANTRAG' && isStrategieLeader && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {antrag.claimedBy ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const newName = prompt(
                          `Redner:in für diesen Antrag neu zuweisen (aktuell: ${antrag.claimedBy}):`,
                          antrag.claimedBy
                        );
                        if (newName && newName.trim()) {
                          if (onAssignClaim) {
                            onAssignClaim(antrag.id, newName.trim());
                          } else {
                            onClaim(antrag.id);
                          }
                        }
                      }}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-control bg-transparent hover:bg-raised text-muted hover:text-fg text-sm font-medium cursor-pointer transition-colors"
                      title={`Claim an andere Person neu vergeben (aktuell: ${antrag.claimedBy})`}
                    >
                      <UserCheck className="w-3.5 h-3.5 text-muted" />
                      <span>Neu vergeben</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Möchtest du den Claim von ${antrag.claimedBy} wirklich entziehen?`)) {
                          onUnclaim(antrag.id);
                        }
                      }}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-control bg-transparent hover:bg-no/15 text-muted hover:text-no text-sm font-medium cursor-pointer transition-colors"
                      title={`Claim von ${antrag.claimedBy} entziehen`}
                    >
                      <UserX className="w-3.5 h-3.5 text-muted" />
                      <span>Claim entziehen</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const newName = prompt(
                        "Wem soll dieser Antrag/Wortmeldung zugewiesen werden? (Name eingeben):"
                      );
                      if (newName && newName.trim()) {
                        if (onAssignClaim) {
                          onAssignClaim(antrag.id, newName.trim());
                        } else {
                          onClaim(antrag.id);
                        }
                      }
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-md border border-control bg-transparent hover:bg-raised text-fg hover:text-fg text-sm font-medium cursor-pointer transition-colors"
                    title="Claim an Delegierte:n vergeben"
                  >
                    <UserCheck className="w-3.5 h-3.5 text-muted" />
                    <span>Claim vergeben</span>
                  </button>
                )}
              </div>
            )}

            {/* Strategieführung Controls */}
            {isStrategieLeader && (
              <div className="flex items-center gap-1">
                {antrag.type === 'HAUPTANTRAG' && (
                  !antrag.isActive ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onActivate(antrag);
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-control bg-transparent hover:bg-raised text-fg hover:text-fg font-medium text-sm transition-colors cursor-pointer mr-0.5"
                      title="Antrag im Plenum aufrufen (Bestätigungsfenster)"
                    >
                      <Play className="w-3 h-3 text-muted" />
                      <span>Aufrufen</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-raised text-fg text-sm font-medium mr-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-ok" />
                      Aktiv
                    </span>
                  )
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEdit(antrag);
                  }}
                  className="p-1.5 rounded-md text-muted hover:text-fg hover:bg-raised transition-colors cursor-pointer"
                  title="Antrag bearbeiten"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(antrag.id);
                  }}
                  className="p-1.5 rounded-md text-muted hover:text-no hover:bg-no/15 transition-colors cursor-pointer"
                  title="Antrag löschen"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
