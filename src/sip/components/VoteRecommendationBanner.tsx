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
          colorClass: 'text-[#6EE7B7]',
        };
      case 'NEIN':
        return {
          label: 'NEIN',
          title: 'ABSTIMMUNGSEMPFEHLUNG: NEIN',
          colorClass: 'text-[#FCA5A5]',
        };
      case 'ENTHALTUNG':
        return {
          label: 'ENTHALTUNG',
          title: 'ABSTIMMUNGSEMPFEHLUNG: ENTHALTUNG',
          colorClass: 'text-[#F4F2ED]',
        };
      case 'FREI':
        return {
          label: 'FREIE WAHL',
          title: 'FREIE ABSTIMMUNG / GEWISSENSENTSCHEID',
          colorClass: 'text-[#F4F2ED]',
        };
      case 'KEINE':
      default:
        return {
          label: 'NOCH OFFEN',
          title: 'KEINE ABSTIMMUNGSEMPFEHLUNG',
          colorClass: 'text-[#C6C3BC]',
        };
    }
  };

  const renderVoteIcon = (type: VoteType, className = 'w-4 h-4') => {
    switch (type) {
      case 'JA':
        return <Check className={`${className} text-[#34D399] stroke-[2.5]`} />;
      case 'NEIN':
        return <X className={`${className} text-[#F87171] stroke-[2.5]`} />;
      case 'ENTHALTUNG':
        return <Minus className={`${className} text-[#C6C3BC]`} />;
      case 'FREI':
        return <Scale className={`${className} text-[#C6C3BC]`} />;
      case 'KEINE':
      default:
        return <Clock className={`${className} text-[#9A9790]`} />;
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
      <div className="w-full py-3.5 px-4 rounded-lg bg-[#2B2C2F] border border-[#36383E] text-[#F4F2ED] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Radio className="w-4 h-4 text-[#9A9790] shrink-0" />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A9790]">
                Debatte läuft
              </span>
              <span className="text-[#383A40]">•</span>
              <h4 className="text-xs sm:text-sm font-semibold text-[#F4F2ED]">
                Abstimmungsempfehlung folgt im Laufe der Debatte
              </h4>
            </div>
            <p className="text-xs text-[#9A9790] mt-0.5 leading-relaxed">
              Die Strategieführung legt die offizielle Abstimmungsempfehlung während der Redebeiträge fest und sendet sie kurz vor dem Votum an alle Bildschirme.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="rounded-lg border border-[#36383E] bg-[#2B2C2F] px-4 py-3.5 text-[#F4F2ED]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Left: Vote Decision */}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A9790]">
                {isPublished ? 'Offizielle Abstimmungsempfehlung' : 'Entwurf (Noch nicht gesendet)'}
              </span>

              {isPublished && (
                <>
                  <span className="text-[#454850]">•</span>
                  <span className="text-xs text-[#9A9790]">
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
                  <span className="text-[#454850]">•</span>
                  <span
                    className={`text-xs font-medium inline-flex items-center gap-1.5 ${
                      isPublished ? 'text-[#6EE7B7]' : 'text-[#9A9790]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isPublished ? 'bg-[#34D399]' : 'bg-[#9A9790]'
                      }`}
                    />
                    {isPublished ? 'An alle übertragen' : 'Für Mitglieder noch unsichtbar'}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm text-[#9A9790]">
                {isPublished ? 'Empfehlung:' : 'Geplante Empfehlung:'}
              </span>
              <span className={`inline-flex items-center gap-1.5 text-sm sm:text-base font-semibold ${currentStyle.colorClass}`}>
                {renderVoteIcon(activeVoteType)}
                <span>{currentStyle.label}</span>
              </span>
            </div>

            {recommendation.note && (
              <p className="mt-1.5 text-xs sm:text-sm text-[#C6C3BC] leading-relaxed max-w-2xl">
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
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer border border-[#3E4047] bg-transparent hover:bg-[#323438] text-[#E6E4DD] hover:text-[#F4F2ED]"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#9A9790]" />
                    <span>{isPublished ? 'Empfehlung anpassen' : 'Empfehlung an alle senden'}</span>
                  </button>

                  {isPublished && (
                    <button
                      type="button"
                      onClick={handleUnpublish}
                      className="p-1.5 rounded-md border border-[#3E4047] bg-transparent hover:bg-[#323438] text-[#9A9790] hover:text-[#F4F2ED] transition-colors cursor-pointer"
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
            className="mt-3.5 pt-3.5 border-t border-[#36383E] space-y-3"
          >
            <div className="text-xs font-semibold uppercase tracking-wider text-[#9A9790]">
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
                    className={`py-2 px-3 rounded-md text-xs sm:text-sm transition-colors cursor-pointer flex items-center justify-center gap-1.5 border ${
                      isSelected
                        ? 'bg-[#383A40] text-[#F4F2ED] border-[#52555E] font-semibold'
                        : 'bg-transparent text-[#C6C3BC] border-[#36383E] hover:bg-[#323438] hover:text-[#F4F2ED] font-medium'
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
              <label className="block text-[11px] font-medium text-[#9A9790] mb-1">
                Begründung / taktische Notiz für die Delegierten:
              </label>
              <input
                type="text"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="z.B. Unbedingt mit JA stimmen – wichtiger Beschluss für Vorarlberg!"
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-md bg-[#232426] border border-[#36383E] text-[#F4F2ED] placeholder-[#9A9790] focus:outline-none focus:border-[#52555E] transition-colors"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-3.5 py-1.5 rounded-md text-xs font-medium border border-[#3E4047] bg-transparent hover:bg-[#323438] text-[#C6C3BC] hover:text-[#F4F2ED] transition-colors cursor-pointer"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#FECA00] hover:bg-[#FECA00]/90 text-[#1E1F22] font-semibold text-xs transition-colors cursor-pointer"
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
