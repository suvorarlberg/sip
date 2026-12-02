import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Pencil, Play, Trash2, UserX, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { RoleBadge } from '../../components/ui/RoleBadge';
import type { MemberAccount } from '../../types';
import { SipAntrag } from '../types';
import { cleanSubMotionTitle } from '../utils/sipAutoImporter';
import { needsDecision } from '../utils/subMotions';
import { AssignPicker } from './AssignPicker';
import { MotionTypeTag } from './MotionTypeTag';
import { askConfirm, showMessage } from '../../components/ui/dialogs';

/** Nur für Admin und Strategieführung. Ohne diese Angaben zeigt die Karte die Mitgliederansicht. */
export interface LeaderActions {
  /** Alle Konten, um die Rolle zu einem Namen zu finden */
  accounts: MemberAccount[];
  /** Personen, denen man einen Antrag zuweisen kann */
  assignees: MemberAccount[];
  onAssign: (antragId: string, name: string) => void;
  onActivate: (antrag: SipAntrag) => void;
  onEdit: (antrag: SipAntrag) => void;
  onDelete: (antragId: string) => void;
  /** Fehlt, solange der Antrag noch nicht freigegeben werden kann */
  onApprove?: (antragId: string) => void;
  onReject: (antragId: string) => void;
  onDecide: (antragId: string, result: 'ANGENOMMEN' | 'ABGELEHNT') => void;
  onUndo: (antragId: string) => void;
  onSetNotCalled: (antragId: string, notCalled: boolean) => void;
  onClose: (antragId: string) => void;
}

interface AntragCardProps {
  antrag: SipAntrag;
  currentUserName: string;
  onClaim: (antragId: string) => void;
  onUnclaim: (antragId: string) => void;
  leader?: LeaderActions;
  /** Mit „Nächster offener“ ausgewählt */
  isFocused?: boolean;
  /** Sekunden, bis der Antrag nach „Schließen“ verschwindet */
  closesIn?: number | null;
}

