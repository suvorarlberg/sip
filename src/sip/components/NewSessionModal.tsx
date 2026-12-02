import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Field, fieldClass, Notice } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { showMessage } from '../../components/ui/dialogs';
import { SipAntrag, SipSession, SipUploadedDocument } from '../types';
import {
  AutoImportProgress,
  AutoImportResult,
  executeAutoSiPImport,
} from '../utils/sipAutoImporter';
import { uploadSipDocument } from '../utils/sipDocumentService';
import { countText, loadPrep, PrepItem, toSessionAntraege } from '../utils/prep';
import { StrategyMatchingReviewTable } from './StrategyMatchingReviewTable';
import { downloadSessionPackage, todayIso } from './ArchiveSessionModal';

/**
 * Berechnet intelligent den Folgetitel für ein Schüler:innenparlament:
 * Standardmäßig 2 SiPs pro Schuljahr. Nach dem 2. SiP 24/25 folgt das 1. SiP 25/26.
 */
export function getNextSipTitle(currentTitle: string): string {
  const match = currentTitle.match(
    /(\d+)\.\s*(?:Schüler:innenparlament\s*\(SiP\)|SiP)?\s*.*?(\d{2,4})\s*[/–-]\s*(\d{2,4})/i,
  );

  if (match) {
    const num = parseInt(match[1], 10);
    const startYearStr = match[2];
    const endYearStr = match[3];

    let startYear = parseInt(startYearStr, 10);
    let endYear = parseInt(endYearStr, 10);
    if (startYear < 100) startYear += 2000;
    if (endYear < 100) endYear += 2000;

    if (num === 1) {
      const displayStart =
        startYearStr.length === 2
          ? (startYear % 100).toString().padStart(2, '0')
          : startYear.toString();
      const displayEnd =
        endYearStr.length === 2 ? (endYear % 100).toString().padStart(2, '0') : endYear.toString();
      return `2. Schüler:innenparlament (SiP) ${displayStart}/${displayEnd}`;
    } else {
      const nextStartYear = startYear + 1;
      const nextEndYear = endYear + 1;
      const displayStart =
        startYearStr.length === 2
          ? (nextStartYear % 100).toString().padStart(2, '0')
          : nextStartYear.toString();
      const displayEnd =
        endYearStr.length === 2
          ? (nextEndYear % 100).toString().padStart(2, '0')
          : nextEndYear.toString();
      return `1. Schüler:innenparlament (SiP) ${displayStart}/${displayEnd}`;
    }
  }

  return `1. Schüler:innenparlament (SiP) 2025/26`;
}

export interface NewSessionOptions {
  id?: string;
  title: string;
  driveFolderUrl: string;
  skipArchive?: boolean;
  antraege?: SipAntrag[];
  strategyNotes?: string;
  uploadedDocuments?: SipUploadedDocument[];
  sessionDate?: string;
}

interface NewSessionModalProps {
  currentSession: SipSession;
  /** Die laufende Sitzung liegt schon im Archiv und muss nicht noch einmal gesichert werden */
  alreadyArchived: boolean;
  onStartNewSession: (options: NewSessionOptions) => Promise<void>;
  onClose: () => void;
  /** Nach dem Start, zum Beispiel um das Archiv neu zu laden */
  onStarted: () => Promise<void>;
}

