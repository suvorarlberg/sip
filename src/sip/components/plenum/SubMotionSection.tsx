import React, { useEffect, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { ANTRAG_TYPE_CONFIG, AntragType, SipAntrag } from '../../types';
import {
  filterSubMotions,
  matchesFilter,
  nextOpenMotion,
  ownClaimsFirst,
  SubMotionFilter,
} from '../../utils/subMotions';
import { AntragCard, LeaderActions } from '../AntragCard';

const FILTER_LABELS: Record<SubMotionFilter, string> = {
  all: 'Alle',
  open: 'Noch offen',
  mine: 'Meine',
  free: 'Noch frei',
};
const LEADER_FILTERS: SubMotionFilter[] = ['all', 'open', 'free'];
const MEMBER_FILTERS: SubMotionFilter[] = ['all', 'mine', 'free'];
const SUB_TYPES = (Object.keys(ANTRAG_TYPE_CONFIG) as AntragType[]).filter(
  (type) => type !== 'HAUPTANTRAG',
);

interface SubMotionSectionProps {
  motions: SipAntrag[];
  currentUserName: string;
  leader?: LeaderActions;
  canSubmit: boolean;
  onNewMotion: () => void;
  /** Nur Strategieführung, ab zwei Nebenanträgen */
  onSort?: () => void;
  onClaim: (antragId: string) => void;
  onUnclaim: (antragId: string) => void;
  getClosesIn: (motion: SipAntrag) => number | null;
}

export const SubMotionSection: React.FC<SubMotionSectionProps> = ({
  motions,
  currentUserName,
  leader,
  canSubmit,
  onNewMotion,
  onSort,
  onClaim,
  onUnclaim,
  getClosesIn,
}) => {
  const [filter, setFilter] = useState<SubMotionFilter>('all');
  const [type, setType] = useState<AntragType | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  // `jump` zählt mit, damit man auch dann hinspringt, wenn es wieder derselbe Antrag ist
  const [focus, setFocus] = useState<{ id: string; jump: number } | null>(null);

  const filters = leader ? LEADER_FILTERS : MEMBER_FILTERS;
  // Beim Wechsel zwischen den Ansichten gibt es vielleicht den gewählten Filter nicht
  const activeFilter = filters.includes(filter) ? filter : 'all';
  const sorted = leader ? motions : ownClaimsFirst(motions, currentUserName);
  const visible = filterSubMotions(sorted, {
    filter: activeFilter,
    type,
    query,
    userName: currentUserName,
  });
  const next = nextOpenMotion(motions, focus?.id ?? null);

  useEffect(() => {
    if (!focus) return;
    const element = document.getElementById(`antrag-${focus.id}`);
    if (!element) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
  }, [focus]);

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby="sub-motions-title">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="sub-motions-title" className="text-[21px] font-bold">
          Nebenanträge
        </h2>
        <div className="flex flex-wrap gap-2">
          {onSort && <Button onClick={onSort}>Sortieren</Button>}
          {canSubmit && (
            <Button variant={leader ? 'secondary' : 'primary'} onClick={onNewMotion}>
              {leader ? 'Neuer Antrag' : 'Antrag oder WM einreichen'}
            </Button>
          )}
          {leader && (
            <Button
              disabled={!next}
              className="border-fg bg-raised font-semibold"
              onClick={() => {
                if (!next) return;
                setFilter('open');
                setType('ALL');
                setQuery('');
                setFocus((old) => ({ id: next.id, jump: (old?.jump ?? 0) + 1 }));
              }}
            >
              Nächster offener <ArrowDown className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <label className="flex min-w-0 flex-1 basis-64 flex-col gap-1 text-[15px] text-muted">
          Suchen
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Titel, Zeile, Kürzel oder Name"
            className="min-h-12 w-full rounded-lg border border-control bg-panel px-3.5 py-2.5 text-base text-fg placeholder:text-muted"
          />
        </label>
        <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1 text-[15px] text-muted sm:max-w-56">
          Typ
          <select
            value={type}
            onChange={(e) => setType(e.target.value as AntragType | 'ALL')}
            className="min-h-12 w-full rounded-lg border border-control bg-panel px-3.5 py-2.5 text-base text-fg"
          >
            <option value="ALL">Alle Typen</option>
            {SUB_TYPES.map((value) => (
              <option key={value} value={value}>
                {ANTRAG_TYPE_CONFIG[value].shortLabel}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter">
        {filters.map((value) => {
          const isActive = activeFilter === value;
          const count = motions.filter((m) => matchesFilter(m, value, currentUserName)).length;
          return (
            <Button
              key={value}
              aria-pressed={isActive}
              onClick={() => setFilter(value)}
              className={isActive ? 'border-fg bg-raised font-semibold ring-1 ring-fg' : ''}
            >
              {FILTER_LABELS[value]} ({count})
            </Button>
          );
        })}
      </div>

      {visible.map((motion) => (
        <AntragCard
          key={motion.id}
          antrag={motion}
          currentUserName={currentUserName}
          leader={leader}
          onClaim={onClaim}
          onUnclaim={onUnclaim}
          isFocused={Boolean(leader) && focus?.id === motion.id}
          closesIn={getClosesIn(motion)}
        />
      ))}
      {visible.length === 0 && (
        <p className="py-5 text-muted">
          {motions.length === 0
            ? 'Zu diesem Hauptantrag gibt es noch keine Nebenanträge.'
            : 'Dazu gibt es keine Nebenanträge. Ändere die Suche oder die Filter.'}
        </p>
      )}
    </section>
  );
};
