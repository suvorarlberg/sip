import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, X } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { SipAntrag } from '../../types';
import { cleanSubMotionTitle } from '../../utils/sipAutoImporter';
import { matchesSearch } from '../../utils/subMotions';
import { MotionText } from '../AntragCard';
import { MotionTypeTag } from '../MotionTypeTag';

type Result = 'ANGENOMMEN' | 'ABGELEHNT';

const ResultLabel: React.FC<{ result?: Result | null; notCalled?: boolean }> = ({
  result,
  notCalled,
}) => {
  if (!result) return notCalled ? <strong className="text-muted">Nicht aufgerufen</strong> : null;
  const isAccepted = result === 'ANGENOMMEN';
  const Icon = isAccepted ? Check : X;
  return (
    <strong
      className={`inline-flex items-center gap-1 ${isAccepted ? 'text-ok' : 'text-no'}`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {isAccepted ? 'Angenommen' : 'Abgelehnt'}
    </strong>
  );
};

/** Ergebnis nachträglich ändern. Das aktuelle Ergebnis lässt sich nicht noch einmal wählen. */
const ResultButtons: React.FC<{
  current?: Result | null;
  onSet: (result: Result) => void;
}> = ({ current, onSet }) => (
  <>
    {current !== 'ANGENOMMEN' && (
      <Button variant="ok" onClick={() => onSet('ANGENOMMEN')}>
        Auf „Angenommen“ ändern
      </Button>
    )}
    {current !== 'ABGELEHNT' && (
      <Button variant="no" onClick={() => onSet('ABGELEHNT')}>
        Auf „Abgelehnt“ ändern
      </Button>
    )}
  </>
);

export interface PastAntragCardProps {
  hauptAntrag: SipAntrag;
  subAntraege: SipAntrag[];
  canEditResults: boolean;
  onSetResult: (antragId: string, result: Result) => void;
  onRestore: (antragId: string) => void;
}

export const PastAntragCard: React.FC<PastAntragCardProps> = ({
  hauptAntrag,
  subAntraege,
  canEditResults,
  onSetResult,
  onRestore,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const detailsId = `past-${hauptAntrag.id}`;

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-72">
          <h3 className="text-[19px] leading-snug font-semibold wrap-anywhere">
            {hauptAntrag.title}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-muted">
            <ResultLabel result={hauptAntrag.plenumResult} />
            <span>Von {hauptAntrag.author}</span>
            <span>Nebenanträge: {subAntraege.length}</span>
          </div>
        </div>
        <Button
          aria-expanded={isExpanded}
          aria-controls={detailsId}
          onClick={() => setIsExpanded(!isExpanded)}
        >
          {isExpanded ? 'Weniger anzeigen' : 'Details anzeigen'}
          {isExpanded ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </Button>
      </div>

      {isExpanded && (
        <div id={detailsId} className="flex flex-col gap-5 border-t border-line pt-4">
          {canEditResults && (
            <div className="flex flex-wrap gap-2">
              <ResultButtons
                current={hauptAntrag.plenumResult}
                onSet={(result) => onSetResult(hauptAntrag.id, result)}
              />
              <Button onClick={() => onRestore(hauptAntrag.id)}>Zurück zu den offenen</Button>
            </div>
          )}

          <MotionText
            text={hauptAntrag.rede || hauptAntrag.text || hauptAntrag.content}
            points={hauptAntrag.forderungspunkte}
          />

          <section className="flex flex-col gap-2">
            <h4 className="text-[17px] font-semibold">Nebenanträge ({subAntraege.length})</h4>
            {subAntraege.length === 0 && (
              <p className="text-muted">Zu diesem Hauptantrag gab es keine Nebenanträge.</p>
            )}
            {subAntraege.map((sub) => (
              <PastSubMotion
                key={sub.id}
                motion={sub}
                canEdit={canEditResults}
                onSetResult={onSetResult}
              />
            ))}
          </section>
        </div>
      )}
    </article>
  );
};

const PastSubMotion: React.FC<{
  motion: SipAntrag;
  canEdit: boolean;
  onSetResult: (antragId: string, result: Result) => void;
}> = ({ motion, canEdit, onSetResult }) => (
  <details className="rounded-lg border border-line bg-page">
    <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-2 p-3">
      <MotionTypeTag type={motion.type} />
      <span className="min-w-0 flex-1 basis-56 font-semibold wrap-anywhere">
        {cleanSubMotionTitle(motion.title)}
      </span>
      <span className="flex flex-wrap items-center gap-x-3 text-[15px] text-muted">
        {motion.claimedBy && <span>{motion.claimedBy}</span>}
        <ResultLabel result={motion.plenumResult} notCalled={motion.notCalled} />
      </span>
    </summary>
    <div className="flex flex-col gap-3 border-t border-line p-3">
      {motion.lineOrParagraph && <p className="text-muted">{motion.lineOrParagraph}</p>}
      <MotionText text={motion.text || motion.content} points={motion.forderungspunkte} />
      {canEdit && motion.type !== 'WM' && (
        <div className="flex flex-wrap gap-2">
          <ResultButtons
            current={motion.plenumResult}
            onSet={(result) => onSetResult(motion.id, result)}
          />
        </div>
      )}
    </div>
  </details>
);

export interface PastMotionsTabProps {
  pastHauptAntraege: SipAntrag[];
  allAntraege: SipAntrag[];
  canEditResults: boolean;
  onSetResult: (antragId: string, result: Result) => void;
  onRestore: (antragId: string) => void;
}

export const PastMotionsTab: React.FC<PastMotionsTabProps> = ({
  pastHauptAntraege,
  allAntraege,
  canEditResults,
  onSetResult,
  onRestore,
}) => {
  const [query, setQuery] = useState('');
  const visible = pastHauptAntraege.filter((motion) => matchesSearch(motion, query));

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[21px] font-bold">Vergangene Anträge ({pastHauptAntraege.length})</h1>
      {pastHauptAntraege.length > 0 && (
        <label className="flex flex-col gap-1 text-[15px] text-muted">
          Suchen
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Titel, Text oder Antragsteller:in"
            className="min-h-12 w-full rounded-lg border border-control bg-panel px-3.5 py-2.5 text-fg placeholder:text-muted"
          />
        </label>
      )}
      {visible.map((hauptAntrag) => (
        <PastAntragCard
          key={hauptAntrag.id}
          hauptAntrag={hauptAntrag}
          subAntraege={allAntraege.filter(
            (a) => a.parentAntragId === hauptAntrag.id && a.type !== 'HAUPTANTRAG',
          )}
          canEditResults={canEditResults}
          onSetResult={onSetResult}
          onRestore={onRestore}
        />
      ))}
      {visible.length === 0 && (
        <p className="text-muted">
          {pastHauptAntraege.length === 0
            ? 'Hier stehen die Hauptanträge, sobald sie abgestimmt und geschlossen sind.'
            : 'Dazu gibt es keinen Antrag. Ändere die Suche.'}
        </p>
      )}
    </div>
  );
};
