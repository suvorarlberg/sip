import PocketBase from 'pocketbase';
import { SipStateRecord } from '../types';

export const POCKETBASE_URL = 'https://api.sip.schuelerunion-vorarlberg.at';
export const pb = new PocketBase(POCKETBASE_URL);
// Verhindert automatisches Stornieren von Requests bei schnellen aufeinanderfolgenden Aufrufen
pb.autoCancellation(false);

export const SIP_DB_ROW_ID = 'currentsession0';
export const SIP_LIVE_ROW_ID = 'siplivestate000';
export const SIP_ARCHIVE_ROW_ID = 'siparchives0000';

/**
 * Hilfsfunktion zum sicheren Parsen von PocketBase- ("YYYY-MM-DD HH:mm:ss.SSSZ")
 * und ISO-Zeitstempeln ("YYYY-MM-DDTHH:mm:ss.SSSZ") in Millisekunden.
 */
export function parsePbTimestamp(ts?: string | null): number {
  if (!ts || typeof ts !== 'string') return 0;
  const normalized = ts.trim().replace(' ', 'T');
  const time = new Date(normalized).getTime();
  return isNaN(time) ? 0 : time;
}

/**
 * Einheitliche SiP-Collection in PocketBase:
 * Die Collection heißt 'sip_state' mit den Systemfeldern id, created, updated und dem JSON-Feld payload.
 */
export const SIP_DATABASE_TABLE = 'sip_state';

/** Siehe server/pb_hooks/sip_save_check.pb.js */
export const SIP_BASE_HEADER = 'X-SiP-Base';

/** Fehler von PocketBase oder vom Netz. `status` ist 0, wenn der Server nicht erreichbar war. */
export interface SyncError {
  status?: number;
  message?: string;
}

/** Ein Feld aus der Fehlerantwort des Servers, zum Beispiel `sip2fa` */
export function responseField(err: unknown, key: string): unknown {
  const response = (err as { response?: Record<string, unknown> } | null)?.response;
  return response?.[key];
}

/** HTTP-Status eines Fehlers, 0 ohne Antwort vom Server */
export function errorStatus(err: unknown): number {
  const status = (err as SyncError | null)?.status;
  return typeof status === 'number' ? status : 0;
}

/** Liest einen Datensatz aus `sip_state`. Fehlt er, wird er leer angelegt. */
export async function querySipRow(
  rowId: string,
): Promise<{ data: SipStateRecord | null; error: unknown; tableUsed: string }> {
  if (!rowId) {
    return { data: null, error: new Error('Keine rowId übergeben'), tableUsed: SIP_DATABASE_TABLE };
  }

  try {
    const record = await pb.collection(SIP_DATABASE_TABLE).getOne<SipStateRecord>(rowId, {
      requestKey: null,
      query: { _t: Date.now() },
    });
    return { data: record, error: null, tableUsed: SIP_DATABASE_TABLE };
  } catch (readError) {
    if (errorStatus(readError) !== 404) {
      console.error(`[PocketBase Sync] Fehler beim Laden von Datensatz "${rowId}":`, readError);
      return { data: null, error: readError, tableUsed: SIP_DATABASE_TABLE };
    }
  }

  try {
    const created = await pb
      .collection(SIP_DATABASE_TABLE)
      .create<SipStateRecord>({ id: rowId, payload: {} }, { requestKey: null });
    return { data: created, error: null, tableUsed: SIP_DATABASE_TABLE };
  } catch (createError) {
    console.error(`[PocketBase Sync] Fehler beim Erstellen von Datensatz "${rowId}":`, createError);
    return { data: null, error: createError, tableUsed: SIP_DATABASE_TABLE };
  }
}

export interface SipRowUpdate {
  id: string;
  payload: unknown;
  /** Serverstand (`updated`), auf dem die Änderung beruht */
  baseUpdated?: string;
}

/**
 * Speichert einen Datensatz in `sip_state` und legt ihn an, falls er fehlt. Kleine Datensätze gehen mit
 * `keepalive`, damit ein Neuladen der Seite das Speichern nicht abbricht.
 */
