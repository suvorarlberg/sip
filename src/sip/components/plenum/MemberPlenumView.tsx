import React, { useState } from 'react';
import {
  Check,
  X,
  Mic,
  CheckCircle2,
  Copy,
  ChevronUp,
  ChevronDown,
  Target,
  Sparkles,
  Radio,
  Plus,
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

  if (!activeAntrag) {
    return (
      <div className="flex w-full flex-col items-center rounded-3xl border border-slate-800 bg-slate-900/60 p-6 text-center">
        <div className="relative mx-auto mb-5 h-16 w-16">
          <div className="flex h-full w-full items-center justify-center rounded-3xl border border-sky-500/40 bg-sky-500/20 text-sky-400 animate-pulse">
            <Radio className="h-8 w-8" />
          </div>
          <span className="absolute -right-1 -top-1 h-4 w-4 rounded-full bg-emerald-400 animate-ping" />
        </div>

        <span className="text-xs font-bold uppercase tracking-wider text-sky-400 mb-1">
          Plenum bereit
        </span>
        <h3 className="text-xl sm:text-2xl font-black text-white mb-2">
          Warte auf Aufruf der Strategieführung...
        </h3>
        <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto mb-6 leading-relaxed">
          Sobald die Strategieführung den nächsten Antrag im Plenum aufruft, ploppt dieser
          automatisch mit Vollbild-Overlay auf deinem Bildschirm auf.
        </p>

        {canEditAntraege && !isGuestPreview && (
          <button
            type="button"
            onClick={() => onOpenNewAntragWithPreset(null)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs sm:text-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Antrag / Wortmeldung vorab vorbereiten</span>
          </button>
        )}

        {warteraumAntraege.length > 0 && (
          <div className="w-full max-w-2xl mt-8 text-left bg-slate-950/80 border border-slate-800 rounded-2xl p-4 sm:p-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
              Aus dem Plenum eingereichte Anträge:
            </h4>
            <div className="space-y-2.5">
              {warteraumAntraege.map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-bold text-slate-200">{a.title}</span>
                    {a.status === 'pending_approval' ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                        ⏳ Bestätigung ausstehend
                      </span>
                    ) : a.status === 'approved' ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                        {a.isEditedByAdmin ? '✏️ Geändert von Strategieführung' : '✅ Bestätigt'}
                      </span>
                    ) : a.status === 'rejected' ? (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-bold">
                        ❌ Abgelehnt
                      </span>
                    ) : null}
                  </div>
                  <span className="text-[11px] text-slate-400">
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
      className="space-y-5"
    >
      <div
        className={`relative rounded-3xl p-5 sm:p-7 shadow-2xl overflow-hidden border-2 transition-colors duration-300 ${
          activeAntrag.plenumResult === 'ANGENOMMEN'
            ? 'bg-slate-900 border-emerald-400 ring-2 ring-emerald-400/40 shadow-emerald-500/20'
            : activeAntrag.plenumResult === 'ABGELEHNT'
              ? 'bg-slate-900 border-rose-500 ring-2 ring-rose-500/40 shadow-rose-500/20'
              : 'bg-slate-900 border-sky-400 shadow-sky-500/15'
        }`}
      >
        <div
          className={`absolute -top-24 -right-24 w-56 h-56 rounded-full blur-3xl pointer-events-none ${
            activeAntrag.plenumResult === 'ANGENOMMEN'
              ? 'bg-emerald-500/20'
              : activeAntrag.plenumResult === 'ABGELEHNT'
                ? 'bg-rose-500/20'
                : 'bg-sky-500/15'
          }`}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-4 border-b border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            {activeAntrag.plenumResult === 'ANGENOMMEN' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-black uppercase tracking-wider">
                <Check className="w-4 h-4 text-emerald-400 stroke-[3]" />
                <span>Vom Plenum ANGENOMMEN</span>
              </span>
            ) : activeAntrag.plenumResult === 'ABGELEHNT' ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 text-xs font-black uppercase tracking-wider">
                <X className="w-4 h-4 text-rose-400 stroke-[3]" />
                <span>Vom Plenum ABGELEHNT</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 text-xs font-black uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-rose-400 animate-ping" />
                <span>Aktuell im Plenum aufgerufen</span>
              </span>
            )}

            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold border ${
                ANTRAG_TYPE_CONFIG[activeAntrag.type]?.badgeColor || 'bg-slate-800 text-slate-200'
              }`}
            >
              {ANTRAG_TYPE_CONFIG[activeAntrag.type]?.shortLabel} •{' '}
              {ANTRAG_TYPE_CONFIG[activeAntrag.type]?.label}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-sky-300 bg-sky-950/80 border border-sky-500/40 px-3 py-1 rounded-xl shadow-sm">
              Antragsteller:in: <strong className="text-white">{activeAntrag.author}</strong>
            </span>
            {activeAntrag.lineOrParagraph && (
              <span className="text-xs font-mono px-2.5 py-1 rounded-xl bg-slate-950 border border-slate-800 text-slate-300">
                📍 {activeAntrag.lineOrParagraph}
              </span>
            )}
          </div>
        </div>

        <h2 className="text-xl sm:text-2xl font-black text-white mb-4 leading-tight">
          {activeAntrag.title}
        </h2>

        <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 sm:p-5 mb-4 shadow-inner">
          <div className="flex items-center justify-between gap-3 mb-2.5 pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Mic className="w-4 h-4 text-indigo-400" />
              <h3 className="text-xs sm:text-sm font-bold text-indigo-300">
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
                className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold transition cursor-pointer"
                title="Redetext in Zwischenablage kopieren"
              >
                {hasCopiedHeroRede ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Rede kopiert!</span>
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
            className={`text-slate-200 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap font-sans cursor-pointer hover:text-white transition ${
              isHeroTextExpanded ? '' : 'line-clamp-2'
            }`}
          >
            {activeAntrag.rede || activeAntrag.content}
          </div>

          <button
            type="button"
            onClick={() => setIsHeroTextExpanded(!isHeroTextExpanded)}
            className="mt-3 text-xs font-bold text-sky-400 hover:text-sky-300 flex items-center gap-1.5 cursor-pointer transition"
          >
            {isHeroTextExpanded ? (
              <>
                <ChevronUp className="w-4 h-4" />
                <span>Weniger anzeigen (Einklappen)</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-4 h-4" />
                <span>Ganzen Antragstext zeigen (Aufklappen)</span>
              </>
            )}
          </button>
        </div>

        {activeAntrag.forderungspunkte && activeAntrag.forderungspunkte.length > 0 && (
          <div className="bg-gradient-to-r from-sky-950/60 via-slate-950 to-emerald-950/50 border border-sky-500/40 rounded-2xl p-4 sm:p-5 shadow-lg">
            <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-sky-300 mb-3 pb-2 border-b border-sky-500/20">
              <Target className="w-4 h-4 sm:w-5 sm:h-5 text-sky-400 shrink-0" />
              <span>
                Daher fordert das Vorarlberger Schüler:innenparlament (
                {activeAntrag.forderungspunkte.length}):
              </span>
            </div>
            <ul className="space-y-2.5">
              {activeAntrag.forderungspunkte.map((fp, idx) => (
                <li key={idx} className="flex items-start gap-3 text-xs sm:text-sm text-slate-100">
                  <span className="flex items-center justify-center w-5 h-5 rounded-full bg-sky-500/20 text-sky-300 font-bold text-xs shrink-0 mt-0.5 border border-sky-500/40">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed font-medium">{fp}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="bg-gradient-to-r from-purple-950/20 via-slate-900 to-indigo-950/20 border-2 border-purple-500/30 rounded-3xl p-4 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-purple-500/20">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-purple-500/20 text-purple-300 border border-purple-500/40 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <span>Nebenanträge zur laufenden Debatte</span>
                <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 text-[11px] font-bold border border-purple-500/30">
                  {visibleSubAntraege.length}
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Direkt hier claimen oder eigenen Zusatzantrag einbringen
              </p>
            </div>
          </div>
        </div>

        {canEditAntraege && !isGuestPreview && (
          <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-sky-950/40 via-slate-950 to-indigo-950/40 border border-sky-500/30">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="w-4 h-4 text-sky-400" />
              <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-sky-300">
                Eigenen Nebenantrag oder Wortmeldung erstellen
              </h4>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  ['AAA', '✏️ ÄA', 'Abänderungsantrag', 'hover:bg-sky-500/20 border-sky-500/40 text-sky-200'],
                  ['EA', '➕ EA', 'Erweiterungsantrag', 'hover:bg-emerald-500/20 border-emerald-500/40 text-emerald-200'],
                  ['SA', '❌ SA', 'Streichungsantrag', 'hover:bg-rose-500/20 border-rose-500/40 text-rose-200'],
                  ['ENDE_DEBATTE', '⏹ Ende der Debatte', 'Debatte beenden', 'hover:bg-purple-500/20 border-purple-500/40 text-purple-200'],
                  ['ENDE_REDNER', '🎙 Ende Redner:innenliste', 'Redeliste schließen', 'hover:bg-cyan-500/20 border-cyan-500/40 text-cyan-200'],
                  ['WM', '🙋 WM', 'Wortmeldung', 'hover:bg-amber-500/20 border-amber-500/40 text-amber-200'],
                ] as const
              ).map(([type, title, desc, colorCls]) => (
                <button
                  key={type}
                  type="button"
                  onClick={() =>
                    onOpenNewAntragWithPreset({
                      defaultType: type,
                      parentAntrag: activeAntrag,
                    })
                  }
                  className={`flex flex-col items-center justify-center p-3 rounded-xl bg-slate-900 border transition text-center cursor-pointer group shadow ${colorCls}`}
                >
                  <span className="text-sm font-black">{title}</span>
                  <span className="text-[10px] text-slate-400 mt-0.5">{desc}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-950/60 p-3">
          <span className="mr-1 text-xs font-semibold text-slate-400">Nebenanträge filtern:</span>
          {(
            ['ALL', 'AAA', 'EA', 'SA', 'ENDE_DEBATTE', 'ENDE_REDNER', 'WM', 'UNCLAIMED'] as const
          ).map((type) => {
            const active = subAntragTypeFilter === type;
            const colors = active
              ? 'bg-sky-500 border-sky-300 text-slate-950 ring-2 ring-sky-300/70 shadow-lg shadow-sky-500/30'
              : type === 'UNCLAIMED'
                ? 'bg-violet-500/10 border-violet-500/30 text-violet-300 hover:bg-violet-500/20'
                : type === 'AAA'
                  ? 'bg-sky-500/10 border-sky-500/30 text-sky-300 hover:bg-sky-500/20'
                  : type === 'EA'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                    : type === 'SA'
                      ? 'bg-rose-500/10 border-rose-500/30 text-rose-300 hover:bg-rose-500/20'
                      : type === 'WM'
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700';
            return (
              <button
                key={type}
                type="button"
                onClick={() => onChangeSubAntragTypeFilter(type)}
                aria-pressed={active}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${colors}`}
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
          <div className="p-5 text-center rounded-2xl bg-slate-950/50 border border-slate-800 text-slate-400 text-xs">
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
