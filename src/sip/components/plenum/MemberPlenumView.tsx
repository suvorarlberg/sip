import React, { useState } from 'react';
import {
  Check,
  X,
  Mic,
  MicOff,
  CheckCircle2,
  Copy,
  ChevronUp,
  ChevronDown,
  Target,
  Sparkles,
  Radio,
  Plus,
  Edit3,
  MinusCircle,
  Square,
  MessageSquare,
  Clock,
} from 'lucide-react';
import { ANTRAG_TYPE_CONFIG, AntragType, SipAntrag } from '../../types';
import { AntragCard } from '../AntragCard';

export type SubAntragFilterType = AntragType | 'ALL' | 'UNCLAIMED';

export interface MemberPlenumViewProps {
  activeAntrag: SipAntrag | null;
  decisionOpacity: number;
  visibleSubAntraege: SipAntrag[];
  warteraumAntraege: SipAntrag[];
  canEditAntraege: boolean;
  isGuestPreview: boolean;
  currentUserName: string;
  subAntragTypeFilter: SubAntragFilterType;
  onChangeSubAntragTypeFilter: (filter: SubAntragFilterType) => void;
  onOpenNewAntragWithPreset: (preset: { defaultType?: AntragType; parentAntrag?: SipAntrag } | null) => void;
  onClaimAntrag: (antragId: string, customName?: string) => void;
  onUnclaimAntrag: (antragId: string) => void;
  onEditAntrag: (antrag: SipAntrag) => void;
  onDeleteAntrag: (antragId: string) => void;
  onApproveAntrag: (antragId: string) => void;
  onRejectAntrag: (antragId: string) => void;
}

