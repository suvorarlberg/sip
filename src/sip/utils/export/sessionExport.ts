import { pb } from '../../../utils/pocketbaseSync';
import { showMessage } from '../../../components/ui/dialogs';
import { SipActivityLogEntry, SipSession, SipUploadedDocument } from '../../types';
import { fetchSipDocuments, withFileToken } from '../sipDocumentService';
import { createDocx, DOCX_MIME } from './docx';
import { admittedMains, motionBlocks, protocolBlocks } from './protocolDocs';
import { createZip, ZipEntry } from './zip';

/**
 * Paket beim Archivieren: Protokoll (offiziell und intern) und Anträge als Word-Dateien, dazu die
 * hochgeladenen Dateien der Sitzung. Danach räumt der Server die Dateien der Sitzung weg.
 */

/** Ganzer Ablauf einer Sitzung vom Server. Die Sitzung selbst behält nur die letzten Einträge. */
export async function fetchActivity(sessionId: string): Promise<SipActivityLogEntry[]> {
  const res = await pb.send<{ items: SipActivityLogEntry[] }>('/api/sip/activity', {
    method: 'GET',
    query: { session: sessionId },
    requestKey: null,
  });
  return Array.isArray(res.items) ? res.items : [];
}

/** Ablauf vom Server und aus der Sitzung zusammen, jeder Eintrag einmal, neueste zuerst */
export function mergeLogs(...lists: (SipActivityLogEntry[] | undefined)[]): SipActivityLogEntry[] {
  const byId = new Map<string, SipActivityLogEntry>();
  lists.forEach((list) => (list || []).forEach((entry) => entry?.id && byId.set(entry.id, entry)));
  return [...byId.values()].sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
}

/** Sitzung mit vollständigem Ablauf. Ist der Server nicht erreichbar, bleibt der Ablauf der Sitzung. */
export async function withFullLog(session: SipSession): Promise<SipSession> {
  try {
    const remote = await fetchActivity(session.id);
    return { ...session, activityLog: mergeLogs(remote, session.activityLog) };
  } catch (err) {
    console.warn('Ablauf konnte nicht vom Server geladen werden:', err);
    return session;
  }
}

/** Nach dem Archivieren: Dateien und Ablauf der alten Sitzung vom Server löschen */
export async function cleanupSessionFiles(sessionId: string, goOnly = false): Promise<void> {
  await pb.send('/api/sip/session/cleanup', {
    method: 'POST',
    body: { sessionId, goOnly },
    requestKey: null,
  });
}

export function fileSafe(value: string): string {
  return (
    value
      .normalize('NFC')
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'Sitzung'
  );
}

const DOC_PREFIX: Record<SipUploadedDocument['doc_type'], string> = {
  antragsmappe: 'Antragsmappe',
  strategie: 'Strategie',
  general: 'Dokument',
  go: 'Geschäftsordnung',
};

/** Word-Dateien der Sitzung, ohne Netz. Jeder Hauptantrag als eigene Datei mit seinem Titel. */
export function sessionDocuments(
  session: SipSession,
  sessionDate?: string,
  now = new Date(),
): ZipEntry[] {
  const options = { sessionDate, createdAt: now };
  const footer = session.title;
  const entries: ZipEntry[] = [
    {
      name: 'Protokoll.docx',
      data: createDocx(protocolBlocks(session, false, [], options), { footer }),
    },
    {
      name: 'Protokoll intern.docx',
      data: createDocx(protocolBlocks(session, true, session.activityLog || [], options), {
        footer: `${footer} · intern`,
      }),
    },
  ];
  const used = new Set<string>();
  admittedMains(session).forEach((main, i) => {
    const base = fileSafe(main.title || `Antrag ${i + 1}`);
    let name = `Anträge/${base}.docx`;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `Anträge/${base} (${n}).docx`;
    used.add(name.toLowerCase());
    entries.push({
      name,
      data: createDocx(motionBlocks(session, main, i + 1, options), {
        footer: `${footer} · Antrag ${i + 1}`,
      }),
    });
  });
  return entries;
}

export interface PackageResult {
  blob: Blob;
  fileName: string;
  /** Hochgeladene Dateien, die nicht geladen werden konnten */
  missing: string[];
}

/** Baut das ZIP. Mit `withUploads` kommen auch die hochgeladenen Dateien vom Server dazu. */
export async function buildSessionPackage(
  session: SipSession,
  sessionDate: string | undefined,
  withUploads: boolean,
): Promise<PackageResult> {
  const now = new Date();
  const entries = sessionDocuments(session, sessionDate, now);
  const missing: string[] = [];

  if (withUploads) {
    let docs: SipUploadedDocument[] = [];
    try {
      docs = await fetchSipDocuments(session.id);
    } catch (err) {
      console.warn('Dateien der Sitzung konnten nicht geladen werden:', err);
      docs = session.uploadedDocuments || [];
    }
    const used = new Set(entries.map((e) => e.name));
    for (const doc of docs) {
      const extension = (doc.file.match(/\.[A-Za-z0-9]{1,6}$/)?.[0] || '').toLowerCase();
      // Der Titel ist meist schon der Dateiname, ohne Titel steht dort die Art der Datei
      const title = (doc.title || '').replace(/\.[A-Za-z0-9]{1,6}$/, '').trim();
      const base = title || DOC_PREFIX[doc.doc_type] || 'Dokument';
      let name = `Dateien/${fileSafe(base)}${extension}`;
      for (let n = 2; used.has(name); n++)
        name = name.replace(/( \(\d+\))?(\.[^.]*)?$/, ` (${n})$2`);
      try {
        const res = await fetch(await withFileToken(doc.url));
        if (!res.ok) throw new Error(String(res.status));
        entries.push({ name, data: new Uint8Array(await res.arrayBuffer()) });
        used.add(name);
      } catch (err) {
        console.warn('Datei konnte nicht geladen werden:', doc.title, err);
        missing.push(doc.title);
      }
    }
  }

  const datePart = sessionDate || now.toISOString().slice(0, 10);
  return {
    blob: new Blob([createZip(entries, now)], { type: 'application/zip' }),
    fileName: `${fileSafe(session.title)} ${datePart}.zip`,
    missing,
  };
}

/** Startet den Download im Browser */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Etwas warten, sonst bricht Safari den Download ab
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export { DOCX_MIME };

/** Nur die Word-Dateien (Protokolle und Anträge) als ZIP herunterladen */
export async function downloadWordFiles(session: SipSession, loadFullLog: boolean): Promise<void> {
  try {
    const full = loadFullLog ? await withFullLog(session) : session;
    const result = await buildSessionPackage(full, full.sessionDate, false);
    saveBlob(result.blob, result.fileName);
  } catch (err) {
    console.error('Download fehlgeschlagen:', err);
    showMessage('Der Download hat nicht geklappt. Bitte versuche es erneut.', 'no');
  }
}
