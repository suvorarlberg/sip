import React, { useState } from 'react';
import { Check, Minus, Scale, X } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { VoteRecommendation, VoteType } from '../types';

const VOTES = {
  JA: { label: 'Ja', icon: Check },
  NEIN: { label: 'Nein', icon: X },
  ENTHALTUNG: { label: 'Enthaltung', icon: Minus },
  FREI: { label: 'Freie Wahl', icon: Scale },
};
type ActiveVote = keyof typeof VOTES;

interface VoteRecommendationPanelProps {
  recommendation: VoteRecommendation;
  canEdit: boolean;
  onUpdate: (rec: { type: VoteType; note: string; isPublished: boolean }) => void;
}

export const VoteRecommendationPanel: React.FC<VoteRecommendationPanelProps> = ({
  recommendation,
  canEdit,
  onUpdate,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [selected, setSelected] = useState<ActiveVote>('JA');
  const [note, setNote] = useState('');

  const isPublished = Boolean(recommendation.isPublished);
  const vote = recommendation.type === 'KEINE' ? null : recommendation.type;
  const isVisible = vote !== null && (canEdit || isPublished);
  const Icon = vote ? VOTES[vote].icon : null;

  function startEditing() {
    setSelected(vote ?? 'JA');
    setNote(recommendation.note);
    setIsEditing(true);
  }

  function send(type: ActiveVote, text: string) {
    onUpdate({ type, note: text.trim(), isPublished: true });
    setIsEditing(false);
  }

  return (
    <section
      aria-labelledby="recommendation-title"
      className="flex flex-col gap-3 rounded-lg border border-line bg-panel p-4 sm:p-[18px]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="recommendation-title" className="text-base font-semibold">
          Empfehlung
        </h2>
        {isVisible && (
          <span className="text-[15px] text-muted">
            {isPublished
              ? `Gesendet um ${new Date(recommendation.updatedAt).toLocaleTimeString('de-AT', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}`
              : 'Entwurf, noch nicht gesendet'}
          </span>
        )}
      </div>

      {isEditing && canEdit ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(selected, note);
          }}
        >
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Empfehlung wählen">
            {(Object.keys(VOTES) as ActiveVote[]).map((key) => {
              const VoteIcon = VOTES[key].icon;
              const isSelected = selected === key;
              return (
                <Button
                  key={key}
                  aria-pressed={isSelected}
                  onClick={() => setSelected(key)}
                  className={`min-h-14 text-[17px] ${
                    isSelected ? 'border-fg bg-raised font-semibold ring-1 ring-fg' : ''
                  }`}
                >
                  <VoteIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  {VOTES[key].label}
                </Button>
              );
            })}
          </div>
          <label className="flex flex-col gap-1 text-[15px] text-muted">
            Begründung (freiwillig)
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-lg border border-control bg-page px-3.5 py-2.5 text-base text-fg"
            />
          </label>
          <p className="text-[15px] text-muted">
            Erst nach dem Senden sehen Mitglieder und Gäste die Empfehlung.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" className="flex-1">
              Empfehlung senden
            </Button>
            <Button onClick={() => setIsEditing(false)}>Abbrechen</Button>
          </div>
        </form>
      ) : (
        <>
          {isVisible && vote && Icon ? (
            <div aria-live="polite" className="flex flex-col gap-2">
              <div className="flex items-center gap-2.5 text-[40px] leading-tight font-bold">
                <Icon className="h-9 w-9 shrink-0" strokeWidth={2.5} aria-hidden="true" />
                <span className="min-w-0 wrap-anywhere">{VOTES[vote].label}</span>
              </div>
              {recommendation.note && (
                <p className="text-[17px] whitespace-pre-wrap wrap-anywhere">
                  {recommendation.note}
                </p>
              )}
            </div>
          ) : (
            <p className="text-[17px] text-muted">
              {canEdit ? 'Noch keine Empfehlung festgelegt.' : 'Es gibt noch keine Empfehlung.'}
            </p>
          )}

          {canEdit && (
            <div className="flex flex-wrap gap-2">
              {vote && !isPublished && (
                <Button
                  variant="primary"
                  className="flex-1 basis-40"
                  onClick={() => send(vote, recommendation.note)}
                >
                  Empfehlung senden
                </Button>
              )}
              <Button
                variant={vote ? 'secondary' : 'primary'}
                className="flex-1"
                onClick={startEditing}
              >
                {vote ? 'Ändern' : 'Empfehlung festlegen'}
              </Button>
              {isPublished && vote && (
                <Button
                  className="flex-1"
                  onClick={() => onUpdate({ type: 'KEINE', note: '', isPublished: false })}
                >
                  Zurückziehen
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
};