export const MemberPlenumView: React.FC<MemberPlenumViewProps> = ({
  activeAntrag,
  decisionOpacity,
  visibleSubAntraege,
  warteraumAntraege,
  canEditAntraege,
  isGuestPreview,
  currentUserName,
  subAntragTypeFilter,
  onChangeSubAntragTypeFilter,
  onOpenNewAntragWithPreset,
  onClaimAntrag,
  onUnclaimAntrag,
  onEditAntrag,
  onDeleteAntrag,
  onApproveAntrag,
  onRejectAntrag,
}) => {
  const [isHeroTextExpanded, setIsHeroTextExpanded] = useState(false);
  const [hasCopiedHeroRede, setHasCopiedHeroRede] = useState(false);

  const renderPresetIcon = (type: AntragType) => {
    switch (type) {
      case 'AAA':
        return <Edit3 className="w-3.5 h-3.5 text-[#9A9790]" />;
      case 'EA':
        return <Plus className="w-3.5 h-3.5 text-[#9A9790]" />;
      case 'SA':
        return <MinusCircle className="w-3.5 h-3.5 text-[#9A9790]" />;
      case 'ENDE_DEBATTE':
        return <Square className="w-3.5 h-3.5 text-[#9A9790]" />;
      case 'ENDE_REDNER':
        return <MicOff className="w-3.5 h-3.5 text-[#9A9790]" />;
      case 'WM':
      default:
        return <MessageSquare className="w-3.5 h-3.5 text-[#9A9790]" />;
    }
  };

  if (!activeAntrag) {
    return (
      <div className="flex w-full flex-col items-center rounded-lg border border-[#36383E] bg-[#2B2C2F] p-6 text-center text-[#F4F2ED]">
        <div className="relative mx-auto mb-3 h-10 w-10">
          <div className="flex h-full w-full items-center justify-center rounded-md bg-[#323438] text-[#C6C3BC]">
            <Radio className="h-5 w-5" />
          </div>
          <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#34D399]" />
        </div>

        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A9790] mb-1">
          Plenum bereit
        </span>
        <h3 className="text-base sm:text-lg font-semibold text-[#F4F2ED] mb-1.5">
          Warte auf Aufruf der Strategieführung...
        </h3>
        <p className="text-xs text-[#9A9790] max-w-md mx-auto mb-4 leading-relaxed">
          Sobald die Strategieführung den nächsten Antrag im Plenum aufruft, ploppt dieser
          automatisch mit Vollbild-Overlay auf deinem Bildschirm auf.
        </p>

        {canEditAntraege && !isGuestPreview && (
          <button
            type="button"
            onClick={() => onOpenNewAntragWithPreset(null)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#FECA00] hover:bg-[#FECA00]/90 text-[#1E1F22] font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Antrag / Wortmeldung vorab vorbereiten</span>
          </button>
        )}

        {warteraumAntraege.length > 0 && (
          <div className="w-full max-w-2xl mt-6 pt-5 border-t border-[#36383E] text-left">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9A9790] mb-3">
              Aus dem Plenum eingereichte Anträge:
            </h4>
            <div className="space-y-2">
              {warteraumAntraege.map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-md bg-[#232426] text-xs"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-semibold text-[#F4F2ED]">{a.title}</span>
                    {a.status === 'pending_approval' ? (
                      <span className="inline-flex items-center gap-1 text-[#C6C3BC] text-[11px] font-medium">
                        <Clock className="w-3 h-3 text-[#9A9790]" />
                        <span>Bestätigung ausstehend</span>
                      </span>
                    ) : a.status === 'approved' ? (
                      <span className="inline-flex items-center gap-1 text-[#6EE7B7] text-[11px] font-medium">
                        <Check className="w-3 h-3 text-[#34D399]" />
                        <span>{a.isEditedByAdmin ? 'Geändert von Strategieführung' : 'Bestätigt'}</span>
                      </span>
                    ) : a.status === 'rejected' ? (
                      <span className="inline-flex items-center gap-1 text-[#FCA5A5] text-[11px] font-medium">
                        <X className="w-3 h-3 text-[#F87171]" />
                        <span>Abgelehnt</span>
                      </span>
                    ) : null}
                  </div>
                  <span className="text-[11px] text-[#9A9790]">
                    Antragsteller:in: {a.author}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      style={{
        opacity: decisionOpacity,
        transition: 'opacity 0.1s linear',
      }}
      className="space-y-6"
    >
      <div
        className={`relative rounded-lg p-4 sm:p-5 overflow-hidden border bg-[#2B2C2F] text-[#F4F2ED] transition-colors duration-150 ${
          activeAntrag.plenumResult === 'ANGENOMMEN'
            ? 'border-[#10B981]/40'
            : activeAntrag.plenumResult === 'ABGELEHNT'
              ? 'border-[#EF4444]/40'
              : 'border-[#36383E]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3 pb-3 border-b border-[#36383E]">
          <div className="flex flex-wrap items-center gap-2">
            {activeAntrag.plenumResult === 'ANGENOMMEN' ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#10B981]/15 text-[#6EE7B7] text-xs font-semibold uppercase tracking-wider">
                <Check className="w-3.5 h-3.5 text-[#34D399] stroke-[2.5]" />
                <span>Vom Plenum ANGENOMMEN</span>
              </span>
            ) : activeAntrag.plenumResult === 'ABGELEHNT' ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#EF4444]/15 text-[#FCA5A5] text-xs font-semibold uppercase tracking-wider">
                <X className="w-3.5 h-3.5 text-[#F87171] stroke-[2.5]" />
                <span>Vom Plenum ABGELEHNT</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#E6E4DD]">
                <span className="w-2 h-2 rounded-full bg-[#34D399]" />
                <span>Aktuell im Plenum aufgerufen</span>
              </span>
            )}

            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-[#323438] text-[#C6C3BC]">
              {ANTRAG_TYPE_CONFIG[activeAntrag.type]?.shortLabel} •{' '}
              {ANTRAG_TYPE_CONFIG[activeAntrag.type]?.label}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#9A9790]">
            <span>
              Antragsteller:in: <strong className="text-[#C6C3BC] font-medium">{activeAntrag.author}</strong>
            </span>
            {activeAntrag.lineOrParagraph && (
              <>
                <span className="text-[#454850]">•</span>
                <span className="font-mono text-[#9A9790]">
                  {activeAntrag.lineOrParagraph}
                </span>
              </>
            )}
          </div>
        </div>

        <h2 className="text-base sm:text-lg font-semibold text-[#F4F2ED] mb-3 leading-snug">
          {activeAntrag.title}
        </h2>

        <div>
          <div className="flex items-center justify-between gap-3 mb-1.5">
            <div className="flex items-center gap-1.5">
              <Mic className="w-3.5 h-3.5 text-[#9A9790]" />
              <h3 className="text-xs font-medium text-[#9A9790]">
                {activeAntrag.rede
                  ? `Vorbereitete Rede für das Plenum (${activeAntrag.author})`
                  : 'Antragstext'}
              </h3>
            </div>
            {isHeroTextExpanded && activeAntrag.rede && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigator.clipboard.writeText(activeAntrag.rede || '');
                  setHasCopiedHeroRede(true);
                  setTimeout(() => setHasCopiedHeroRede(false), 2000);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#3E4047] bg-transparent hover:bg-[#323438] text-[#C6C3BC] hover:text-[#F4F2ED] text-xs font-medium transition-colors cursor-pointer"
                title="Redetext in Zwischenablage kopieren"
              >
                {hasCopiedHeroRede ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399]" />
                    <span className="text-[#F4F2ED]">Rede kopiert!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Rede kopieren</span>
                  </>
                )}
              </button>
            )}
          </div>

          <div
            onClick={() => setIsHeroTextExpanded(!isHeroTextExpanded)}
            className={`text-[#C6C3BC] text-xs sm:text-sm leading-relaxed whitespace-pre-wrap font-sans cursor-pointer hover:text-[#F4F2ED] transition-colors ${
              isHeroTextExpanded ? '' : 'line-clamp-2'
            }`}
          >
            {activeAntrag.rede || activeAntrag.content}
          </div>

          <button
            type="button"
            onClick={() => setIsHeroTextExpanded(!isHeroTextExpanded)}
            className="mt-2 text-xs font-medium text-[#9A9790] hover:text-[#F4F2ED] flex items-center gap-1 cursor-pointer transition-colors"
          >
            {isHeroTextExpanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Weniger anzeigen (Einklappen)</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Ganzen Antragstext zeigen (Aufklappen)</span>
              </>
            )}
          </button>
        </div>

        {activeAntrag.forderungspunkte && activeAntrag.forderungspunkte.length > 0 && (
          <div className="mt-4 pt-3.5 border-t border-[#36383E]">
            <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#E6E4DD] mb-2">
              <Target className="w-4 h-4 text-[#9A9790] shrink-0" />
              <span>
                Daher fordert das Vorarlberger Schüler:innenparlament (
                {activeAntrag.forderungspunkte.length}):
              </span>
            </div>
            <ul className="space-y-1.5">
              {activeAntrag.forderungspunkte.map((fp, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-[#C6C3BC]">
                  <span className="text-[#9A9790] font-semibold text-xs shrink-0 mt-0.5">
                    {idx + 1}.
                  </span>
                  <span className="leading-relaxed">{fp}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Nebenanträge zur laufenden Debatte (ohne äußeren Kasten) */}
      <div className="space-y-4 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#34363C]">
          <div>
            <h3 className="text-base font-semibold text-[#F4F2ED] flex items-center gap-2">
              <span>Nebenanträge zur laufenden Debatte</span>
              <span className="px-2 py-0.5 rounded bg-[#2B2C2F] border border-[#383A40] text-[#C6C3BC] text-xs font-medium">
                {visibleSubAntraege.length}
              </span>
            </h3>
            <p className="text-xs text-[#9A9790] mt-0.5">
              Direkt hier claimen oder eigenen Zusatzantrag einbringen
            </p>
          </div>
        </div>

        {canEditAntraege && !isGuestPreview && (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9A9790]">
              Eigenen Nebenantrag oder Wortmeldung erstellen
            </h4>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(
                [
                  ['AAA', 'ÄA', 'Abänderungsantrag'],
                  ['EA', 'EA', 'Erweiterungsantrag'],
                  ['SA', 'SA', 'Streichungsantrag'],
                  ['ENDE_DEBATTE', 'Ende der Debatte', 'Debatte beenden'],
                  ['ENDE_REDNER', 'Ende Redner:innenliste', 'Redeliste schließen'],
                  ['WM', 'WM', 'Wortmeldung'],
                ] as const
              ).map(([type, title, desc]) => (
                <button
                  key={type}
                  type="button"
                  onClick={() =>
                    onOpenNewAntragWithPreset({
                      defaultType: type,
                      parentAntrag: activeAntrag,
                    })
                  }
                  className="flex flex-col items-start justify-center p-3 rounded-md bg-[#2B2C2F] hover:bg-[#323438] border border-[#36383E] hover:border-[#464952] text-[#F4F2ED] transition-colors text-left cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold">
                    {renderPresetIcon(type)}
                    <span>{title}</span>
                  </span>
                  <span className="text-[11px] text-[#9A9790] mt-0.5">{desc}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="mr-1.5 text-xs font-medium text-[#9A9790]">Nebenanträge filtern:</span>
          {(
            ['ALL', 'AAA', 'EA', 'SA', 'ENDE_DEBATTE', 'ENDE_REDNER', 'WM', 'UNCLAIMED'] as const
          ).map((type) => {
            const active = subAntragTypeFilter === type;
            const colors = active
              ? 'bg-[#36383E] text-[#F4F2ED] border-[#4A4D55] font-semibold'
              : 'bg-transparent text-[#9A9790] border-transparent hover:bg-[#2B2C2F] hover:text-[#F4F2ED] font-medium';
            return (
              <button
                key={type}
                type="button"
                onClick={() => onChangeSubAntragTypeFilter(type)}
                aria-pressed={active}
                className={`rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer ${colors}`}
              >
                {type === 'ALL'
                  ? 'Alle Typen'
                  : type === 'UNCLAIMED'
                    ? 'Ungeclaimt'
                    : ANTRAG_TYPE_CONFIG[type]?.shortLabel || type}
              </button>
            );
          })}
        </div>

        {visibleSubAntraege.length === 0 ? (
          <div className="py-6 text-center text-[#9A9790] text-xs border-t border-[#34363C]">
            Keine Nebenanträge dieses Typs vorhanden
          </div>
        ) : (
          <div className="space-y-3">
            {visibleSubAntraege.map((antrag) => (
              <AntragCard
                key={antrag.id}
                antrag={antrag}
                currentUserName={currentUserName}
                isStrategieLeader
                onClaim={onClaimAntrag}
                onAssignClaim={(id, name) => onClaimAntrag(id, name)}
                onUnclaim={onUnclaimAntrag}
                onActivate={() => {}}
                onEdit={onEditAntrag}
                onDelete={onDeleteAntrag}
                onApprove={onApproveAntrag}
                onReject={onRejectAntrag}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