export const AntragCard: React.FC<AntragCardProps> = ({
  antrag,
  currentUserName,
  onClaim,
  onUnclaim,
  leader,
  isFocused = false,
  closesIn = null,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const isMain = antrag.type === 'HAUPTANTRAG';
  const isClaimedByMe = Boolean(antrag.claimedBy) && antrag.claimedBy === currentUserName;
  const isReleased = antrag.status === 'approved' || antrag.status === 'completed';
  const isClosed = Boolean(antrag.plenumResult || antrag.notCalled);
  const claimRole = antrag.claimedBy
    ? leader?.accounts.find((account) => account.name === antrag.claimedBy)?.role
    : undefined;
  const text = antrag.rede || antrag.text || antrag.content;
  const status =
    antrag.status === 'pending_approval'
      ? 'Wartet auf Freigabe'
      : antrag.status === 'rejected'
        ? 'Von der Strategieführung abgelehnt'
        : antrag.isEditedByAdmin && !antrag.isPreFab
          ? 'Von der Strategieführung geändert'
          : '';

  const border = isFocused
    ? 'border-accent-500 outline-1 outline-fg'
    : !leader && isClaimedByMe
      ? 'border-control'
      : 'border-line';

  return (
    <article
      id={`antrag-${antrag.id}`}
      tabIndex={-1}
      className={`flex flex-col gap-3 rounded-lg border-2 bg-panel p-3.5 text-fg scroll-my-24 ${border}`}
    >
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">
        <div className="flex min-w-0 flex-1 basis-72 items-start gap-3">
          {!isMain && <MotionTypeTag type={antrag.type} />}
          <div className="min-w-0">
            <h3 className="text-[17px] leading-snug font-semibold wrap-anywhere">
              {isMain ? antrag.title : cleanSubMotionTitle(antrag.title)}
            </h3>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] text-muted">
              {antrag.lineOrParagraph && <span>{antrag.lineOrParagraph}</span>}
              {isMain ? (
                <span>Von {antrag.author}</span>
              ) : antrag.claimedBy ? (
                <>
                  <span>
                    {isClaimedByMe ? 'Von dir geclaimt' : `Geclaimt von ${antrag.claimedBy}`}
                  </span>
                  {claimRole && <RoleBadge role={claimRole} />}
                </>
              ) : (
                <span>Noch frei</span>
              )}
              {status && <strong className="font-semibold text-fg">{status}</strong>}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {leader && antrag.status === 'pending_approval' && (
            <>
              <Button
                variant="ok"
                disabled={!leader.onApprove}
                onClick={() => leader.onApprove?.(antrag.id)}
              >
                <Check className="h-4 w-4" aria-hidden="true" /> Freigeben
              </Button>
              <Button variant="no" onClick={() => leader.onReject(antrag.id)}>
                <X className="h-4 w-4" aria-hidden="true" /> Nicht freigeben
              </Button>
            </>
          )}

          {leader && !isMain && needsDecision(antrag) && (
            <>
              <Button variant="ok" onClick={() => leader.onDecide(antrag.id, 'ANGENOMMEN')}>
                <Check className="h-4 w-4" aria-hidden="true" /> Angenommen
              </Button>
              <Button variant="no" onClick={() => leader.onDecide(antrag.id, 'ABGELEHNT')}>
                <X className="h-4 w-4" aria-hidden="true" /> Abgelehnt
              </Button>
              <Button onClick={() => leader.onSetNotCalled(antrag.id, true)}>
                Nicht aufgerufen
              </Button>
            </>
          )}

          {antrag.plenumResult && (
            <strong
              className={`inline-flex items-center gap-1 text-[15px] ${
                antrag.plenumResult === 'ANGENOMMEN' ? 'text-ok' : 'text-no'
              }`}
            >
              {antrag.plenumResult === 'ANGENOMMEN' ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <X className="h-4 w-4" aria-hidden="true" />
              )}
              {antrag.plenumResult === 'ANGENOMMEN' ? 'Angenommen' : 'Abgelehnt'}
            </strong>
          )}
          {antrag.notCalled && !antrag.plenumResult && (
            <strong className="text-[15px] text-muted">Nicht aufgerufen</strong>
          )}

          {leader && !isMain && antrag.status === 'approved' && antrag.type !== 'WM' && (
            <>
              {antrag.plenumResult && closesIn === null && (
                <>
                  <Button onClick={() => leader.onUndo(antrag.id)}>Rückgängig</Button>
                  <Button onClick={() => leader.onClose(antrag.id)}>Schließen</Button>
                </>
              )}
              {antrag.notCalled && !antrag.plenumResult && (
                <Button onClick={() => leader.onSetNotCalled(antrag.id, false)}>Rückgängig</Button>
              )}
              {antrag.plenumResult && closesIn !== null && (
                <span className="text-[15px] text-muted">Schließt in {closesIn} s …</span>
              )}
            </>
          )}

          {leader && isMain && isReleased && !antrag.isActive && (
            <Button onClick={() => leader.onActivate(antrag)}>
              <Play className="h-4 w-4" aria-hidden="true" /> Aufrufen
            </Button>
          )}

          {!leader && !isMain && isReleased && !antrag.claimedBy && !isClosed && (
            <Button onClick={() => onClaim(antrag.id)}>Claimen</Button>
          )}
          {!leader && !isMain && isReleased && isClaimedByMe && (
            <Button onClick={() => onUnclaim(antrag.id)}>Claim abgeben</Button>
          )}

          <Button
            variant="quiet"
            aria-expanded={isExpanded}
            aria-controls={`details-${antrag.id}`}
            onClick={() => setIsExpanded(!isExpanded)}
          >
            {leader ? 'Mehr' : 'Text'}
            {isExpanded ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>

      {isExpanded && (
        <div id={`details-${antrag.id}`} className="flex flex-col gap-4 border-t border-line pt-3">
          <MotionText text={text} points={antrag.forderungspunkte} />
          {antrag.begruendung && (
            <div>
              <h4 className="font-semibold">Begründung</h4>
              <p className="whitespace-pre-wrap">{antrag.begruendung}</p>
            </div>
          )}

          {leader && (
            <div className="flex flex-col gap-3 border-t border-line pt-3">
              {!isMain && (
                <AssignPicker
                  id={`assign-${antrag.id}`}
                  people={leader.assignees}
                  current={antrag.claimedBy}
                  onAssign={(name) => leader.onAssign(antrag.id, name)}
                />
              )}
              <div className="flex flex-wrap gap-2">
                {!isMain && antrag.claimedBy && (
                  <Button
                    onClick={async () => {
                      if (
                        await askConfirm({
                          message: `Möchtest du den Claim von ${antrag.claimedBy} wirklich entziehen?`,
                          confirmLabel: 'Claim entziehen',
                        })
                      ) {
                        onUnclaim(antrag.id);
                      }
                    }}
                  >
                    <UserX className="h-4 w-4" aria-hidden="true" /> Claim entziehen
                  </Button>
                )}
                <Button onClick={() => leader.onEdit(antrag)}>
                  <Pencil className="h-4 w-4" aria-hidden="true" /> Bearbeiten
                </Button>
                <Button
                  variant="no"
                  onClick={async () => {
                    if (
                      await askConfirm({
                        message: `„${antrag.title}“ wirklich löschen?`,
                        confirmLabel: 'Löschen',
                        danger: true,
                      })
                    ) {
                      leader.onDelete(antrag.id);
                    }
                  }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" /> Löschen
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
};

/** Antragstext mit Forderungspunkten und Kopierknopf */
export const MotionText: React.FC<{ text: string; points?: string[] }> = ({ text, points }) => {
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="max-w-[75ch] whitespace-pre-wrap wrap-anywhere">
        {text || 'Für diesen Antrag gibt es keinen Text.'}
      </p>
      {points && points.length > 0 && (
        <div>
          <h4 className="font-semibold">Forderungen</h4>
          <ol className="mt-1 max-w-[75ch] list-decimal space-y-1 pl-6">
            {points.map((point, index) => (
              <li key={index}>{point}</li>
            ))}
          </ol>
        </div>
      )}
      {text && (
        <Button
          variant="quiet"
          onClick={() => {
            navigator.clipboard
              .writeText(text)
              .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              })
              .catch(() =>
                showMessage('Kopieren ist hier nicht möglich. Bitte markiere den Text.', 'no'),
              );
          }}
        >
          {copied ? (
            <Check className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
          {copied ? 'Kopiert' : 'Text kopieren'}
        </Button>
      )}
    </div>
  );
};
