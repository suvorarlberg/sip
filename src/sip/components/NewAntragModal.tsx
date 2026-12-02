import React, { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Field, fieldClass, Notice } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import type { MemberAccount } from '../../types';
import { ANTRAG_TYPE_CONFIG, AntragType, SipAntrag } from '../types';
import { AssigneeOptions } from './AssignPicker';

interface NewAntragModalProps {
  currentUserName: string;
  isStrategieLeader: boolean;
  /** Gäste dürfen keine Hauptanträge einreichen */
  canSubmitMainMotion: boolean;
  parentAntrag?: SipAntrag | null;
  assignees: MemberAccount[];
  defaultType?: AntragType;
  onClose: () => void;
  onSubmit: (antrag: Omit<SipAntrag, 'id' | 'isPreFab' | 'status' | 'createdAt'>) => Promise<void>;
}

const TITLE_STARTS: Partial<Record<AntragType, string>> = {
  AAA: 'ÄA zu',
  EA: 'EA zu',
  SA: 'SA zu',
  WM: 'Wortmeldung zu',
  DIREKTE_FRAGE: 'Direkte Frage zu',
};

function suggestTitle(type: AntragType, parentAntrag?: SipAntrag | null): string {
  return parentAntrag ? `${TITLE_STARTS[type] ?? 'Antrag zu'} ${parentAntrag.title}` : '';
}

export const NewAntragModal: React.FC<NewAntragModalProps> = ({
  currentUserName,
  isStrategieLeader,
  canSubmitMainMotion,
  parentAntrag,
  assignees,
  defaultType = 'AAA',
  onClose,
  onSubmit,
}) => {
  const [type, setType] = useState<AntragType>(defaultType);
  const [title, setTitle] = useState(suggestTitle(defaultType, parentAntrag));
  const [lineOrParagraph, setLineOrParagraph] = useState(parentAntrag?.lineOrParagraph || '');
  const [content, setContent] = useState('');
  const [claimedBy, setClaimedBy] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSaving) return;
    if (!title.trim() || !content.trim()) {
      setErrorMsg('Bitte gib einen Titel und den genauen Antragstext ein.');
      return;
    }

    setErrorMsg(null);
    setIsSaving(true);
    try {
      await onSubmit({
        type,
        title: title.trim(),
        lineOrParagraph: lineOrParagraph.trim() || undefined,
        content: content.trim(),
        author: currentUserName,
        isActive: false,
        parentAntragId: parentAntrag?.id,
        ...(isStrategieLeader
          ? { claimedBy: type === 'HAUPTANTRAG' ? null : claimedBy.trim() || null }
          : {}),
      });
    } catch (err: any) {
      // Fenster offen lassen, damit der Text nicht verloren geht
      setErrorMsg(err?.message || 'Der Antrag konnte nicht eingereicht werden.');
      setIsSaving(false);
      return;
    }
    onClose();
  }

  const types = (Object.keys(ANTRAG_TYPE_CONFIG) as AntragType[]).filter(
    (t) => t !== 'HAUPTANTRAG' || (!parentAntrag && canSubmitMainMotion),
  );

  return (
    <Modal
      title="Neuer Antrag"
      subtitle={parentAntrag ? `Zu: ${parentAntrag.title}` : undefined}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-[15px] text-muted">Antragstyp</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {types.map((t) => {
              const isSelected = type === t;
              return (
                <Button
                  key={t}
                  aria-pressed={isSelected}
                  title={ANTRAG_TYPE_CONFIG[t].label}
                  onClick={() => {
                    // Vorschlag anpassen, aber nie einen selbst geschriebenen Titel
                    if (title === suggestTitle(type, parentAntrag)) {
                      setTitle(suggestTitle(t, parentAntrag));
                    }
                    setType(t);
                  }}
                  className={isSelected ? 'border-fg bg-raised font-semibold ring-1 ring-fg' : ''}
                >
                  {ANTRAG_TYPE_CONFIG[t].shortLabel}
                </Button>
              );
            })}
          </div>
          <p className="text-[15px] text-muted">{ANTRAG_TYPE_CONFIG[type].label}</p>
        </fieldset>

        <Field label="Titel">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={fieldClass}
          />
        </Field>
        <Field label="Text">
          <textarea
            required
            rows={5}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Was soll geändert, ergänzt oder gestrichen werden, und warum?"
            className={fieldClass}
          />
        </Field>
        <Field label="Zeile, Absatz oder Paragraf (freiwillig)">
          <input
            type="text"
            value={lineOrParagraph}
            onChange={(e) => setLineOrParagraph(e.target.value)}
            placeholder="zum Beispiel Zeile 45 bis 48"
            className={fieldClass}
          />
        </Field>
        {isStrategieLeader && type !== 'HAUPTANTRAG' && (
          <Field label="Zuweisen an (freiwillig)">
            <select
              value={claimedBy}
              onChange={(e) => setClaimedBy(e.target.value)}
              className={fieldClass}
            >
              <option value="">Niemand</option>
              <AssigneeOptions people={assignees} />
            </select>
          </Field>
        )}

        <p className="text-[15px] text-muted">
          {isStrategieLeader
            ? 'Der Antrag wird sofort freigegeben.'
            : 'Die Strategieführung prüft den Antrag. Erst nach der Freigabe sehen ihn alle.'}
        </p>
        {errorMsg && <Notice tone="no">{errorMsg}</Notice>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onClose}>Abbrechen</Button>
          <Button type="submit" variant="primary" isLoading={isSaving}>
            {isSaving
              ? 'Wird gespeichert …'
              : isStrategieLeader
                ? 'Antrag speichern'
                : 'Einreichen'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
