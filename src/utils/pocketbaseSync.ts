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

/**
 * Universelle Get-or-Create Abfrage für SiP-Datensätze aus der PocketBase-Collection sip_state.
 * Sequenzielle Logik ohne verschachtelte try-catch-Blöcke.
 */
export async function querySipRow(
  rowIdOrClient: any,
  maybeRowId?: string
): Promise<{ data: SipStateRecord | null; error: any | null; tableUsed: string }> {
  const rowId = typeof rowIdOrClient === 'string' ? rowIdOrClient : (maybeRowId || '');
  if (!rowId) {
    const emptyErr = new Error('Keine rowId übergeben');
    return { data: null, error: emptyErr, tableUsed: SIP_DATABASE_TABLE };
  }

  let rawRecord: any = null;
  let readError: any = null;

  try {
    rawRecord = await pb.collection(SIP_DATABASE_TABLE).getOne(rowId, {
      requestKey: null,
      query: { _t: Date.now() },
    });
  } catch (err: any) {
    readError = err;
  }

  if (!readError && rawRecord) {
    const record = rawRecord as unknown as SipStateRecord;
    return { data: record, error: null, tableUsed: SIP_DATABASE_TABLE };
  }

  const status = readError ? readError.status : 0;
  if (status === 404) {
    const emptyPayload = {};
    const createObj = {
      id: rowId,
      payload: emptyPayload,
    };

    let createdRaw: any = null;
    let createError: any = null;

    try {
      createdRaw = await pb.collection(SIP_DATABASE_TABLE).create(createObj, {
        requestKey: null,
      });
    } catch (err: any) {
      createError = err;
      console.error(`[PocketBase Sync] Fehler beim Erstellen von Datensatz "${rowId}":`, err);
    }

    if (!createError && createdRaw) {
      const createdRecord = createdRaw as unknown as SipStateRecord;
      return { data: createdRecord, error: null, tableUsed: SIP_DATABASE_TABLE };
    }

    return { data: null, error: createError, tableUsed: SIP_DATABASE_TABLE };
  }

  if (readError) {
    console.error(`[PocketBase Sync] Fehler beim Laden von Datensatz "${rowId}":`, readError);
  }

  return { data: null, error: readError, tableUsed: SIP_DATABASE_TABLE };
}

/**
 * Universelles Upsert für SiP-Datensätze in die PocketBase-Collection sip_state.
 * Sequenzielle Logik ohne verschachtelte try-catch-Blöcke.
 */
export async function upsertSipRow(
  rowOrClient: any,
  maybeRow?: {
    id: string;
    payload: any;
    baseUpdated?: string;
  }
): Promise<{
  success: boolean;
  /** Ein anderes Gerät hat inzwischen gespeichert: neu laden, zusammenführen, erneut versuchen */
  conflict?: boolean;
  data?: any;
  error?: any;
  tableUsed: string;
}> {
  const row = (maybeRow || rowOrClient) as {
    id: string;
    payload: any;
    /** Serverstand (`updated`), auf dem die Änderung beruht */
    baseUpdated?: string;
  };

  if (!row || !row.id) {
    const invalidErr = new Error('Ungültiger Datensatz für Upsert');
    console.error('[PocketBase Sync] Upsert fehlgeschlagen:', invalidErr);
    return { success: false, error: invalidErr, tableUsed: SIP_DATABASE_TABLE };
  }

  const rowId = row.id;
  const actualPayload = row.payload !== undefined ? row.payload : {};
  const recordData = {
    id: rowId,
    payload: actualPayload,
  };

  const baseHeaders: Record<string, string> = row.baseUpdated
    ? { [SIP_BASE_HEADER]: row.baseUpdated }
    : {};

  let bodyStr = '';
  try {
    bodyStr = JSON.stringify(recordData);
  } catch (e) {
    bodyStr = '';
  }

  // Für kleine bis mittlere Payloads (< 60 KB, z.B. siplivestate000)
  // nutzen wir fetch mit keepalive: true, damit ein Seiten-Reload (F5) laufende Speicher-Requests NIEMALS abbricht!
  if (bodyStr && bodyStr.length < 60000 && typeof fetch === 'function') {
    // Token mitschicken, damit API-Regeln für angemeldete Konten auch hier greifen
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...baseHeaders,
    };
    if (pb.authStore.isValid) headers.Authorization = pb.authStore.token;

    let keepaliveRes: Response | null = null;
    let keepaliveErr: any = null;

    try {
      keepaliveRes = await fetch(
        `${POCKETBASE_URL}/api/collections/${SIP_DATABASE_TABLE}/records/${encodeURIComponent(rowId)}`,
        {
          method: 'PATCH',
          headers,
          body: bodyStr,
          keepalive: true,
        }
      );
    } catch (err: any) {
      keepaliveErr = err;
    }

    if (!keepaliveErr && keepaliveRes && keepaliveRes.ok) {
      const updatedRecord = (await keepaliveRes.json()) as SipStateRecord;
      return { success: true, data: updatedRecord, tableUsed: SIP_DATABASE_TABLE };
    }

    if (!keepaliveErr && keepaliveRes && keepaliveRes.status === 409) {
      return { success: false, conflict: true, tableUsed: SIP_DATABASE_TABLE };
    }

    if (!keepaliveErr && keepaliveRes && keepaliveRes.status === 404) {
      let createRes: Response | null = null;
      let createKeepaliveErr: any = null;
      try {
        createRes = await fetch(
          `${POCKETBASE_URL}/api/collections/${SIP_DATABASE_TABLE}/records`,
          {
            method: 'POST',
            headers,
            body: bodyStr,
            keepalive: true,
          }
        );
      } catch (err: any) {
        createKeepaliveErr = err;
      }

      if (!createKeepaliveErr && createRes && createRes.ok) {
        const createdRecord = (await createRes.json()) as SipStateRecord;
        return { success: true, data: createdRecord, tableUsed: SIP_DATABASE_TABLE };
      }
    }
  }

  let updatedRaw: any = null;
  let updateError: any = null;

  try {
    updatedRaw = await pb.collection(SIP_DATABASE_TABLE).update(rowId, recordData, {
      requestKey: null,
      headers: baseHeaders,
    });
  } catch (err: any) {
    updateError = err;
  }

  if (!updateError && updatedRaw) {
    const updatedRecord = updatedRaw as unknown as SipStateRecord;
    return { success: true, data: updatedRecord, tableUsed: SIP_DATABASE_TABLE };
  }

  const status = updateError ? updateError.status : 0;
  if (status === 409) {
    return { success: false, conflict: true, tableUsed: SIP_DATABASE_TABLE };
  }
  if (status === 404) {
    const createObj = {
      id: rowId,
      payload: actualPayload,
    };

    let createdRaw: any = null;
    let createError: any = null;

    try {
      createdRaw = await pb.collection(SIP_DATABASE_TABLE).create(createObj, {
        requestKey: null,
      });
    } catch (err: any) {
      createError = err;
      console.error(`[PocketBase Sync] Fehler beim Neuanlegen von Datensatz "${rowId}":`, err);
    }

    if (!createError && createdRaw) {
      const createdRecord = createdRaw as unknown as SipStateRecord;
      return { success: true, data: createdRecord, tableUsed: SIP_DATABASE_TABLE };
    }

    return { success: false, error: createError, tableUsed: SIP_DATABASE_TABLE };
  }

  if (updateError) {
    console.error(`[PocketBase Sync] Fehler beim Aktualisieren von Datensatz "${rowId}":`, updateError);
  }

  return { success: false, error: updateError, tableUsed: SIP_DATABASE_TABLE };
}
