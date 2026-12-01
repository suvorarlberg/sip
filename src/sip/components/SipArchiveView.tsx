import React, { useState, useEffect, useMemo } from 'react';
import {
  Archive,
  Calendar,
  Download,
  Trash2,
  Eye,
  PlusCircle,
  FileText,
  Clock,
  CheckCircle2,
  X,
  AlertTriangle,
  Play,
  FolderOpen,
  Sparkles,
  Check,
  Upload,
  HardDrive,
  FileUp,
} from 'lucide-react';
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
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-panel border border-line rounded-lg p-5 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="p-2 rounded-lg bg-raised text-fg border border-control">
                <Archive className="w-5 h-5" />
              </span>
              <span className="text-sm font-bold uppercase tracking-wider text-fg">
                Geschützter Bereich • Nur Strategieführung & Admin
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-fg">
              SiP Sitzungs-Archiv & Protokolle
            </h2>
            <p className="text-sm text-graphite-300 mt-1 max-w-2xl leading-relaxed">
              Hier werden vergangene Schüler:innenparlamente sicher gespeichert. Du kannst
              historische Anträge und Wortmeldungen einsehen oder das lückenlose Audit-Protokoll
              (wer hat wann was eingereicht/geändert) exportieren.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleArchiveNow}
              disabled={isSubmitting}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-graphite-800 hover:bg-graphite-700 text-fg border border-control font-bold text-sm transition cursor-pointer shadow"
              title="Sichert den aktuellen Stand der laufenden Sitzung im Archiv"
            >
              <Archive className="w-4 h-4" />
              <span>Aktuelles SiP archivieren</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setNewSessionTitle(getNextSipTitle(currentSession.title));
                setNewDriveFolderUrl('');
                setShowNewSessionModal(true);
              }}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-accent-500 hover:bg-accent-400 text-on-accent font-bold text-sm transition cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Neues SiP starten...</span>
            </button>
          </div>
        </div>
      </div>

      {/* Archive List */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-graphite-200 uppercase tracking-wider">
            Gespeicherte Sitzungen ({archives.length})
          </h3>
          <button
            type="button"
            onClick={loadArchives}
            className="text-sm text-fg hover:text-fg font-semibold"
          >
            Aktualisieren
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-graphite-400 text-sm bg-graphite-900 rounded-lg border border-graphite-800">
            Lade Archiv...
          </div>
        ) : archives.length === 0 ? (
          <div className="p-10 text-center bg-graphite-900/60 rounded-lg border border-graphite-800 text-graphite-400">
            <Archive className="w-10 h-10 mx-auto text-graphite-600 mb-2" />
            <h4 className="font-bold text-graphite-200">Noch keine archivierten SiPs vorhanden</h4>
            <p className="text-sm text-graphite-500 mt-1 max-w-md mx-auto">
              Klicke oben auf <strong>„Aktuelles SiP archivieren“</strong> oder starte ein neues
              SiP, um den bisherigen Verlauf hier dauerhaft zu sichern.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {archives.map((item) => (
              <div
                key={item.id}
                className="bg-graphite-900/90 border border-graphite-800 hover:border-graphite-700 rounded-lg p-5 flex flex-col justify-between gap-4 transition"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-raised text-fg border border-control text-sm font-bold">
                      <Calendar className="w-3 h-3" />
                      {new Date(item.archivedAt).toLocaleDateString('de-AT', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                      })}
                    </span>
                    <span className="text-sm text-graphite-500">
                      Archiviert von: {item.archivedBy}
                    </span>
                  </div>

                  <h4 className="text-base sm:text-lg font-bold text-fg mb-2 leading-snug">
                    {item.sessionTitle}
                  </h4>

                  <div className="flex flex-wrap items-center gap-3 text-sm text-graphite-400">
                    <span>📋 {item.antraegeCount} Anträge</span>
                    <span>⏱️ {item.activityCount} Protokoll-Einträge</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-graphite-800">
                  <button
                    type="button"
                    onClick={() => setInspectingArchive(item)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-graphite-800 hover:bg-graphite-700 text-graphite-200 text-sm font-bold transition cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-fg" />
                    <span>Anschauen</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => downloadSipProtocol(item.sessionData)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-raised hover:bg-raised border border-control text-fg text-sm font-bold transition cursor-pointer"
                    title="Vollständiges Protokoll dieses SiPs als Textdatei exportieren"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Protokoll</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(item.id, item.sessionTitle)}
                    className="p-2 rounded-lg bg-graphite-800 hover:bg-no/10 text-graphite-400 hover:text-no transition cursor-pointer"
                    title="Archivierten Eintrag löschen"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal: Neues SiP starten */}
      {showNewSessionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-graphite-950/85 backdrop-blur-md animate-in fade-in overflow-y-auto">
          <div className="relative w-full max-w-2xl bg-graphite-900 border-2 border-control rounded-lg p-5 sm:p-7 text-fg my-auto max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 mb-3 pb-3 border-b border-graphite-800 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-lg bg-raised text-fg border border-control flex items-center justify-center shrink-0">
                  <PlusCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-lg text-fg">Neues SiP starten</h3>
                  <span className="text-sm text-fg font-semibold">
                    {isCurrentSessionAlreadyArchived
                      ? 'Vorheriges SiP ist bereits archiviert'
                      : 'Vorheriges SiP wird automatisch archiviert'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNewSessionModal(false)}
                className="p-1.5 rounded-lg text-graphite-400 hover:text-fg hover:bg-graphite-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleConfirmNewSession}
              className="flex-1 flex flex-col min-h-0 overflow-hidden"
            >
              <div className="flex-1 overflow-y-auto pr-1 sm:pr-2 space-y-4">
                {isCurrentSessionAlreadyArchived ? (
                  <div className="p-3.5 rounded-lg bg-ok/10 border border-ok text-sm text-ok flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-ok shrink-0 mt-0.5" />
                    <span>
                      Das bisherige SiP <strong>„{currentSession.title}“</strong> wurde bereits
                      gesichert. Es ist keine neuerliche Archivierung erforderlich.
                    </span>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-lg bg-raised border border-control text-sm text-fg flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-fg shrink-0 mt-0.5" />
                    <span>
                      Das derzeitige SiP <strong>„{currentSession.title}“</strong> wird mit allen
                      Claims, eingereichten Anträgen und Protokolleinträgen automatisch im Archiv
                      gesichert.
                    </span>
                  </div>
                )}

                {/* Titel des neuen SiP */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-sm font-bold text-graphite-300 uppercase tracking-wider">
                      Name des neuen SiP:
                    </label>
                    <span className="text-sm text-fg font-medium">
                      (Standard: 2 SiPs pro Schuljahr)
                    </span>
                  </div>
                  <input
                    type="text"
                    required
                    value={newSessionTitle}
                    onChange={(e) => setNewSessionTitle(e.target.value)}
                    placeholder="z.B. 1. Schüler:innenparlament (SiP) 2025/26"
                    className="w-full px-4 py-2.5 rounded-lg bg-graphite-950 border border-graphite-800 text-fg placeholder-graphite-500 text-sm focus:outline-none focus:border-control"
                  />
                  <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                    <span className="text-sm text-graphite-400">Vorschlag:</span>
                    <button
                      type="button"
                      onClick={() => setNewSessionTitle(getNextSipTitle(currentSession.title))}
                      className="px-2.5 py-0.5 rounded-lg bg-graphite-800 hover:bg-graphite-700 text-fg text-sm font-bold transition cursor-pointer border border-graphite-700"
                    >
                      {getNextSipTitle(currentSession.title)}
                    </button>
                  </div>
                </div>

                {/* Import-Modus Auswahl: Lokaler Upload vs Google Drive */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="block text-sm font-bold text-graphite-300 uppercase tracking-wider">
                      Antragsmappe & Strategie importieren:
                    </label>
                    <div className="flex rounded-lg bg-graphite-950 p-1 border border-graphite-800">
                      <button
                        type="button"
                        onClick={() => {
                          setImportSourceMode('local');
                          setImportResult(null);
                          setPendingHauptantraege([]);
                          setPendingNebenantraege([]);
                        }}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-bold transition cursor-pointer ${
                          importSourceMode === 'local'
                            ? 'bg-accent-500 text-graphite-950'
                            : 'text-graphite-400 hover:text-fg'
                        }`}
                      >
                        <HardDrive className="w-3.5 h-3.5" />
                        <span>Lokaler Upload</span>
                      </button>
                    </div>
                  </div>

                  {/* 1. LOKALER UPLOAD */}
                  {importSourceMode === 'local' && (
                    <div className="p-4 rounded-lg bg-page border border-line space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <HardDrive className="w-4 h-4 text-fg" />
                          <span className="text-sm font-bold uppercase tracking-wider text-fg">
                            Direkter Datei-Upload vom Computer (im Backend gespeichert)
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        {/* Box 1: Antragsmappe PDF */}
                        <div className="p-3.5 rounded-lg bg-graphite-900/90 border border-graphite-800 flex flex-col justify-between gap-2.5">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-sm font-bold text-fg flex items-center gap-1.5">
                                <FileText className="w-4 h-4 text-fg" />
                                <span>1. SiP Antragsmappe (.pdf)</span>
                              </span>
                              {localAntragsmappeFile && (
                                <span className="text-sm bg-ok/10 text-ok border border-ok px-2 py-0.5 rounded-md font-bold">
                                  Bereit
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-graphite-400 leading-relaxed">
                              Offizielle Antragsmappe als PDF. Die Geschäftsordnung (GO) am Ende
                              wird automatisch ignoriert.
                            </p>
                          </div>

                          {localAntragsmappeFile ? (
                            <div className="p-2.5 rounded-lg bg-graphite-950 border border-ok flex items-center justify-between gap-2">
                              <div className="truncate min-w-0">
                                <span className="text-sm font-bold text-ok block truncate">
                                  📄 {localAntragsmappeFile.name}
                                </span>
                                <span className="text-sm text-graphite-400">
                                  {(localAntragsmappeFile.size / 1024 / 1024).toFixed(2)} MB
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setLocalAntragsmappeFile(null);
                                  setImportResult(null);
                                }}
                                className="p-1 rounded-lg text-graphite-400 hover:text-no hover:bg-graphite-900 cursor-pointer"
                                title="Datei entfernen"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <label className="flex flex-col items-center justify-center border border-dashed border-control hover:border-accent-400 bg-graphite-950/70 hover:bg-graphite-950 rounded-lg p-3 cursor-pointer transition group">
                              <FileUp className="w-5 h-5 text-fg mb-1 group-hover:scale-110 transition-transform" />
                              <span className="text-sm font-bold text-graphite-200">
                                Antragsmappe auswählen
                              </span>
                              <span className="text-sm text-graphite-400">
                                Klicken zum Durchsuchen (.pdf)
                              </span>
                              <input
                                type="file"
                                accept=".pdf"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) {
                                    setLocalAntragsmappeFile(file);
                                    setImportResult(null);
                                  }
                                }}
                              />
                            </label>
                          )}
                        </div>

                        {/* Box 2: Strategieordner DOCX */}
                        <div className="p-3.5 rounded-lg bg-graphite-900/90 border border-graphite-800 flex flex-col justify-between gap-2.5">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-sm font-bold text-fg flex items-center gap-1.5">
                                <FolderOpen className="w-4 h-4 text-fg" />
                                <span>2. Strategieordner (.docx)</span>
                              </span>
                              {localStrategieFiles.length > 0 && (
                                <span className="text-sm bg-raised text-fg border border-control px-2 py-0.5 rounded-md font-bold">
                                  {localStrategieFiles.length} Datei(en)
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-graphite-400 leading-relaxed">
                              Wähle den Ordner „Strategie“ als Ganzes oder markiere mehrere
                              Word-Dateien.
                            </p>
                          </div>

                          {localStrategieFiles.length > 0 ? (
                            <div className="p-2.5 rounded-lg bg-graphite-950 border border-control flex items-center justify-between gap-2">
                              <div className="truncate min-w-0">
                                <span className="text-sm font-bold text-fg block truncate">
                                  📁 {localStrategieFolderName || 'Strategieordner'}
                                </span>
                                <span className="text-sm text-graphite-400">
                                  {localStrategieFiles.length} Word-Dateien erkannt
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setLocalStrategieFiles([]);
                                  setLocalStrategieFolderName('');
                                  setImportResult(null);
                                }}
                                className="p-1 rounded-lg text-graphite-400 hover:text-no hover:bg-graphite-900 cursor-pointer"
                                title="Dateien entfernen"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex gap-2">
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

                              <button
                                type="button"
                                onClick={() => folderInputRef.current?.click()}
                                className="flex-1 flex flex-col items-center justify-center border border-dashed border-control hover:border-control bg-graphite-950/70 hover:bg-graphite-950 rounded-lg p-3 cursor-pointer transition group"
                              >
                                <FolderOpen className="w-5 h-5 text-fg mb-1 group-hover:scale-110 transition-transform" />
                                <span className="text-sm font-bold text-graphite-200">
                                  Ordner auswählen
                                </span>
                                <span className="text-sm text-graphite-400">Ganzer Ordner</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => filesInputRef.current?.click()}
                                className="flex-1 flex flex-col items-center justify-center border border-dashed border-graphite-700 hover:border-graphite-500 bg-graphite-950/70 hover:bg-graphite-950 rounded-lg p-3 cursor-pointer transition group"
                              >
                                <FileUp className="w-5 h-5 text-graphite-400 mb-1 group-hover:scale-110 transition-transform" />
                                <span className="text-sm font-bold text-graphite-300">
                                  Dateien wählen
                                </span>
                                <span className="text-sm text-graphite-400">Einzelne .docx</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="rounded-lg border border-ok bg-graphite-900/90 p-3.5">
                        <div className="mb-2 text-sm font-bold text-fg">
                          Geschäftsordnung (GO, PDF)
                        </div>

                        {localGoFile ? (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-ok bg-graphite-950 p-2.5">
                            <span className="truncate text-sm text-ok">
                              {localGoFile.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setLocalGoFile(null);
                                setImportResult(null);
                              }}
                              className="rounded-lg p-1 text-graphite-400 hover:bg-graphite-900 hover:text-no"
                              aria-label="GO-Datei entfernen"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <input
                            type="file"
                            accept=".pdf,application/pdf"
                            onChange={(event) => {
                              const file = event.target.files?.[0];
                              if (file) {
                                setLocalGoFile(file);
                                setImportResult(null);
                              }
                              event.target.value = '';
                            }}
                            className="block w-full text-sm text-graphite-300 file:mr-3 file:rounded-lg file:border-0 file:bg-ok/10 file:px-3 file:py-2 file:text-ok"
                          />
                        )}
                      </div>
                      {/* Analyse Button */}
                      <div className="flex items-center justify-between pt-1">
                        <p className="text-sm text-graphite-400">
                          Dateien werden im Browser analysiert & anschließend sicher im
                          PocketBase-Server gespeichert.
                        </p>
                        <button
                          type="button"
                          disabled={
                            isProcessingFiles ||
                            (!localAntragsmappeFile &&
                              !localGoFile &&
                              localStrategieFiles.length === 0)
                          }
                          onClick={handleAnalyzeLocalFiles}
                          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-accent-500 hover:bg-accent-400 disabled:opacity-40 text-on-accent font-bold text-sm transition cursor-pointer shrink-0"
                        >
                          <Sparkles className="w-4 h-4" />
                          <span>
                            {isProcessingFiles ? 'Analysiere...' : 'Dateien analysieren & prüfen'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Gemeinsamer Ladebalken während Analyse / Upload */}
                  {isProcessingFiles && importProgress && (
                    <div className="p-4 rounded-lg bg-graphite-900/90 border border-control space-y-2.5 animate-in fade-in">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-bold text-fg flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-fg animate-spin" />
                          <span>
                            {importProgress.currentMotionNumber
                              ? `Lade Antrag ${importProgress.currentMotionNumber} von ${importProgress.totalMotions}...`
                              : 'Verarbeitung läuft...'}
                          </span>
                        </span>
                        <span className="font-mono font-bold text-fg bg-graphite-950 px-2 py-0.5 rounded-lg border border-control">
                          {importProgress.percent}%
                        </span>
                      </div>

                      <div className="w-full bg-graphite-950 rounded-full h-3 overflow-hidden border border-graphite-800 p-0.5">
                        <div
                          className="bg-accent-500 h-full rounded-full transition-all duration-200 ease-out"
                          style={{ width: `${importProgress.percent}%` }}
                        />
                      </div>

                      <p
                        className="text-sm text-graphite-300 truncate"
                        title={importProgress.statusText}
                      >
                        {importProgress.statusText}
                      </p>
                    </div>
                  )}

                  {/* Erfolgsmeldung & Interaktive Zuordnungs-Vorschau nach Upload / Analyse */}
                  {importResult && !isProcessingFiles && (
                    <div className="space-y-3.5 animate-in fade-in">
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
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 mt-3 border-t border-graphite-800 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowNewSessionModal(false)}
                  className="px-4 py-2 text-sm font-semibold text-graphite-400 hover:text-fg cursor-pointer"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-lg bg-accent-500 hover:bg-accent-400 text-on-accent font-bold text-sm transition cursor-pointer"
                >
                  {isSubmitting
                    ? 'Wird initialisiert...'
                    : isCurrentSessionAlreadyArchived
                      ? 'Neues SiP initialisieren'
                      : 'Altes SiP archivieren & Neues starten'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Archivierte Sitzung ansehen */}
      <ArchivedSessionInspectorModal
        archive={inspectingArchive}
        onClose={() => setInspectingArchive(null)}
      />
    </div>
  );
};
