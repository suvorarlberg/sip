import { SipArchivedSession, SipSession } from '../types';
import { AppSettings } from '../../types';
import { querySipRow, upsertSipRow, SIP_ARCHIVE_ROW_ID } from '../../utils/pocketbaseSync';

export { SIP_ARCHIVE_ROW_ID };
export const SIP_ARCHIVE_STORAGE_KEY = 'sip_archived_sessions_v1';

/**
 * Lädt alle archivierten SiP-Sitzungen (PocketBase mit Fallback auf LocalStorage)
 */
export async function fetchArchivedSessions(
  _settings?: AppSettings,
): Promise<SipArchivedSession[]> {
  const res = await querySipRow(SIP_ARCHIVE_ROW_ID);
  const data = res ? res.data : null;
  const error = res ? res.error : null;

  if (!error && data && data.payload && Array.isArray(data.payload.archives)) {
    const archives = data.payload.archives as unknown as SipArchivedSession[];
    try {
      localStorage.setItem(SIP_ARCHIVE_STORAGE_KEY, JSON.stringify(archives));
    } catch (err) {
      console.warn('LocalStorage error:', err);
    }
    return archives;
  }

  // Fallback auf LocalStorage
  try {
    const saved = localStorage.getItem(SIP_ARCHIVE_STORAGE_KEY);
    if (saved) {
      return JSON.parse(saved) as unknown as SipArchivedSession[];
    }
  } catch (err) {
    console.warn('LocalStorage error:', err);
  }

  return [];
}

/**
 * Ändert das Archiv auf dem Server. Arbeitet immer mit dem aktuellen Serverstand (nie mit der
 * lokalen Kopie) und beginnt bei einem Konflikt von vorn, damit kein Eintrag verloren geht.
 */
async function updateArchives(
  change: (archives: SipArchivedSession[]) => SipArchivedSession[],
): Promise<SipArchivedSession[]> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await querySipRow(SIP_ARCHIVE_ROW_ID);
    if (error || !data) {
      throw new Error('Das Archiv konnte nicht vom Server geladen werden.');
    }
    const current = Array.isArray(data.payload?.archives) ? data.payload.archives : [];
    const archives = change(current as SipArchivedSession[]);
    const res = await upsertSipRow({
      id: SIP_ARCHIVE_ROW_ID,
      payload: { archives },
      baseUpdated: data.updated,
    });
    if (res.success) {
      try {
        localStorage.setItem(SIP_ARCHIVE_STORAGE_KEY, JSON.stringify(archives));
      } catch (err) {
        console.warn('LocalStorage error:', err);
      }
      return archives;
    }
    if (!res.conflict) break;
  }
  throw new Error('Das Archiv konnte nicht auf dem Server gespeichert werden.');
}

/**
 * Archiviert die aktuelle SiP-Sitzung
 */
export async function archiveCurrentSession(
  session: SipSession,
  archivedBy: string,
  _settings?: AppSettings,
): Promise<SipArchivedSession[]> {
  const newArchiveEntry: SipArchivedSession = {
    id: `archive_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    sessionTitle: session.title,
    archivedAt: new Date().toISOString(),
    archivedBy: archivedBy || 'Strategieführung',
    antraegeCount: session.antraege.length,
    activityCount: (session.activityLog || []).length,
    sessionData: JSON.parse(JSON.stringify(session)),
  };

  return updateArchives((archives) => [newArchiveEntry, ...archives]);
}

/**
 * Löscht eine archivierte Sitzung aus dem Archiv
 */
export async function deleteArchivedSession(
  archiveId: string,
  _settings?: AppSettings,
): Promise<SipArchivedSession[]> {
  return updateArchives((archives) => archives.filter((a) => a.id !== archiveId));
}