export async function upsertSipRow(row: SipRowUpdate): Promise<{
  success: boolean;
  /** Ein anderes Gerät hat inzwischen gespeichert: neu laden, zusammenführen, erneut versuchen */
  conflict?: boolean;
  data?: SipStateRecord;
  error?: unknown;
  tableUsed: string;
}> {
  if (!row || !row.id) {
    const invalidErr = new Error('Ungültiger Datensatz für Upsert');
    console.error('[PocketBase Sync] Upsert fehlgeschlagen:', invalidErr);
    return { success: false, error: invalidErr, tableUsed: SIP_DATABASE_TABLE };
  }

  const rowId = row.id;
  const recordData = { id: rowId, payload: row.payload !== undefined ? row.payload : {} };
  const baseHeaders: Record<string, string> = row.baseUpdated
    ? { [SIP_BASE_HEADER]: row.baseUpdated }
    : {};

  let bodyStr = '';
  try {
    bodyStr = JSON.stringify(recordData);
  } catch {
    bodyStr = '';
  }

  // Unter 60 KB (zum Beispiel siplivestate000) mit keepalive speichern
  if (bodyStr && bodyStr.length < 60000 && typeof fetch === 'function') {
    // Token mitschicken, damit API-Regeln für angemeldete Konten auch hier greifen
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...baseHeaders,
    };
    if (pb.authStore.isValid) headers.Authorization = pb.authStore.token;

    let keepaliveRes: Response | null = null;
    try {
      keepaliveRes = await fetch(
        `${POCKETBASE_URL}/api/collections/${SIP_DATABASE_TABLE}/records/${encodeURIComponent(rowId)}`,
        { method: 'PATCH', headers, body: bodyStr, keepalive: true },
      );
    } catch {
      keepaliveRes = null;
    }

    if (keepaliveRes?.ok) {
      const updatedRecord = (await keepaliveRes.json()) as SipStateRecord;
      return { success: true, data: updatedRecord, tableUsed: SIP_DATABASE_TABLE };
    }
    if (keepaliveRes?.status === 409) {
      return { success: false, conflict: true, tableUsed: SIP_DATABASE_TABLE };
    }
    if (keepaliveRes?.status === 404) {
      let createRes: Response | null = null;
      try {
        createRes = await fetch(`${POCKETBASE_URL}/api/collections/${SIP_DATABASE_TABLE}/records`, {
          method: 'POST',
          headers,
          body: bodyStr,
          keepalive: true,
        });
      } catch {
        createRes = null;
      }
      if (createRes?.ok) {
        const createdRecord = (await createRes.json()) as SipStateRecord;
        return { success: true, data: createdRecord, tableUsed: SIP_DATABASE_TABLE };
      }
    }
  }

  let updateError: unknown = null;
  try {
    const updated = await pb
      .collection(SIP_DATABASE_TABLE)
      .update<SipStateRecord>(rowId, recordData, { requestKey: null, headers: baseHeaders });
    return { success: true, data: updated, tableUsed: SIP_DATABASE_TABLE };
  } catch (err) {
    updateError = err;
  }

  const status = errorStatus(updateError);
  if (status === 409) {
    return { success: false, conflict: true, tableUsed: SIP_DATABASE_TABLE };
  }
  if (status === 404) {
    try {
      const created = await pb
        .collection(SIP_DATABASE_TABLE)
        .create<SipStateRecord>(recordData, { requestKey: null });
      return { success: true, data: created, tableUsed: SIP_DATABASE_TABLE };
    } catch (createError) {
      console.error(
        `[PocketBase Sync] Fehler beim Neuanlegen von Datensatz "${rowId}":`,
        createError,
      );
      return { success: false, error: createError, tableUsed: SIP_DATABASE_TABLE };
    }
  }

  console.error(
    `[PocketBase Sync] Fehler beim Aktualisieren von Datensatz "${rowId}":`,
    updateError,
  );
  return { success: false, error: updateError, tableUsed: SIP_DATABASE_TABLE };
}
