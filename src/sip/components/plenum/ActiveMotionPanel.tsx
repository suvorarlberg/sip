import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, X } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { SipAntrag } from '../../types';
import { MotionText } from '../AntragCard';

interface ActiveMotionPanelProps {
  motion: SipAntrag;
  /** Nur Strategieführung */
  leader?: {
    openCount: number;
    onDecide: (antragId: string, result: 'ANGENOMMEN' | 'ABGELEHNT') => void;
    onUndo: (antragId: string) => void;
    onClose: () => void;
  };
  /** Sekunden, bis der Antrag nach „Schließen“ verschwindet */
  closesIn: number | null;
}

export const ActiveMotionPanel: React.FC<ActiveMotionPanelProps> = ({
  motion,
  leader,
  closesIn,
}) => {
  const [showText, setShowText] = useState(false);
  const isAccepted = motion.plenumResult === 'ANGENOMMEN';

  return (
    <section
      id={`antrag-${motion.id}`}
      aria-labelledby="active-motion-title"
      className="flex scroll-my-24 flex-col gap-3 rounded-lg border border-line bg-panel p-4 sm:p-[18px]"
    >
      <p className="flex items-center gap-2 text-[15px] text-muted">
        <span
          aria-hidden="true"
          className="h-2.5 w-2.5 shrink-0 rounded-full border border-control bg-accent-500"
        />
        Gerade aufgerufen
      </p>
      <h1
        id="active-motion-title"
        className="text-[23px] leading-tight font-bold text-balance wrap-anywhere"
      >
        {motion.title}
      </h1>
      <p className="text-muted">Hauptantrag von {motion.author}</p>

      <Button
        aria-expanded={showText}
        aria-controls="active-motion-text"
        onClick={() => setShowText(!showText)}
      >
        {showText ? 'Antragstext schließen' : 'Antragstext anzeigen'}
        {showText ? (
          <ChevronUp className="h-4 w-4" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        )}
      </Button>
      {showText && (
        <div id="active-motion-text">
          <MotionText
            text={motion.rede || motion.text || motion.content}
            points={motion.forderungspunkte}
          />
        </div>
      )}

      {motion.plenumResult && (
        <p
          role="status"
          className={`flex items-center gap-2 text-lg font-bold ${isAccepted ? 'text-ok' : 'text-no'}`}
        >
          {isAccepted ? (
            <Check className="h-5 w-5" aria-hidden="true" />
          ) : (
            <X className="h-5 w-5" aria-hidden="true" />
          )}
          {isAccepted ? 'Angenommen' : 'Abgelehnt'}
        </p>
      )}

      {leader && (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          {!motion.plenumResult ? (
            <>
              <p className="text-[15px] text-muted">
                {leader.openCount === 0
                  ? 'Alle Nebenanträge sind erledigt. Jetzt kann abgestimmt werden.'
                  : leader.openCount === 1
                    ? 'Zuerst muss noch 1 Nebenantrag erledigt werden.'
                    : `Zuerst müssen noch ${leader.openCount} Nebenanträge erledigt werden.`}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="ok"
                  className="min-h-12 flex-1"
                  disabled={leader.openCount > 0}
                  onClick={() => leader.onDecide(motion.id, 'ANGENOMMEN')}
                >
                  <Check className="h-4 w-4" aria-hidden="true" /> Angenommen
                </Button>
                <Button
                  variant="no"
                  className="min-h-12 flex-1"
                  disabled={leader.openCount > 0}
                  onClick={() => leader.onDecide(motion.id, 'ABGELEHNT')}
                >
                  <X className="h-4 w-4" aria-hidden="true" /> Abgelehnt
                </Button>
              </div>
            </>
          ) : closesIn === null ? (
            <div className="flex flex-wrap gap-2">
              <Button className="flex-1" onClick={() => leader.onUndo(motion.id)}>
                Rückgängig
              </Button>
              <Button className="flex-1" onClick={leader.onClose}>
                Schließen
              </Button>
            </div>
          ) : (
            <p className="text-[15px] text-muted">Schließt in {closesIn} s …</p>
          )}
        </div>
      )}
    </section>
  );
};
