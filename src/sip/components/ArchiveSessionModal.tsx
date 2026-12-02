import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Field, fieldClass, Notice } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { askConfirm, showMessage } from '../../components/ui/dialogs';
import { SipSession } from '../types';
import { buildSessionPackage, saveBlob, withFullLog } from '../utils/export/sessionExport';

export function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Lädt alles zur Sitzung als ZIP herunter: Protokoll (offiziell und intern), Anträge als Word und die
 * hochgeladenen Dateien. Gibt false zurück, wenn es nicht weitergehen soll.
 */
export async function downloadSessionPackage(
  session: SipSession,
  sessionDate: string,
): Promise<boolean> {
  const full = await withFullLog({ ...session, sessionDate });
  const result = await buildSessionPackage(full, sessionDate, true);
  saveBlob(result.blob, result.fileName);
  if (result.missing.length === 0) return true;
  return askConfirm({
    title: 'Nicht alle Dateien geladen',
    message: `Diese Dateien fehlen im Download: ${result.missing.join(', ')}. Beim Archivieren werden sie am Server gelöscht. Trotzdem weitermachen?`,
    confirmLabel: 'Trotzdem archivieren',
    danger: true,
  });
}

interface ArchiveSessionModalProps {
  session: SipSession;
  onArchive: (sessionDate: string) => Promise<void>;
  onClose: () => void;
}

/** Archivieren: zuerst alles herunterladen, dann archivieren. Danach löscht der Server die Dateien. */
export const ArchiveSessionModal: React.FC<ArchiveSessionModalProps> = ({
  session,
  onArchive,
  onClose,
}) => {
  const [sessionDate, setSessionDate] = useState(session.sessionDate || todayIso());
  const [busy, setBusy] = useState<'download' | 'archive' | null>(null);

  async function run(archive: boolean) {
    setBusy(archive ? 'archive' : 'download');
    try {
      const go = await downloadSessionPackage(session, sessionDate);
      if (!archive) return;
      if (!go) return;
      await onArchive(sessionDate);
      onClose();
    } catch (err) {
      console.error('Archivieren fehlgeschlagen:', err);
      showMessage(
        `Das hat nicht geklappt: ${err instanceof Error ? err.message : String(err)}`,
        'no',
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal
      title="Sitzung archivieren"
      subtitle={session.title}
      maxWidth="xl"
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={
        <>
          <Button variant="quiet" disabled={Boolean(busy)} onClick={onClose}>
            Abbrechen
          </Button>
          <Button disabled={Boolean(busy)} onClick={() => void run(false)}>
            {busy === 'download' ? 'Wird erstellt …' : 'Nur herunterladen'}
          </Button>
          <Button variant="primary" disabled={Boolean(busy)} onClick={() => void run(true)}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {busy === 'archive' ? 'Wird archiviert …' : 'Herunterladen und archivieren'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Datum der Sitzung">
          <input
            type="date"
            required
            value={sessionDate}
            onChange={(e) => setSessionDate(e.target.value)}
            className={fieldClass}
          />
        </Field>
        <div className="flex flex-col gap-2">
          <p className="font-semibold">Im Download (ZIP-Datei):</p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[15px]">
            <li>Protokoll als Word-Datei, mit Ergebnissen, Anträgen und Begründungen</li>
            <li>
              Internes Protokoll als Word-Datei, zusätzlich mit Reden, Strategie und dem ganzen
              Ablauf
            </li>
            <li>Jeder Antrag als eigene Word-Datei, mit seinem Titel als Dateiname</li>
            <li>Die hochgeladenen Dateien, zum Beispiel Antragsmappe und Strategie</li>
          </ul>
        </div>
        <Notice>
          Nach dem Archivieren werden die Dateien dieser Sitzung vom Server gelöscht. Die
          Geschäftsordnung bleibt für die nächste Sitzung. Im Archiv bleiben Anträge, Ergebnisse und
          Ablauf, die Word-Dateien kannst du dort jederzeit wieder herunterladen.
        </Notice>
      </div>
    </Modal>
  );
};
