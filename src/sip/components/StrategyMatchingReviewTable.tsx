import React, { useState, useMemo } from 'react';
import { ShieldCheck, AlertTriangle, Filter, Link2 } from 'lucide-react';
import { SipAntrag, StrategyMatchConfidence } from '../types';
import { mergeHauptAndNebenantraege } from '../utils/sipAutoImporter';
import { GlassCard, Button, Badge } from '../../components/ui';

export interface StrategyMatchingReviewTableProps {
  hauptantraege: SipAntrag[];
  nebenantraege: SipAntrag[];
  onChange: (updated: { hauptantraege: SipAntrag[]; nebenantraege: SipAntrag[]; finalMotions: SipAntrag[] }) => void;
}

const CONFIDENCE_META: Record<
  StrategyMatchConfidence,
  { label: string; variant: 'emerald' | 'amber' | 'rose' | 'sky'; icon: string }
> = {
  EXACT_NUMBER: { label: '100% Nummer-Match', variant: 'emerald', icon: '🟢' },
  EXACT_TITLE: { label: '100% Titel-Match', variant: 'emerald', icon: '🟢' },
  MANUAL: { label: 'Manuell verknüpft', variant: 'sky', icon: '🔵' },
  HIGH_SIMILARITY: { label: 'Ähnlichkeits-Match (bitte prüfen)', variant: 'amber', icon: '🟡' },
  UNMATCHED: { label: 'Nicht zugeordnet!', variant: 'rose', icon: '🔴' },
};

