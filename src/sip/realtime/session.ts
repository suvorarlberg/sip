import { SipAntrag, SipUploadedDocument } from '../types';
import { AppSettings } from '../../types';
import { archiveCurrentSession } from '../utils/archiveService';
import { fetchSipDocuments, uploadSipDocument } from '../utils/sipDocumentService';
import { cleanupSessionFiles, withFullLog } from '../utils/export/sessionExport';
import { SipRealtimeMessage } from './shared';
import { RealtimeMessages } from './messages';

/** Sitzung archivieren oder neu starten, Notizen, Angaben und Dokumente. */
export abstract class RealtimeSessionAdmin extends RealtimeMessages {
  /**
   * Archiviert die laufende Sitzung mit ganzem Ablauf und leert sie. Danach löscht der Server ihre
   * Dateien. Die Dateien vorher herunterladen (siehe export/sessionExport.ts).
   */
  public async archiveAndClearCurrentSession(
    settings?: AppSettings,
    options: { sessionDate?: string } = {},
  ): Promise<{ cleaned: boolean }> {
    const oldSession = await withFullLog({
      ...this.currentSession,
      sessionDate: options.sessionDate ?? this.currentSession.sessionDate,
    });
    // Zuerst archivieren. Schlägt das fehl, bleibt die Sitzung unverändert.
    await archiveCurrentSession(
      oldSession,
      'Strategieführung',
      settings || this.cachedSettings || undefined,
    );

    this.lastLocalMutationAt = Date.now();
    this.fullChangeCount++;
    this.deletedAntragIds.clear();
    this.latestLiveOverlay = null;

    const ts = this.nextTimestamp();
    this.currentSession = {
      id: `session_${Date.now()}`,
      title: `${oldSession.title} (Archiviert)`,
      driveFolderUrl: '',
      strategyNotes: '',
      activeAntragId: null,
      voteRecommendation: {
        type: 'KEINE',
        note: '',
        updatedAt: ts,
        updatedBy: 'Strategieführung',
        isPublished: false,
      },
      antraege: [],
      memes: [],
      activityLog: [
        {
          id: `act_${Date.now()}`,
          timestamp: ts,
          performedBy: 'Strategieführung',
          action: 'SESSION_ARCHIVED',
          details: `Sitzung „${oldSession.title}“ wurde archiviert. Alle Kategorien wurden für das Plenum geleert.`,
        },
      ],
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    const stateSyncMsg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(stateSyncMsg, settings);

    await this.saveSessionToServer(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
    return { cleaned: await this.cleanupOldSession(oldSession.id, false) };
  }

  /** Dateien und Ablauf einer archivierten Sitzung am Server löschen. Fehler stoppen nichts. */
  private async cleanupOldSession(sessionId: string, goOnly: boolean): Promise<boolean> {
    try {
      await cleanupSessionFiles(sessionId, goOnly);
      return true;
    } catch (err) {
      console.warn('Dateien der alten Sitzung konnten nicht gelöscht werden:', err);
      return false;
    }
  }

  public async startNewSession(
    options: {
      id?: string;
      title: string;
      driveFolderUrl?: string;
      skipArchive?: boolean;
      antraege?: SipAntrag[];
      strategyNotes?: string;
      uploadedDocuments?: SipUploadedDocument[];
      sessionDate?: string;
    },
    settings?: AppSettings,
  ): Promise<void> {
    let oldSession = { ...this.currentSession };
    // Zuerst archivieren. Schlägt das fehl, bleibt die alte Sitzung unverändert.
    const archiveOld =
      !options.skipArchive &&
      (oldSession.antraege.length > 0 || (oldSession.activityLog || []).length > 1);
    if (archiveOld) {
      oldSession = await withFullLog(oldSession);
      await archiveCurrentSession(
        oldSession,
        'Strategieführung',
        settings || this.cachedSettings || undefined,
      );
    }

    this.lastLocalMutationAt = Date.now();
    this.fullChangeCount++;
    this.deletedAntragIds.clear();
    this.latestLiveOverlay = null;

    const initialAntraege = (options.antraege || []).map((a) => ({
      ...a,
      isPreFab: false,
    }));
    const hauptCount = initialAntraege.filter((a) => a.type === 'HAUPTANTRAG').length;
    const subCount = initialAntraege.filter((a) => a.type !== 'HAUPTANTRAG').length;
    const ts = this.nextTimestamp();

    this.currentSession = {
      id: options.id || `session_${Date.now()}`,
      title: options.title.trim() || 'Neues Schüler:innenparlament (SiP)',
      sessionDate: options.sessionDate || undefined,
      driveFolderUrl: (options.driveFolderUrl || '').trim(),
      strategyNotes: options.strategyNotes || '',
      activeAntragId: null,
      voteRecommendation: {
        type: 'KEINE',
        note: '',
        updatedAt: ts,
        updatedBy: 'Strategieführung',
        isPublished: false,
      },
      antraege: initialAntraege,
      uploadedDocuments: options.uploadedDocuments || [],
      memes: [],
      activityLog: [
        {
          id: `act_${Date.now()}`,
          timestamp: ts,
          performedBy: 'Strategieführung',
          action: 'SESSION_ARCHIVED',
          details: `Neues SiP „${options.title.trim()}“ gestartet.${
            initialAntraege.length > 0
              ? ` Automatischer Import: ${hauptCount} Hauptanträge und ${subCount} Nebenanträge synchronisiert.`
              : ' Kategorien geleert.'
          } Drive-Ordner: ${options.driveFolderUrl?.trim() || 'noch keiner hinterlegt'}.${
            (options.uploadedDocuments || []).length > 0
              ? ` ${(options.uploadedDocuments || []).length} Dokumente lokal ins Backend hochgeladen.`
              : ''
          }`,
        },
      ],
      updatedAt: ts,
    };
    this.saveToStorage();
    this.notify();

    const stateSyncMsg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(stateSyncMsg, settings);

    await this.saveSessionToServer(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
    // Archiviert: Dateien der alten Sitzung weg. Sonst nur die Geschäftsordnung übernehmen.
    await this.cleanupOldSession(oldSession.id, !archiveOld);
  }

  public async updateStrategyNotes(notes: string, settings?: AppSettings) {
    this.lastLocalMutationAt = Date.now();
    this.currentSession = {
      ...this.currentSession,
      strategyNotes: notes,
      updatedAt: this.nextTimestamp(),
    };
    this.saveToStorage();
    this.notify();

    await this.saveSessionToServer(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async updateSessionMetadata(
    metadata: { title?: string; driveFolderUrl?: string },
    settings?: AppSettings,
  ) {
    this.lastLocalMutationAt = Date.now();
    this.currentSession = {
      ...this.currentSession,
      ...metadata,
      updatedAt: this.nextTimestamp(),
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(msg, settings);
    await this.saveSessionToServer(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async updateUploadedDocuments(docs: SipUploadedDocument[], settings?: AppSettings) {
    this.lastLocalMutationAt = Date.now();
    this.currentSession = {
      ...this.currentSession,
      uploadedDocuments: docs,
      updatedAt: this.nextTimestamp(),
    };
    this.saveToStorage();
    this.notify();

    const msg: SipRealtimeMessage = {
      type: 'STATE_SYNC',
      session: this.currentSession,
    };
    this.broadcastMessage(msg, settings);
    await this.saveSessionToServer(
      settings || this.cachedSettings || undefined,
      this.currentSession,
    );
  }

  public async ensureDocumentsLoaded(
    sessionId?: string,
    settings?: AppSettings,
  ): Promise<SipUploadedDocument[]> {
    if (this.access !== 'leader') return [];
    const targetSessionId = sessionId || this.currentSession.id;
    if (
      this.currentSession.uploadedDocuments &&
      this.currentSession.uploadedDocuments.length > 0 &&
      this.currentSession.uploadedDocuments.some((d) => d.doc_type === 'go')
    ) {
      return this.currentSession.uploadedDocuments;
    }
    const docs = await fetchSipDocuments(targetSessionId);
    const current = this.currentSession.uploadedDocuments || [];
    // Inzwischen kann eine andere Sitzung laufen oder eine GO dazugekommen sein
    if (
      targetSessionId !== this.currentSession.id ||
      current.some((doc) => doc.doc_type === 'go')
    ) {
      return current;
    }
    // Nur speichern, wenn etwas fehlt. Sonst würde jedes Nachladen unnötig die Sitzung speichern.
    if (docs.some((doc) => !current.some((known) => known.id === doc.id))) {
      await this.updateUploadedDocuments(docs, settings);
      return docs;
    }
    return current;
  }

  /** Lädt eine Geschäftsordnung für die laufende Sitzung hoch. Eine ältere Datei bleibt auf dem Server. */
  public async uploadGoDocument(file: File, settings?: AppSettings) {
    if (this.access !== 'leader') throw new Error('Das darf nur die Strategieführung.');
    const sessionId = this.currentSession.id;
    const doc = await uploadSipDocument({ file, docType: 'go', sessionId });
    if (this.currentSession.id !== sessionId) {
      throw new Error(
        'Inzwischen läuft eine andere Sitzung. Bitte lade die Geschäftsordnung dort noch einmal hoch.',
      );
    }
    await this.updateUploadedDocuments(
      [
        { ...doc, doc_type: 'go' },
        ...(this.currentSession.uploadedDocuments || []).filter((d) => d.doc_type !== 'go'),
      ],
      settings,
    );
  }
}
