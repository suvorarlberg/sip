import React, { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { SipAntrag } from '../../types';
import { matchesSearch } from '../../utils/subMotions';
import { AntragCard, LeaderActions } from '../AntragCard';

interface MainMotionSectionProps {
  motions: SipAntrag[];
  hasActiveMotion: boolean;
  currentUserName: string;
  leader?: LeaderActions;
  onNewMotion?: () => void;
  onClaim: (antragId: string) => void;
  onUnclaim: (antragId: string) => void;
}

/** Offene Hauptanträge zum Aufrufen, nur für Admin und Strategieführung */
export const MainMotionSection: React.FC<MainMotionSectionProps> = ({
  motions,
  hasActiveMotion,
  currentUserName,
  leader,
  onNewMotion,
  onClaim,
  onUnclaim,
}) => {
  const [query, setQuery] = useState('');
  const visible = motions.filter((motion) => matchesSearch(motion, query));

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-labelledby="main-motions-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="main-motions-title" className="text-[21px] font-bold">
          {hasActiveMotion ? 'Weitere Hauptanträge' : 'Hauptanträge'} ({motions.length})
        </h2>
        {onNewMotion && <Button onClick={onNewMotion}>Neuer Antrag/Wortmeldung</Button>}
      </div>
      <label className="flex flex-col gap-1 text-[15px] text-muted">
        Hauptanträge suchen
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Titel, Text oder Antragsteller:in"
          className="min-h-12 w-full rounded-lg border border-control bg-panel px-3.5 py-2.5 text-base text-fg placeholder:text-muted"
        />
      </label>
      {visible.map((motion) => (
        <AntragCard
          key={motion.id}
          antrag={motion}
          currentUserName={currentUserName}
          leader={leader}
          onClaim={onClaim}
          onUnclaim={onUnclaim}
        />
      ))}
      {visible.length === 0 && (
        <p className="py-3 text-muted">
          {motions.length === 0
            ? 'Keine weiteren offenen Hauptanträge.'
            : 'Dazu gibt es keinen Hauptantrag. Ändere die Suche.'}
        </p>
      )}
    </section>
  );
};
