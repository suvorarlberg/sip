import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Button } from '../../components/ui/Button';
import { Field, fieldClass, Notice } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import {
  SipArchivedSession,
  SipSession,
  SipAntrag,
  ANTRAG_TYPE_CONFIG,
  SipUploadedDocument,
} from '../types';
import { AppSettings } from '../../types';
import {
  fetchArchivedSessions,
  archiveCurrentSession,
  deleteArchivedSession,
} from '../utils/archiveService';
import { downloadSipProtocol } from '../utils/protocolExporter';
import {
  AutoImportResult,
  AutoImportProgress,
  executeAutoSiPImport,
} from '../utils/sipAutoImporter';
import { uploadSipDocument } from '../utils/sipDocumentService';
import { StrategyMatchingReviewTable } from './StrategyMatchingReviewTable';
import { ArchivedSessionInspectorModal } from './ArchivedSessionInspectorModal';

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

interface SipArchiveViewProps {
  currentSession: SipSession;
  settings: AppSettings;
  currentUserName: string;
  onArchiveAndClearSession?: () => Promise<void>;
  onStartNewSession: (options: {
    id?: string;
    title: string;
    driveFolderUrl: string;
    skipArchive?: boolean;
    antraege?: SipAntrag[];
    strategyNotes?: string;
    uploadedDocuments?: SipUploadedDocument[];
  }) => Promise<void>;
}

