import type { RecordModel } from 'pocketbase';
import { errorStatus, pb, POCKETBASE_URL, responseField } from '../../utils/pocketbaseSync';
import { SipUploadedDocument } from '../types';
import { showMessage } from '../../components/ui/dialogs';

export const SIP_DOCUMENTS_COLLECTION = 'sip_documents';

/**
 * Lädt ein Dokument (PDF-Antragsmappe oder DOCX-Strategiedatei) in die PocketBase-Collection sip_documents hoch.
 */
export async function uploadSipDocument(options: {
  file: File;
  docType: 'antragsmappe' | 'strategie' | 'general' | 'go';
  sessionId: string;
  title?: string;
}): Promise<SipUploadedDocument> {
  const { file, docType, sessionId, title } = options;
  const docTitle = title || file.name;

  const formData = new FormData();
  formData.append('title', docTitle);
  formData.append('session_id', sessionId);
  formData.append('file', file);
  if (docType) {
    formData.append('doc_type', docType);
  }

  let record: RecordModel;
  try {
    record = await pb.collection(SIP_DOCUMENTS_COLLECTION).create(formData);
  } catch (err) {
    // Falls doc_type im PocketBase-Schema als Select mit abweichenden Optionen hinterlegt ist,
    // versuchen wir einen sicheren Fallback ohne doc_type, damit der Dateiupload nicht scheitert.
    // Feldfehler stehen bei PocketBase in response.data, err.data ist die ganze Antwort.
    const fields = responseField(err, 'data') as Record<string, unknown> | undefined;
    if (fields?.doc_type) {
      console.warn('doc_type Validierungsfehler, versuche Fallback ohne doc_type:', err);
      const fallbackFormData = new FormData();
      fallbackFormData.append('title', docTitle);
      fallbackFormData.append('session_id', sessionId);
      fallbackFormData.append('file', file);
      record = await pb.collection(SIP_DOCUMENTS_COLLECTION).create(fallbackFormData);
    } else {
      throw err;
    }
  }

  const fileUrl =
    pb.files.getUrl(record, record.file) ||
    `${POCKETBASE_URL}/api/files/${SIP_DOCUMENTS_COLLECTION}/${record.id}/${record.file}`;

  return {
    id: record.id,
    title: record.title || docTitle,
    doc_type: (record.doc_type as SipUploadedDocument['doc_type']) || docType,
    file: record.file,
    url: fileUrl,
    size: file.size,
    session_id: sessionId,
    createdAt: record.created,
  };
}

/**
 * Ruft alle zu einer SiP-Sitzung gehörenden Dokumente aus PocketBase ab.
 */
export async function fetchSipDocuments(sessionId?: string): Promise<SipUploadedDocument[]> {
  const records = await pb.collection(SIP_DOCUMENTS_COLLECTION).getFullList({
    filter: sessionId ? pb.filter('session_id = {:sessionId}', { sessionId }) : undefined,
    // Neueste zuerst. Geht auch, wenn die Collection kein Feld „created“ hat.
    sort: '-@rowid',
    requestKey: null,
  });

  return records.map((r) => {
    const fileUrl =
      pb.files.getUrl(r, r.file) ||
      `${POCKETBASE_URL}/api/files/${SIP_DOCUMENTS_COLLECTION}/${r.id}/${r.file}`;
    return {
      id: r.id,
      title: r.title || 'Dokument',
      doc_type: (r.doc_type as SipUploadedDocument['doc_type']) || 'general',
      file: r.file,
      url: fileUrl,
      session_id: r.session_id,
      createdAt: r.created,
    };
  });
}

/** Verständliche Meldung, wenn ein Dokument nicht geladen oder hochgeladen werden konnte. */
export function getDocumentErrorMessage(err: unknown): string {
  const hasStatus = typeof (err as { status?: unknown } | null)?.status === 'number';
  const status = errorStatus(err);
  const fields = (responseField(err, 'data') || {}) as Record<
    string,
    { code?: string } | undefined
  >;
  if (status === 413 || fields.file?.code === 'validation_file_size_limit') {
    return 'Die Datei ist zu groß für den Server.';
  }
  if (!hasStatus) return (err as Error | null)?.message || 'Unbekannter Fehler.';
  if (status === 0) return 'Der Server ist gerade nicht erreichbar.';
  if (status === 401) return 'Deine Anmeldung ist abgelaufen. Bitte melde dich neu an.';
  const details = Object.entries(fields)
    .map(([field, value]) => `${field}: ${value?.code || 'ungültig'}`)
    .join(', ');
  if (!details && (status === 400 || status === 403)) {
    return `Der Server hat die Anfrage abgelehnt. Vielleicht fehlt dafür das Recht. (Fehler ${status})`;
  }
  return `Der Server hat die Anfrage abgelehnt. (Fehler ${status}${details ? `, ${details}` : ''})`;
}

/**
 * Löscht ein Dokument aus der PocketBase-Collection sip_documents.
 */
export async function deleteSipDocument(documentId: string): Promise<boolean> {
  try {
    await pb.collection(SIP_DOCUMENTS_COLLECTION).delete(documentId);
    return true;
  } catch (err) {
    console.error('Fehler beim Löschen des Dokuments:', err);
    return false;
  }
}

/**
 * Ergänzt ein kurzlebiges Datei-Token für geschützte Dateien (Option „Protected“ in PocketBase).
 * Nur für Dateien des eigenen Servers, damit das Token nie an fremde Adressen geht.
 * Das Ergebnis nie speichern, immer erst beim Öffnen erzeugen.
 */
export async function withFileToken(url: string): Promise<string> {
  const target = new URL(url, window.location.href);
  if (
    target.origin !== new URL(POCKETBASE_URL).origin ||
    !target.pathname.startsWith('/api/files/') ||
    !pb.authStore.isValid
  ) {
    return url;
  }
  target.searchParams.set('token', await pb.files.getToken({ requestKey: null }));
  return target.toString();
}

/** Öffnet ein Dokument in einem neuen Tab. Der Tab öffnet sofort, sonst blockiert ihn der Browser. */
export async function openSipDocument(url: string): Promise<void> {
  // Die Adresse stammt aus gemeinsam bearbeitbaren Daten: kein „javascript:“ o. Ä. zulassen
  if (!/^https?:$/.test(new URL(url, window.location.href).protocol)) return;
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  try {
    const target = await withFileToken(url);
    if (tab) tab.location.replace(target);
    else window.location.assign(target);
  } catch (err) {
    tab?.close();
    console.error('Dokument konnte nicht geöffnet werden:', err);
    showMessage('Das Dokument konnte nicht geöffnet werden. Bitte versuche es erneut.', 'no');
  }
}
