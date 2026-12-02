import { useEffect, useState } from 'react';
import { errorStatus, pb, POCKETBASE_URL, responseField } from './pocketbaseSync';

/** Wartungsmodus. Liegt auf dem Server, damit Admins ihn ohne neue App-Version schalten können. */
export interface MaintenanceState {
  active: boolean;
  message: string;
}

const RECORD_URL = `${POCKETBASE_URL}/api/collections/sip_maintenance/records/sipwartung00000`;
const CACHE_KEY = 'sip_maintenance_v1';
const POLL_MS = 60_000;

/** Solange der Server noch nichts gesagt hat, bleibt die Wartung an. So war es bisher auch. */
const FALLBACK: MaintenanceState = { active: true, message: '' };

function readCache(): MaintenanceState {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (saved && typeof saved.active === 'boolean') {
      return { active: saved.active, message: String(saved.message ?? '') };
    }
  } catch {
    // Gespeicherte Daten sind unlesbar: ohne sie weiterarbeiten.
  }
  return FALLBACK;
}

let current: MaintenanceState = readCache();
const listeners = new Set<(state: MaintenanceState) => void>();

function publish(next: MaintenanceState) {
  if (next.active === current.active && next.message === current.message) return;
  current = next;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(next));
  } catch {
    // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
  }
  listeners.forEach((listener) => listener(next));
}

/** Liest den Stand vom Server. Ohne Anmeldung, weil die Wartungsseite davor erscheint. */
export async function loadMaintenance(): Promise<MaintenanceState> {
  try {
    const response = await fetch(RECORD_URL, { cache: 'no-store' });
    if (response.ok) {
      const record = await response.json();
      publish({ active: Boolean(record.active), message: String(record.message ?? '') });
    }
  } catch (err) {
    console.warn('Wartungsmodus konnte nicht geladen werden:', err);
  }
  return current;
}

export type MaintenanceError = 'password' | 'locked' | 'forbidden' | 'network';

/** Schaltet den Wartungsmodus oder ändert den Text. Der Server prüft das Passwort. */
export async function saveMaintenance(
  password: string,
  changes: Partial<MaintenanceState>,
): Promise<{ ok: true; state: MaintenanceState } | { ok: false; error: MaintenanceError }> {
  try {
    const result = await pb.send('/api/sip/maintenance', {
      method: 'POST',
      body: { password, ...changes },
      requestKey: null,
    });
    const state = { active: Boolean(result.active), message: String(result.message ?? '') };
    publish(state);
    return { ok: true, state };
  } catch (err) {
    const reason = responseField(err, 'sipMaintenance');
    if (reason === 'password' || reason === 'locked') return { ok: false, error: reason };
    const status = errorStatus(err);
    if (status === 401 || status === 403) return { ok: false, error: 'forbidden' };
    return { ok: false, error: 'network' };
  }
}

/** Aktueller Stand. Fragt den Server beim Start, jede Minute und wenn das Fenster wieder aktiv wird. */
export function useMaintenance(): MaintenanceState {
  const [state, setState] = useState(current);
  useEffect(() => {
    listeners.add(setState);
    setState(current);
    void loadMaintenance();
    const timer = setInterval(() => void loadMaintenance(), POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void loadMaintenance();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      listeners.delete(setState);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return state;
}