export const SipArchiveView: React.FC<SipArchiveViewProps> = ({
  currentSession,
  settings,
  currentUserName,
  onArchiveAndClearSession,
  onStartNewSession,
}) => {
  const [archives, setArchives] = useState<SipArchivedSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [inspectingArchive, setInspectingArchive] = useState<SipArchivedSession | null>(null);
  const [showNewSessionModal, setShowNewSessionModal] = useState(false);
  const [newSessionTitle, setNewSessionTitle] = useState('');
  const [newDriveFolderUrl, setNewDriveFolderUrl] = useState('');
  const [importSourceMode, setImportSourceMode] = useState<'local' | 'drive'>('local');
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

  useEffect(() => {
    if (folderInputRef.current) {
      folderInputRef.current.setAttribute('webkitdirectory', '');
      folderInputRef.current.setAttribute('directory', '');
    }
  }, [showNewSessionModal, importSourceMode]);

  useEffect(() => {
    loadArchives();
  }, [settings]);

  // Prüft, ob das aktuelle SiP bereits archiviert wurde
  const isCurrentSessionAlreadyArchived = useMemo(() => {
    return archives.some(
      (a) =>
        a.sessionTitle === currentSession.title &&
        (currentSession.antraege.length === 0 ||
          a.antraegeCount === currentSession.antraege.length),
    );
  }, [archives, currentSession.title, currentSession.antraege.length]);

  async function loadArchives() {
    setLoading(true);
    try {
      const data = await fetchArchivedSessions(settings);
      setArchives(data);
    } finally {
      setLoading(false);
    }
  }

  async function handleArchiveNow() {
    if (
      !window.confirm(
        `Möchtest du das aktuelle SiP "${currentSession.title}" jetzt ins Archiv übertragen?\n\nAlle Kategorien (Anträge & Wortmeldungen, Vergangene Anträge, Strategie, Drive Unterlagen, Meme-Feed) werden dadurch für das Plenum geleert und sind danach nur noch hier im Archiv einsehbar.`,
      )
    ) {
      return;
    }
    setIsSubmitting(true);
    try {
      if (onArchiveAndClearSession) {
        await onArchiveAndClearSession();
      } else {
        await archiveCurrentSession(currentSession, currentUserName, settings);
      }
      await loadArchives();
      alert(
        'Sitzung erfolgreich im Archiv gesichert und alle Kategorien für die Vorbereitung geleert!',
      );
    } catch (err) {
      console.error('Fehler beim Archivieren:', err);
      alert(
        `Die Sitzung wurde nicht geleert: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDelete(archiveId: string, title: string) {
    if (
      !window.confirm(`Möchtest du das archivierte SiP "${title}" wirklich unwiderruflich löschen?`)
    ) {
      return;
    }
    try {
      const updated = await deleteArchivedSession(archiveId, settings);
      setArchives(updated);
      if (inspectingArchive?.id === archiveId) {
        setInspectingArchive(null);
      }
    } catch (err) {
      console.error('Fehler beim Löschen aus dem Archiv:', err);
      alert(
        `Der Eintrag wurde nicht gelöscht: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async function handleAnalyzeLocalFiles() {
    if (!localAntragsmappeFile && !localGoFile && localStrategieFiles.length === 0) {
      alert('Bitte wähle eine GO-PDF, Antragsmappe oder Strategiedateien aus.');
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
    } catch (err: any) {
      console.error('Fehler bei der Analyse der lokalen Dateien:', err);
      alert('Fehler beim Analysieren der Dateien: ' + (err?.message || err));
      setImportProgress(null);
    } finally {
      setIsProcessingFiles(false);
    }
  }

  async function handleConfirmNewSession(e: React.FormEvent) {
    e.preventDefault();
    if (!newSessionTitle.trim()) {
      alert('Bitte gib einen Namen für das neue SiP ein.');
      return;
    }

    setIsSubmitting(true);
    try {
      let finalImportResult = importResult;

      // 1. Falls lokaler Upload aktiv ist und noch nicht manuell analysiert wurde:
      if (
        importSourceMode === 'local' &&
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

      const finalMotions = [...hauptantraege, ...nebenantraege];
      console.log(
        '[Begründungen]',
        nebenantraege.filter((antrag) => antrag.begruendung?.trim()).length,
        'von',
        nebenantraege.length,
        'Nebenanträgen haben eine Begründung',
      );
      console.log(
        'FINAL MERGE: Hauptanträge:',
        hauptantraege.length,
        'Nebenanträge:',
        nebenantraege.length,
        'Gesamt:',
        finalMotions.length,
      );

      const newSessionId = `session_${Date.now()}`;
      const uploadedDocs: SipUploadedDocument[] = [];

      // 3. Dateien in PocketBase sip_documents hochladen
      if (importSourceMode === 'local') {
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
            alert(
              'Die GO-Datei konnte nicht gespeichert werden. Das SiP wird ohne die GO-Datei gestartet.',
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
      }

      console.log('[SiP-Start]', {
        success: finalImportResult?.success,
        antraege: finalImportResult?.antraege?.length,
        hauptantraege: finalImportResult?.hauptantraege?.length,
        nebenantraege: finalImportResult?.nebenantraege?.length,
        uploadedDocuments: uploadedDocs.length,
      });

      await onStartNewSession({
        id: newSessionId,
        title: newSessionTitle.trim(),
        driveFolderUrl: newDriveFolderUrl.trim(),
        skipArchive: isCurrentSessionAlreadyArchived,
        antraege: finalMotions,
        strategyNotes: finalImportResult?.strategyNotes || pendingStrategyNotes || '',
        uploadedDocuments: uploadedDocs,
      });
      setLocalAntragsmappeFile(null);
      setLocalGoFile(null);
      setLocalStrategieFiles([]);
      setShowNewSessionModal(false);
      setNewSessionTitle('');
      setNewDriveFolderUrl('');
      setLocalStrategieFolderName('');
      const importedMsg = finalImportResult ? `\n\n${finalImportResult.message}` : '';
      const docMsg =
        uploadedDocs.length > 0
          ? `\n${uploadedDocs.length} Datei(en) sicher im Backend gespeichert.`
          : '';
      setImportResult(null);
      setPendingHauptantraege([]);
      setPendingNebenantraege([]);
      setPendingStrategyNotes('');
      setImportProgress(null);
      await loadArchives();
      alert(
        `Neues SiP "${newSessionTitle.trim()}" gestartet!\n${
          isCurrentSessionAlreadyArchived
            ? 'Das vorherige SiP war bereits archiviert.'
            : 'Das vorherige SiP wurde im Archiv gesichert.'
        }${importedMsg}${docMsg}`,
      );
    } catch (err) {
      console.error('Fehler beim Starten des neuen SiP:', err);
      const message = err instanceof Error ? err.message : String(err);
      alert(`Das SiP konnte nicht gestartet werden: ${message}`);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[21px] font-bold">Archiv ({archives.length})</h1>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void loadArchives()}>Aktualisieren</Button>
          <Button disabled={isSubmitting} onClick={() => void handleArchiveNow()}>
            Sitzung archivieren
          </Button>
          <Button
            variant="primary"
            disabled={isSubmitting}
            onClick={() => {
              setNewSessionTitle(getNextSipTitle(currentSession.title));
              setNewDriveFolderUrl('');
              setShowNewSessionModal(true);
            }}
          >
            Neue Sitzung
          </Button>
        </div>
      </div>

      {loading ? (
        <p className="text-muted">Das Archiv wird geladen …</p>
      ) : archives.length === 0 ? (
        <p className="text-muted">Noch keine archivierten Sitzungen.</p>
      ) : (
        <ul className="rounded-lg border border-line bg-panel">
          {archives.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 border-b border-line px-4 py-3 last:border-b-0"
            >
              <div className="min-w-0 flex-1 basis-72">
                <p className="text-[17px] font-semibold wrap-anywhere">{item.sessionTitle}</p>
                <p className="text-[15px] text-muted">
                  {new Date(item.archivedAt).toLocaleDateString('de-AT')}, von {item.archivedBy}.
                  Anträge: {item.antraegeCount}, Protokolleinträge: {item.activityCount}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setInspectingArchive(item)}>Anschauen</Button>
                <Button onClick={() => downloadSipProtocol(item.sessionData)}>Protokoll</Button>
                <Button variant="no" onClick={() => void handleDelete(item.id, item.sessionTitle)}>
                  Löschen
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {showNewSessionModal && (
        <Modal
          title="Neue Sitzung starten"
          maxWidth="4xl"
          onClose={() => {
            // Während des Speicherns oder Einlesens nicht schließen
            if (!isSubmitting && !isProcessingFiles) setShowNewSessionModal(false);
          }}
        >
          <form onSubmit={handleConfirmNewSession} className="flex flex-col gap-5">
            <Notice>
              {isCurrentSessionAlreadyArchived
                ? `„${currentSession.title}“ ist schon im Archiv gespeichert.`
                : `„${currentSession.title}“ wird zuerst mit allen Claims, Anträgen und dem Protokoll im Archiv gespeichert.`}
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

            {importSourceMode === 'local' && (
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
                        const folder =
                          files[0]?.webkitRelativePath?.split('/')[0] || 'Strategie';
                        setLocalStrategieFolderName(folder);
                        setImportResult(null);
                      } else if (files.length > 0) {
                        alert('Keine .docx Word-Dateien im gewählten Ordner gefunden.');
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
                    disabled={
                      !localAntragsmappeFile && !localGoFile && localStrategieFiles.length === 0
                    }
                    onClick={() => void handleAnalyzeLocalFiles()}
                  >
                    Einlesen und prüfen
                  </Button>
                </div>
              </section>
            )}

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

            {importResult && !isProcessingFiles && (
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
              <Button disabled={isSubmitting} onClick={() => setShowNewSessionModal(false)}>
                Abbrechen
              </Button>
              <Button type="submit" variant="primary" isLoading={isSubmitting}>
                {isCurrentSessionAlreadyArchived
                  ? 'Neue Sitzung starten'
                  : 'Archivieren und neue Sitzung starten'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      <ArchivedSessionInspectorModal
        archive={inspectingArchive}
        onClose={() => setInspectingArchive(null)}
      />
    </div>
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