export const StrategyMatchingReviewTable: React.FC<StrategyMatchingReviewTableProps> = ({
  hauptantraege,
  nebenantraege,
  onChange,
}) => {
  const [reviewFilter, setReviewFilter] = useState<'ALL' | 'NEEDS_ATTENTION'>('ALL');

  const matchingStats = useMemo(() => {
    let exactCount = 0;
    let fuzzyCount = 0;
    let unmatchedCount = 0;

    for (const n of nebenantraege) {
      if (!n.parentAntragId || n.matchConfidence === 'UNMATCHED') {
        unmatchedCount++;
      } else if (n.matchConfidence === 'HIGH_SIMILARITY') {
        fuzzyCount++;
      } else {
        exactCount++;
      }
    }

    return {
      total: nebenantraege.length,
      exactCount,
      fuzzyCount,
      unmatchedCount,
      allResolved: unmatchedCount === 0,
    };
  }, [nebenantraege]);

  const filteredNebenantraege = useMemo(() => {
    if (reviewFilter === 'ALL') return nebenantraege;
    return nebenantraege.filter(
      (n) =>
        !n.parentAntragId ||
        n.matchConfidence === 'UNMATCHED' ||
        n.matchConfidence === 'HIGH_SIMILARITY',
    );
  }, [nebenantraege, reviewFilter]);

  function handleReassignSubMotion(
    subId: string,
    newParentId: string,
    applyToSameSourceGroup: boolean = false,
  ) {
    const targetSub = nebenantraege.find((n) => n.id === subId);
    const groupSourceTitle = targetSub?.targetMotionTitle;
    const groupSourceNum = targetSub?.targetMotionNumber;

    const updatedSubInput = nebenantraege.map((n) => {
      const isDirectTarget = n.id === subId;
      const isSameGroup =
        applyToSameSourceGroup &&
        ((groupSourceTitle && n.targetMotionTitle === groupSourceTitle) ||
          (groupSourceNum !== undefined && n.targetMotionNumber === groupSourceNum));

      if (isDirectTarget || isSameGroup) {
        return {
          ...n,
          parentAntragId: newParentId || undefined,
          matchConfidence: (newParentId ? 'MANUAL' : 'UNMATCHED') as StrategyMatchConfidence,
        };
      }
      return n;
    });

    const merged = mergeHauptAndNebenantraege(hauptantraege, updatedSubInput);
    onChange({
      hauptantraege: merged.hauptantraege,
      nebenantraege: merged.nebenantraege,
      finalMotions: merged.finalMotions,
    });
  }

  return (
    <div className="space-y-3.5">
      <GlassCard
        padding="sm"
        glow={matchingStats.unmatchedCount === 0 ? 'emerald' : 'amber'}
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
              matchingStats.unmatchedCount === 0
                ? 'bg-ok/10 text-ok border border-ok'
                : 'bg-raised text-fg border border-control'
            }`}
          >
            {matchingStats.unmatchedCount === 0 ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <AlertTriangle className="w-5 h-5" />
            )}
          </div>
          <div>
            <h4 className="text-sm font-bold text-fg">
              {matchingStats.unmatchedCount === 0
                ? 'Alle Strategie-Einträge sind eindeutig einem Hauptantrag zugeordnet!'
                : `${matchingStats.unmatchedCount} Strategie-Einträge benötigen deine manuelle Zuordnung`}
            </h4>
            <p className="text-sm text-graphite-400">
              Erkannt: <strong>{hauptantraege.length} Hauptanträge</strong> •{' '}
              <span className="text-ok">{matchingStats.exactCount} exakt</span> •{' '}
              <span className="text-fg">{matchingStats.fuzzyCount} Ähnlichkeit</span> •{' '}
              <span className="text-no">{matchingStats.unmatchedCount} offen</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={reviewFilter === 'ALL' ? 'primary' : 'secondary'}
            onClick={() => setReviewFilter('ALL')}
          >
            Alle ({nebenantraege.length})
          </Button>
          <Button
            type="button"
            variant={reviewFilter === 'NEEDS_ATTENTION' ? 'primary' : 'secondary'}
            leftIcon={<Filter className="w-3.5 h-3.5" />}
            onClick={() => setReviewFilter('NEEDS_ATTENTION')}
          >
            Prüfung nötig ({matchingStats.fuzzyCount + matchingStats.unmatchedCount})
          </Button>
        </div>
      </GlassCard>

      {nebenantraege.length > 0 && (
        <div className="bg-graphite-950/80 border border-graphite-800 rounded-lg overflow-hidden">
          <div className="grid grid-cols-12 gap-3 px-4 py-2.5 bg-graphite-900 border-b border-graphite-800 text-sm font-bold uppercase tracking-wider text-graphite-400">
            <div className="col-span-5">Strategie-Eintrag (aus DOCX)</div>
            <div className="col-span-2">Status</div>
            <div className="col-span-5">Zugeordneter Hauptantrag (aus PDF)</div>
          </div>

          <div className="divide-y divide-graphite-800/70 max-h-[42vh] overflow-y-auto">
            {filteredNebenantraege.length === 0 ? (
              <div className="p-6 text-center text-sm text-graphite-400">
                Keine Einträge in diesem Filter. Alle Zuordnungen sind eindeutig geklärt!
              </div>
            ) : (
              filteredNebenantraege.map((sub) => {
                const conf: StrategyMatchConfidence = !sub.parentAntragId
                  ? 'UNMATCHED'
                  : sub.matchConfidence || 'EXACT_NUMBER';
                const meta = CONFIDENCE_META[conf];

                return (
                  <div
                    key={sub.id}
                    className={`grid grid-cols-1 md:grid-cols-12 gap-3 px-4 py-3 items-center text-sm ${
                      conf === 'UNMATCHED'
                        ? 'bg-no/10'
                        : conf === 'HIGH_SIMILARITY'
                          ? 'bg-raised'
                          : ''
                    }`}
                  >
                    <div className="md:col-span-5 space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge antragType={sub.type} size="xs" />
                        <span className="font-bold text-fg truncate">{sub.title}</span>
                        {sub.claimedBy && (
                          <Badge variant="indigo" size="xs">
                            👤 {sub.claimedBy}
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm text-graphite-400 line-clamp-1">{sub.content}</p>
                      {(sub.targetMotionTitle || sub.targetMotionNumber !== undefined) && (
                        <p className="text-sm text-graphite-500">
                          Quelle DOCX:{' '}
                          {sub.targetMotionNumber ? `#${sub.targetMotionNumber} ` : ''}
                          {sub.targetMotionTitle || ''}
                        </p>
                      )}
                    </div>

                    <div className="md:col-span-2">
                      <Badge variant={meta.variant} size="xs">
                        <span>{meta.icon}</span>
                        <span>{meta.label}</span>
                      </Badge>
                    </div>

                    <div className="md:col-span-5 flex flex-col gap-1.5">
                      <div className="flex items-center gap-2">
                        <Link2 className="w-3.5 h-3.5 text-graphite-400 shrink-0" />
                        <select
                          value={sub.parentAntragId || ''}
                          onChange={(e) => handleReassignSubMotion(sub.id, e.target.value, false)}
                          className={`w-full bg-graphite-900 border rounded-lg px-2.5 py-1.5 text-sm text-fg focus:outline-none ${
                            !sub.parentAntragId
                              ? 'border-no text-no'
                              : 'border-graphite-700 focus:border-accent-500'
                          }`}
                        >
                          <option value="">-- Bitte Hauptantrag wählen --</option>
                          {hauptantraege.map((h, hIdx) => (
                            <option key={h.id} value={h.id}>
                              Antrag {h.targetMotionNumber ?? hIdx + 1}: {h.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      {sub.parentAntragId &&
                        (sub.targetMotionTitle || sub.targetMotionNumber !== undefined) && (
                          <button
                            type="button"
                            onClick={() =>
                              handleReassignSubMotion(sub.id, sub.parentAntragId!, true)
                            }
                            className="text-sm text-fg hover:text-fg text-left pl-5 cursor-pointer"
                          >
                            ↳ Auswahl für alle Einträge aus „
                            {sub.targetMotionTitle || `Antrag ${sub.targetMotionNumber}`}“
                            übernehmen
                          </button>
                        )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
