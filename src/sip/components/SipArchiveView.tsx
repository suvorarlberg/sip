import React, { useState, useEffect, useMemo } from 'react';
import { Button } from '../../components/ui/Button';
import { SipArchivedSession, SipSession } from '../types';
import { AppSettings } from '../../types';
import {
  fetchArchivedSessions,
  archiveCurrentSession,
  deleteArchivedSession,
} from '../utils/archiveService';
import { downloadWordFiles } from '../utils/export/sessionExport';
import { ArchiveSessionModal } from './ArchiveSessionModal';
import { ArchivedSessionInspectorModal } from './ArchivedSessionInspectorModal';
import { NewSessionModal, NewSessionOptions } from './NewSessionModal';
import { askConfirm, showMessage } from '../../components/ui/dialogs';

export { getNextSipTitle } from './NewSessionModal';

interface SipArchiveViewProps {
  currentSession: SipSession;
  settings: AppSettings;
  currentUserName: string;
  onArchiveAndClearSession?: (sessionDate: string) => Promise<{ cleaned: boolean }>;
  onStartNewSession: (options: NewSessionOptions) => Promise<void>;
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
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showArchiveModal, setShowArchiveModal] = useState(false);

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

  async function handleArchive(sessionDate: string) {
    setIsSubmitting(true);
    try {
      let cleaned = true;
      if (onArchiveAndClearSession) {
        cleaned = (await onArchiveAndClearSession(sessionDate)).cleaned;
      } else {
        await archiveCurrentSession({ ...currentSession, sessionDate }, currentUserName, settings);
      }
      await loadArchives();
      showMessage(
        cleaned
          ? 'Die Sitzung ist archiviert, die Dateien sind vom Server gelöscht.'
          : 'Die Sitzung ist archiviert. Die Dateien konnten nicht vom Server gelöscht werden.',
        cleaned ? 'ok' : 'no',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  /** Word-Dateien einer archivierten Sitzung. Hochgeladene Dateien sind dann schon gelöscht. */
  function handleDownload(item: SipArchivedSession) {
    void downloadWordFiles(item.sessionData, false);
  }

  async function handleDelete(archiveId: string, title: string) {
    if (
      !(await askConfirm({
        message: `„${title}“ wirklich aus dem Archiv löschen? Das lässt sich nicht rückgängig machen.`,
        confirmLabel: 'Löschen',
        danger: true,
      }))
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
      showMessage(
        `Der Eintrag wurde nicht gelöscht: ${err instanceof Error ? err.message : String(err)}`,
        'no',
      );
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[21px] font-bold">Archiv ({archives.length})</h1>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void loadArchives()}>Aktualisieren</Button>
          <Button disabled={isSubmitting} onClick={() => setShowArchiveModal(true)}>
            Sitzung archivieren
          </Button>
          <Button
            variant="primary"
            disabled={isSubmitting}
            onClick={() => setShowNewSessionModal(true)}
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
                <Button onClick={() => handleDownload(item)}>Herunterladen</Button>
                <Button variant="no" onClick={() => void handleDelete(item.id, item.sessionTitle)}>
                  Löschen
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {showNewSessionModal && (
        <NewSessionModal
          currentSession={currentSession}
          alreadyArchived={isCurrentSessionAlreadyArchived}
          onStartNewSession={onStartNewSession}
          onClose={() => setShowNewSessionModal(false)}
          onStarted={loadArchives}
        />
      )}

      {showArchiveModal && (
        <ArchiveSessionModal
          session={currentSession}
          onArchive={handleArchive}
          onClose={() => setShowArchiveModal(false)}
        />
      )}

      <ArchivedSessionInspectorModal
        archive={inspectingArchive}
        onClose={() => setInspectingArchive(null)}
      />
    </div>
  );
};
