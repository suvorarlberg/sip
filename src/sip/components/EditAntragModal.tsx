import React, { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Field, fieldClass } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { ANTRAG_TYPE_CONFIG, AntragType, SipAntrag } from '../types';
import { askConfirm } from '../../components/ui/dialogs';

interface EditAntragModalProps {
  antrag: SipAntrag;
  onClose: () => void;
  onSave: (antragId: string, updates: Partial<SipAntrag>) => void;
  onDelete: (antragId: string) => void;
}

export const EditAntragModal: React.FC<EditAntragModalProps> = ({
  antrag,
  onClose,
  onSave,
  onDelete,
}) => {
  const [type, setType] = useState<AntragType>(antrag.type);
  const [title, setTitle] = useState(antrag.title);
  const [lineOrParagraph, setLineOrParagraph] = useState(antrag.lineOrParagraph || '');
  const [content, setContent] = useState(antrag.content);
  const [adminNotes, setAdminNotes] = useState(antrag.adminNotes || '');
  const [status, setStatus] = useState(antrag.status);
  const [claimedBy, setClaimedBy] = useState(antrag.claimedBy || '');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave(antrag.id, {
      type,
      title: title.trim(),
      lineOrParagraph: lineOrParagraph.trim() || undefined,
      content: content.trim(),
      adminNotes: adminNotes.trim() || undefined,
      status,
      // Hauptanträge gehören niemandem
      claimedBy: type === 'HAUPTANTRAG' ? null : claimedBy.trim() || null,
      claimedAt: claimedBy.trim() ? antrag.claimedAt || new Date().toISOString() : null,
    });
    onClose();
  }

  return (
    <Modal
      title="Antrag bearbeiten"
      subtitle={`Eingereicht von ${antrag.author}`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Antragstyp">
            <select
              value={type}
              onChange={(e) => setType(e.target.value as AntragType)}
              className={fieldClass}
            >
              {(Object.keys(ANTRAG_TYPE_CONFIG) as AntragType[]).map((t) => (
                <option key={t} value={t}>
                  {ANTRAG_TYPE_CONFIG[t].shortLabel}: {ANTRAG_TYPE_CONFIG[t].label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Freigabe">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as SipAntrag['status'])}
              className={fieldClass}
            >
              <option value="approved">Freigegeben</option>
              <option value="pending_approval">Wartet auf Freigabe</option>
              <option value="rejected">Nicht freigegeben</option>
              <option value="completed">Abgeschlossen</option>
            </select>
          </Field>
        </div>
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
            rows={6}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className={fieldClass}
          />
        </Field>
        <Field label="Zeile, Absatz oder Paragraf (freiwillig)">
          <input
            type="text"
            value={lineOrParagraph}
            onChange={(e) => setLineOrParagraph(e.target.value)}
            className={fieldClass}
          />
        </Field>
        {type !== 'HAUPTANTRAG' && (
          <Field label="Geclaimt von (leer lassen, wenn noch frei)">
            <input
              type="text"
              value={claimedBy}
              onChange={(e) => setClaimedBy(e.target.value)}
              className={fieldClass}
            />
          </Field>
        )}
        <Field label="Interne Notiz" hint="Nur Admin und Strategieführung sehen sie.">
          <input
            type="text"
            value={adminNotes}
            onChange={(e) => setAdminNotes(e.target.value)}
            className={fieldClass}
          />
        </Field>

        <div className="flex flex-wrap justify-between gap-2">
          <Button
            variant="no"
            onClick={async () => {
              if (
                await askConfirm({
                  message: `„${antrag.title}“ wirklich löschen?`,
                  confirmLabel: 'Löschen',
                  danger: true,
                })
              ) {
                onDelete(antrag.id);
                onClose();
              }
            }}
          >
            Löschen
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onClose}>Abbrechen</Button>
            <Button type="submit" variant="primary">
              Änderungen speichern
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
