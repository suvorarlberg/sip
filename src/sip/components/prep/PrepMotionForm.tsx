import React, { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Field, fieldClass, Notice } from '../../../components/ui/Field';
import { emptyDraft, parsePoints, PrepItem, PrepDraft } from '../../utils/prep';

const FORDERT = 'Daher fordert das Vorarlberger Schüler:innenparlament:';

interface PrepMotionFormProps {
  existing?: PrepItem;
  nextOrderIndex: number;
  onCancel: () => void;
  onSave: (draft: PrepDraft) => Promise<void>;
}

/** Hauptantrag manuell einpflegen oder bearbeiten */
export const PrepMotionForm: React.FC<PrepMotionFormProps> = ({
  existing,
  nextOrderIndex,
  onCancel,
  onSave,
}) => {
  const [title, setTitle] = useState(existing?.title ?? '');
  const [author, setAuthor] = useState(existing?.author ?? '');
  const [text, setText] = useState(existing?.text ?? '');
  const [points, setPoints] = useState((existing?.forderungspunkte ?? []).join('\n'));
  const [begruendung, setBegruendung] = useState(existing?.begruendung ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Bitte gib eine Überschrift ein.');
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      await onSave({
        ...(existing ?? emptyDraft('HAUPTANTRAG')),
        id: existing?.id,
        kind: 'HAUPTANTRAG',
        title: title.trim(),
        author: author.trim(),
        text: text.trim(),
        forderungspunkte: parsePoints(points),
        begruendung: begruendung.trim(),
        orderIndex: existing?.orderIndex ?? nextOrderIndex,
      });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="quiet" onClick={onCancel}>
          ← Zurück
        </Button>
        <span className="text-[15px] text-muted">
          {existing ? 'Hauptantrag bearbeiten' : 'Neuer Hauptantrag'}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Überschrift">
          <input
            id="prep-title"
            className={fieldClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={300}
            required
          />
        </Field>
        <Field label="Antragsteller:in">
          <input
            id="prep-author"
            className={fieldClass}
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            maxLength={200}
            placeholder="Name, Schule"
          />
        </Field>
      </div>

      <Field
        label="Antragstext"
        hint="Einfach einfügen. Jede Zeile wird ein Abschnitt, den man später markieren kann."
      >
        <textarea
          id="prep-text"
          className={`${fieldClass} min-h-48`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={30000}
        />
      </Field>

      <div className="flex flex-col gap-2 rounded-lg border border-accent-500 p-3">
        <Field
          label={FORDERT}
          hint="Ein Forderungspunkt pro Zeile. Die Nummern setzt die App, mitkopierte Nummern fallen weg."
        >
          <textarea
            id="prep-points"
            className={`${fieldClass} min-h-32`}
            value={points}
            onChange={(e) => setPoints(e.target.value)}
          />
        </Field>
      </div>

      <details className="rounded-lg border border-line p-3" open={Boolean(begruendung)}>
        <summary className="cursor-pointer text-[15px] text-muted">Begründung (freiwillig)</summary>
        <textarea
          id="prep-begruendung"
          className={`${fieldClass} mt-2 min-h-24`}
          value={begruendung}
          onChange={(e) => setBegruendung(e.target.value)}
          maxLength={10000}
        />
      </details>

      {error && <Notice tone="no">{error}</Notice>}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" isLoading={isSaving}>
          {existing ? 'Speichern' : 'Antrag speichern'}
        </Button>
        <Button variant="quiet" onClick={onCancel} disabled={isSaving}>
          Abbrechen
        </Button>
      </div>
    </form>
  );
};
