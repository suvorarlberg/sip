import React, { useState } from 'react';
import {
  Edit3,
  Send,
  EyeOff,
  Radio,
  Check,
  X,
  Minus,
  Scale,
  Clock,
} from 'lucide-react';
import { VoteRecommendation, VoteType } from '../types';

interface VoteRecommendationBannerProps {
  recommendation: VoteRecommendation;
  isStrategieLeader: boolean;
  onUpdateRecommendation: (rec: { type: VoteType; note: string; isPublished: boolean }) => void;
}

export const VoteRecommendationBanner: React.FC<VoteRecommendationBannerProps> = ({
  recommendation,
  isStrategieLeader,
  onUpdateRecommendation,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [selectedType, setSelectedType] = useState<VoteType>(
    recommendation.type === 'KEINE' ? 'JA' : recommendation.type
  );
  const [customNote, setCustomNote] = useState(recommendation.note);

  const isPublished = recommendation.isPublished ?? false;
  const hasActiveRec = recommendation.type !== 'KEINE';

  const getStyleForVote = (type: VoteType) => {
    switch (type) {
      case 'JA':
        return {
          label: 'JA',
          title: 'ABSTIMMUNGSEMPFEHLUNG: JA',
          colorClass: 'text-ok',
        };
      case 'NEIN':
        return {
          label: 'NEIN',
          title: 'ABSTIMMUNGSEMPFEHLUNG: NEIN',
          colorClass: 'text-no',
        };
      case 'ENTHALTUNG':
        return {
          label: 'ENTHALTUNG',
          title: 'ABSTIMMUNGSEMPFEHLUNG: ENTHALTUNG',
          colorClass: 'text-fg',
        };
      case 'FREI':
        return {
          label: 'FREIE WAHL',
          title: 'FREIE ABSTIMMUNG / GEWISSENSENTSCHEID',
          colorClass: 'text-fg',
        };
      case 'KEINE':
      default:
        return {
          label: 'NOCH OFFEN',
          title: 'KEINE ABSTIMMUNGSEMPFEHLUNG',
          colorClass: 'text-muted',
        };
    }
  };

  const renderVoteIcon = (type: VoteType, className = 'w-4 h-4') => {
    switch (type) {
      case 'JA':
        return <Check className={`${className} text-ok stroke-[2.5]`} />;
      case 'NEIN':
        return <X className={`${className} text-no stroke-[2.5]`} />;
      case 'ENTHALTUNG':
        return <Minus className={`${className} text-muted`} />;
      case 'FREI':
        return <Scale className={`${className} text-muted`} />;
      case 'KEINE':
      default:
        return <Clock className={`${className} text-muted`} />;
    }
  };

  const activeVoteType = hasActiveRec ? recommendation.type : 'KEINE';
  const currentStyle = getStyleForVote(activeVoteType);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    onUpdateRecommendation({
      type: selectedType,
      note: customNote.trim(),
      isPublished: true,
    });
    setIsEditing(false);
  }

  function handleUnpublish() {
    onUpdateRecommendation({
      type: 'KEINE',
      note: '',
      isPublished: false,
    });
    setIsEditing(false);
  }

  // 1. Wenn Mitglied und Empfehlung noch nicht veröffentlicht ist:
  if (!isStrategieLeader && (!isPublished || !hasActiveRec)) {
    return (
      <div className="w-full py-3.5 px-4 rounded-lg bg-panel border border-line text-fg flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Radio className="w-4 h-4 text-muted shrink-0" />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold uppercase tracking-wider text-muted">
                Debatte läuft
              </span>
              <span className="text-muted">•</span>
              <h4 className="text-sm font-semibold text-fg">
                Abstimmungsempfehlung folgt im Laufe der Debatte
              </h4>
            </div>
            <p className="text-sm text-muted mt-0.5 leading-relaxed">
              Die Strategieführung legt die offizielle Abstimmungsempfehlung während der Redebeiträge fest und sendet sie kurz vor dem Votum an alle Bildschirme.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="rounded-lg border border-line bg-panel px-4 py-3.5 text-fg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Left: Vote Decision */}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="text-sm font-semibold uppercase tracking-wider text-muted">
                {isPublished ? 'Offizielle Abstimmungsempfehlung' : 'Entwurf (Noch nicht gesendet)'}
              </span>

              {isPublished && (
                <>
                  <span className="text-muted">•</span>
                  <span className="text-sm text-muted">
                    {new Date(recommendation.updatedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    Uhr
                  </span>
                </>
              )}

              {isStrategieLeader && (
                <>
                  <span className="text-muted">•</span>
                  <span
                    className={`text-sm font-medium inline-flex items-center gap-1.5 ${
                      isPublished ? 'text-ok' : 'text-muted'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isPublished ? 'bg-ok' : 'bg-muted'
                      }`}
                    />
                    {isPublished ? 'An alle übertragen' : 'Für Mitglieder noch unsichtbar'}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-sm text-muted">
                {isPublished ? 'Empfehlung:' : 'Geplante Empfehlung:'}
              </span>
              <span className={`inline-flex items-center gap-1.5 text-sm sm:text-base font-semibold ${currentStyle.colorClass}`}>
                {renderVoteIcon(activeVoteType)}
                <span>{currentStyle.label}</span>
              </span>
            </div>

            {recommendation.note && (
              <p className="mt-1.5 text-sm text-muted leading-relaxed max-w-2xl">
                {recommendation.note}
              </p>
            )}
          </div>

          {/* Right: Quick Action Controls for Strategieführung */}
          {isStrategieLeader && (
            <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
              {!isEditing ? (
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedType(hasActiveRec ? recommendation.type : 'JA');
                      setCustomNote(recommendation.note);
                      setIsEditing(true);
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors cursor-pointer border border-control bg-transparent hover:bg-raised text-fg hover:text-fg"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-muted" />
                    <span>{isPublished ? 'Empfehlung anpassen' : 'Empfehlung an alle senden'}</span>
                  </button>

                  {isPublished && (
                    <button
                      type="button"
                      onClick={handleUnpublish}
                      className="p-1.5 rounded-md border border-control bg-transparent hover:bg-raised text-muted hover:text-fg transition-colors cursor-pointer"
                      title="Empfehlung zurückziehen (Mitglieder sehen sie nicht mehr)"
                    >
                      <EyeOff className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* Inline Editor for Leadership */}
        {isEditing && isStrategieLeader && (
          <form
            onSubmit={handleSave}
            className="mt-3.5 pt-3.5 border-t border-line space-y-3"
          >
            <div className="text-sm font-semibold uppercase tracking-wider text-muted">
              Abstimmungsempfehlung festlegen & an alle Mitglieder übertragen:
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['JA', 'NEIN', 'ENTHALTUNG', 'FREI'] as VoteType[]).map((type) => {
                const isSelected = selectedType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setSelectedType(type)}
                    className={`py-2 px-3 rounded-md text-sm transition-colors cursor-pointer flex items-center justify-center gap-1.5 border ${
                      isSelected
                        ? 'bg-raised text-fg border-control font-semibold'
                        : 'bg-transparent text-muted border-line hover:bg-raised hover:text-fg font-medium'
                    }`}
                  >
                    {renderVoteIcon(type, 'w-3.5 h-3.5')}
                    <span>
                      {type === 'JA' && 'JA'}
                      {type === 'NEIN' && 'NEIN'}
                      {type === 'ENTHALTUNG' && 'ENTHALTUNG'}
                      {type === 'FREI' && 'FREIE WAHL'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div>
              <label className="block text-sm font-medium text-muted mb-1">
                Begründung / taktische Notiz für die Delegierten:
              </label>
              <input
                type="text"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="z.B. Unbedingt mit JA stimmen – wichtiger Beschluss für Vorarlberg!"
                className="w-full px-3 py-2 text-sm rounded-md bg-page border border-line text-fg placeholder-muted focus:outline-none focus:border-control transition-colors"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-3.5 py-1.5 rounded-md text-sm font-medium border border-control bg-transparent hover:bg-raised text-muted hover:text-fg transition-colors cursor-pointer"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-accent-500 hover:bg-accent-400 text-on-accent font-semibold text-sm transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Jetzt an alle senden</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