/** Neue Sitzung mit Unterlagen starten. Die laufende Sitzung kommt vorher ins Archiv. */
export const NewSessionModal: React.FC<NewSessionModalProps> = ({
  currentSession,
  alreadyArchived,
  onStartNewSession,
  onClose,
  onStarted,
}) => {
  const [newSessionDate, setNewSessionDate] = useState('');
  // Die laufende Sitzung kommt zuerst ins Archiv, vorher wird alles heruntergeladen
  const archivesOld =
    !alreadyArchived &&
    (currentSession.antraege.length > 0 || (currentSession.activityLog || []).length > 1);
  const [newSessionTitle, setNewSessionTitle] = useState(() =>
    getNextSipTitle(currentSession.title),
  );
  const newDriveFolderUrl = '';
  const [localAntragsmappeFile, setLocalAntragsmappeFile] = useState<File | null>(null);
  const [localGoFile, setLocalGoFile] = useState<File | null>(null);
  const [localStrategieFiles, setLocalStrategieFiles] = useState<File[]>([]);
  const [localStrategieFolderName, setLocalStrategieFolderName] = useState<string>('');
  const folderInputRef = React.useRef<HTMLInputElement>(null);
  const filesInputRef = React.useRef<HTMLInputElement>(null);

  const [isProcessingFiles, setIsProcessingFiles] = useState(false);
  const [importProgress, setImportProgress] = useState<AutoImportProgress | null>(null);
  const [importResult, setImportResult] = useState<AutoImportResult | null>(null);
  const [pendingHauptantraege, setPendingHauptantraege] = useState<SipAntrag[]>([]);
  const [pendingNebenantraege, setPendingNebenantraege] = useState<SipAntrag[]>([]);
  const [pendingStrategyNotes, setPendingStrategyNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  // „Anträge vorbereiten“: nur sichtbar, wenn man das Recht hat und etwas vorbereitet ist
  const [prepItems, setPrepItems] = useState<PrepItem[]>([]);
  const [usePrep, setUsePrep] = useState(false);
  const prepMains = prepItems.filter((i) => i.kind === 'HAUPTANTRAG').length;

  useEffect(() => {
    loadPrep()
      .then((items) => {
        setPrepItems(items);
        setUsePrep(items.some((i) => i.kind === 'HAUPTANTRAG'));
      })
      .catch(() => setPrepItems([]));
  }, []);

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, []);

  async function handleAnalyzeLocalFiles() {
    if (!localAntragsmappeFile && !localGoFile && localStrategieFiles.length === 0) {
      showMessage('Bitte wähle eine GO, eine Antragsmappe oder Strategie-Dateien aus.', 'no');
      return;
    }

    setIsProcessingFiles(true);
    setImportResult(null);
    try {
      const result = await executeAutoSiPImport({
        antragsmappeFile: localAntragsmappeFile || undefined,
        goFile: localGoFile || undefined,
        files: localStrategieFiles,
        onProgress: (p) => setImportProgress(p),
      });
      setImportResult(result);
      if (result.success) {
        setPendingHauptantraege(result.antraege.filter((a) => a.type === 'HAUPTANTRAG'));
        setPendingNebenantraege(result.antraege.filter((a) => a.type !== 'HAUPTANTRAG'));
        setPendingStrategyNotes(result.strategyNotes || '');
      }
    } catch (err) {
      console.error('Fehler bei der Analyse der lokalen Dateien:', err);
      showMessage(
        `Die Dateien konnten nicht eingelesen werden: ${err instanceof Error ? err.message : String(err)}`,
        'no',
      );
      setImportProgress(null);
    } finally {
      setIsProcessingFiles(false);
    }
  }

  async function handleConfirmNewSession(e: React.FormEvent) {
    e.preventDefault();
    if (!newSessionTitle.trim()) {
      showMessage('Bitte gib einen Namen für die neue Sitzung ein.', 'no');
      return;
    }

    setIsSubmitting(true);
    try {
      if (
        archivesOld &&
        !(await downloadSessionPackage(currentSession, currentSession.sessionDate || todayIso()))
      ) {
        return;
      }
      let finalImportResult = importResult;

      // 1. Falls lokaler Upload aktiv ist und noch nicht manuell analysiert wurde:
      if (
        !usePrep &&
        !finalImportResult &&
        pendingHauptantraege.length === 0 &&
        (localAntragsmappeFile || localGoFile || localStrategieFiles.length > 0)
      ) {
        try {
          setIsProcessingFiles(true);
          finalImportResult = await executeAutoSiPImport({
            antragsmappeFile: localAntragsmappeFile || undefined,
            goFile: localGoFile || undefined,
            files: localStrategieFiles,
            onProgress: (p) => setImportProgress(p),
          });
          setImportResult(finalImportResult);
        } catch (err: any) {
          console.warn('Automatische Analyse der lokalen Dateien fehlgeschlagen:', err);
        } finally {
          setIsProcessingFiles(false);
        }
      }

      const hauptantraege =
        pendingHauptantraege.length > 0
          ? pendingHauptantraege
          : (finalImportResult?.antraege || []).filter((a) => a.type === 'HAUPTANTRAG');
      const nebenantraege =
        pendingNebenantraege.length > 0
          ? pendingNebenantraege
          : (finalImportResult?.antraege || []).filter((a) => a.type !== 'HAUPTANTRAG');

      // Vorbereitete Anträge ersetzen, was aus den Dateien gelesen wurde. Die Dateien selbst werden
      // trotzdem gespeichert, zum Beispiel die GO.
      const finalMotions = usePrep
        ? toSessionAntraege(prepItems)
        : [...hauptantraege, ...nebenantraege];

      const newSessionId = `session_${Date.now()}`;
      const uploadedDocs: SipUploadedDocument[] = [];

      // 3. Dateien in PocketBase sip_documents hochladen
      if (localAntragsmappeFile) {
        try {
          const doc = await uploadSipDocument({
            file: localAntragsmappeFile,
            docType: 'antragsmappe',
            sessionId: newSessionId,
            title: localAntragsmappeFile.name,
          });
          uploadedDocs.push(doc);
        } catch (uploadErr) {
          console.warn('Fehler beim Backend-Upload der Antragsmappe:', uploadErr);
        }
      }

      const goFileToUpload = localGoFile ?? finalImportResult?.localGoFile ?? null;
      if (goFileToUpload) {
        try {
          const doc = await uploadSipDocument({
            file: goFileToUpload,
            docType: 'go',
            sessionId: newSessionId,
            title: goFileToUpload.name,
          });
          uploadedDocs.push(doc);
        } catch (uploadErr) {
          console.error('Fehler beim Backend-Upload der GO-Datei:', uploadErr);
          showMessage(
            'Die GO konnte nicht gespeichert werden. Die Sitzung startet ohne GO. Du kannst sie danach unter „Geschäftsordnung“ hochladen.',
            'no',
          );
        }
      }

      for (const sFile of localStrategieFiles) {
        try {
          const doc = await uploadSipDocument({
            file: sFile,
            docType: 'strategie',
            sessionId: newSessionId,
            title: sFile.name,
          });
          uploadedDocs.push(doc);
        } catch (uploadErr) {
          console.warn(
            'Fehler beim Backend-Upload der Strategiedatei ' + sFile.name + ':',
            uploadErr,
          );
        }
      }

      await onStartNewSession({
        id: newSessionId,
        title: newSessionTitle.trim(),
        driveFolderUrl: newDriveFolderUrl.trim(),
        skipArchive: alreadyArchived,
        antraege: finalMotions,
        strategyNotes: usePrep
          ? ''
          : finalImportResult?.strategyNotes || pendingStrategyNotes || '',
        uploadedDocuments: uploadedDocs,
        sessionDate: newSessionDate || undefined,
      });
      const importedMsg = usePrep
        ? `\n\n${finalMotions.length} vorbereitete Anträge übernommen.`
        : finalImportResult
          ? `\n\n${finalImportResult.message}`
          : '';
      const docMsg =
        uploadedDocs.length > 0
          ? `\n${uploadedDocs.length} Datei(en) sicher im Backend gespeichert.`
          : '';
      onClose();
      await onStarted();
      showMessage(
        `Neue Sitzung „${newSessionTitle.trim()}“ gestartet.\n${
          alreadyArchived
            ? 'Das vorherige SiP war bereits archiviert.'
            : 'Das vorherige SiP wurde im Archiv gesichert.'
        }${importedMsg}${docMsg}`,
        'ok',
      );
    } catch (err) {
      console.error('Fehler beim Starten des neuen SiP:', err);
      const message = err instanceof Error ? err.message : String(err);
      showMessage(`Die Sitzung konnte nicht gestartet werden: ${message}`, 'no');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal
      title="Neue Sitzung starten"
      maxWidth="4xl"
      onClose={() => {
        // Während des Speicherns oder Einlesens nicht schließen
        if (!isSubmitting && !isProcessingFiles) onClose();
      }}
    >
      <form onSubmit={handleConfirmNewSession} className="flex flex-col gap-5">
        <Notice>
          {archivesOld
            ? `„${currentSession.title}“ wird zuerst als ZIP-Datei heruntergeladen (Protokoll, Anträge und Dateien) und im Archiv gespeichert. Danach werden ihre Dateien vom Server gelöscht.`
            : `„${currentSession.title}“ ist schon im Archiv gespeichert oder leer.`}
        </Notice>

        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-72">
            <Field label="Name der neuen Sitzung">
              <input
                type="text"
                required
                value={newSessionTitle}
                onChange={(e) => setNewSessionTitle(e.target.value)}
                className={fieldClass}
              />
            </Field>
          </div>
          <Button
            className="min-h-12"
            title={getNextSipTitle(currentSession.title)}
            onClick={() => setNewSessionTitle(getNextSipTitle(currentSession.title))}
          >
            Vorschlag übernehmen
          </Button>
        </div>

        <div className="max-w-xs">
          <Field label="Datum der neuen Sitzung (freiwillig)">
            <input
              type="date"
              value={newSessionDate}
              onChange={(e) => setNewSessionDate(e.target.value)}
              className={fieldClass}
            />
          </Field>
        </div>

        {prepMains > 0 && (
          <label className="flex items-start gap-3 rounded-lg border border-accent-500 p-3">
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5 shrink-0"
              checked={usePrep}
              onChange={(e) => setUsePrep(e.target.checked)}
            />
            <span className="flex flex-col">
              <span className="font-semibold">Vorbereitete Anträge übernehmen</span>
              <span className="text-[15px] text-muted">
                {countText(prepMains, prepItems.length - prepMains)} aus „Anträge vorbereiten“. Eine
                Antragsmappe unten wird dann nur gespeichert, nicht eingelesen.
              </span>
            </span>
          </label>
        )}

        <section className="flex flex-col gap-3">
          <h3 className="text-[17px] font-semibold">Unterlagen (freiwillig)</h3>
          <UploadRow
            label="Antragsmappe (PDF)"
            selected={localAntragsmappeFile?.name}
            onRemove={() => {
              setLocalAntragsmappeFile(null);
              setImportResult(null);
            }}
          >
            <FileInput
              label="Antragsmappe auswählen"
              accept=".pdf"
              onSelect={(file) => {
                setLocalAntragsmappeFile(file);
                setImportResult(null);
              }}
            />
          </UploadRow>
          <UploadRow
            label="Strategie (Word-Dateien)"
            selected={
              localStrategieFiles.length > 0
                ? `${localStrategieFolderName || 'Strategie'} (${localStrategieFiles.length})`
                : undefined
            }
            onRemove={() => {
              setLocalStrategieFiles([]);
              setLocalStrategieFolderName('');
              setImportResult(null);
            }}
          >
            <input
              ref={folderInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                const wordFiles = files.filter((f) => {
                  const n = f.name.toLowerCase();
                  return (
                    (n.endsWith('.docx') || n.endsWith('.doc')) &&
                    !f.name.startsWith('~$') &&
                    !f.name.startsWith('.')
                  );
                });
                if (wordFiles.length > 0) {
                  setLocalStrategieFiles(wordFiles);
                  const folder = files[0]?.webkitRelativePath?.split('/')[0] || 'Strategie';
                  setLocalStrategieFolderName(folder);
                  setImportResult(null);
                } else if (files.length > 0) {
                  showMessage('Im gewählten Ordner sind keine Word-Dateien.', 'no');
                }
              }}
            />
            <input
              ref={filesInputRef}
              type="file"
              multiple
              accept=".docx,.doc,.txt"
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files || []).filter(
                  (f) => !f.name.startsWith('~$') && !f.name.startsWith('.'),
                );
                if (files.length > 0) {
                  setLocalStrategieFiles(files);
                  setLocalStrategieFolderName(`${files.length} Word-Dateien`);
                  setImportResult(null);
                }
              }}
            />
            <Button onClick={() => folderInputRef.current?.click()}>Ordner auswählen</Button>
            <Button onClick={() => filesInputRef.current?.click()}>Dateien auswählen</Button>
          </UploadRow>
          <UploadRow
            label="Geschäftsordnung (PDF)"
            selected={localGoFile?.name}
            onRemove={() => {
              setLocalGoFile(null);
              setImportResult(null);
            }}
          >
            <FileInput
              label="Geschäftsordnung auswählen"
              accept=".pdf,application/pdf"
              onSelect={(file) => {
                setLocalGoFile(file);
                setImportResult(null);
              }}
            />
          </UploadRow>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-1 basis-64 text-[15px] text-muted">
              Die Dateien werden in deinem Browser eingelesen. Danach kannst du die Zuordnung
              prüfen. Gespeichert werden sie erst, wenn du die Sitzung startest.
            </p>
            <Button
              isLoading={isProcessingFiles}
              disabled={!localAntragsmappeFile && !localGoFile && localStrategieFiles.length === 0}
              onClick={() => void handleAnalyzeLocalFiles()}
            >
              Einlesen und prüfen
            </Button>
          </div>
        </section>

        {isProcessingFiles && importProgress && (
          <div role="status" className="flex flex-col gap-2">
            <p className="wrap-anywhere">{importProgress.statusText}</p>
            <progress
              value={importProgress.percent}
              max={100}
              aria-label="Fortschritt"
              className="w-full"
            />
          </div>
        )}

        {importResult && !isProcessingFiles && !usePrep && (
          <StrategyMatchingReviewTable
            hauptantraege={pendingHauptantraege}
            nebenantraege={pendingNebenantraege}
            onChange={({ hauptantraege: nextH, nebenantraege: nextN, finalMotions }) => {
              setPendingHauptantraege(nextH);
              setPendingNebenantraege(nextN);
              setImportResult((prev) =>
                prev
                  ? {
                      ...prev,
                      hauptantraege: nextH,
                      nebenantraege: nextN,
                      antraege: finalMotions,
                    }
                  : prev,
              );
            }}
          />
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={isSubmitting} onClick={() => onClose()}>
            Abbrechen
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting}>
            {alreadyArchived ? 'Neue Sitzung starten' : 'Archivieren und neue Sitzung starten'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

const UploadRow: React.FC<{
  label: string;
  selected?: string;
  onRemove: () => void;
  children: React.ReactNode;
}> = ({ label, selected, onRemove, children }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-line bg-page p-3">
    <div className="min-w-0 flex-1 basis-60">
      <p className="font-medium">{label}</p>
      <p className="text-[15px] text-muted wrap-anywhere">
        {selected ? `Ausgewählt: ${selected}` : 'Nichts ausgewählt'}
      </p>
    </div>
    <div className="flex flex-wrap gap-2">
      {selected ? <Button onClick={onRemove}>Entfernen</Button> : children}
    </div>
  </div>
);

const FileInput: React.FC<{
  label: string;
  accept: string;
  onSelect: (file: File) => void;
}> = ({ label, accept, onSelect }) => {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onSelect(file);
          e.target.value = '';
        }}
      />
      <Button aria-label={label} onClick={() => ref.current?.click()}>
        Datei auswählen
      </Button>
    </>
  );
};
