import { defaultRoleTabAccess, SipRoleKey, SipRoleTabAccess, SipSubTab } from '../types';
import { pb } from './pocketbaseSync';

/** Einstellungen, die für alle Geräte gelten. Liegen in PocketBase (sip_settings). */
const COLLECTION = 'sip_settings';
const RECORD_ID = 'sipsettings0000';

/** Nur gültige Werte übernehmen. Fehlendes ergänzt die Voreinstellung. */
export function normalizeRoleTabAccess(value: unknown): SipRoleTabAccess | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, Record<string, { visible?: unknown; editable?: unknown }>>;
  const result = structuredClone(defaultRoleTabAccess);
  let found = false;
  for (const role of Object.keys(result) as SipRoleKey[]) {
    for (const tab of Object.keys(result[role]) as SipSubTab[]) {
      const saved = input[role]?.[tab];
      if (saved && typeof saved.visible === 'boolean' && typeof saved.editable === 'boolean') {
        result[role][tab] = { visible: saved.visible, editable: saved.visible && saved.editable };
        found = true;
      }
    }
  }
  return found ? result : null;
}

/** Liest die sichtbaren Bereiche. `null`, wenn nichts gespeichert oder der Server nicht erreichbar ist. */
export async function loadRoleTabAccess(): Promise<SipRoleTabAccess | null> {
  try {
    const record = await pb.collection(COLLECTION).getOne(RECORD_ID, { requestKey: null });
    return normalizeRoleTabAccess(record.roleTabAccess);
  } catch (err) {
    console.warn('Sichtbare Bereiche konnten nicht vom Server geladen werden:', err);
    return null;
  }
}

/** Speichert die sichtbaren Bereiche für alle Geräte. Das darf nur ein Admin. */
export async function saveRoleTabAccess(access: SipRoleTabAccess): Promise<void> {
  await pb
    .collection(COLLECTION)
    .update(RECORD_ID, { roleTabAccess: access }, { requestKey: null });
}
