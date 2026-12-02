import { isAccountExpired, MemberAccount, normalizeUsernameForComparison } from '../types';
import type { RecordModel } from 'pocketbase';
import { errorStatus, pb, responseField } from './pocketbaseSync';

export const PB_USERS_COLLECTION = 'users';
/** Standard-Mindestlänge für Passwörter in PocketBase */
export const PB_MIN_PASSWORD_LENGTH = 8;

const INVALID_LOGIN = 'Benutzername oder Passwort ist falsch. Bitte versuch es noch einmal.';
const ROLES = ['admin', 'strategie', 'mitglied', 'gast'];

/** Kurzformen wie „admin“ oder „vorname.nachname“ in die E-Mail-Adresse des Kontos umwandeln */
function toPocketBaseEmail(username: string): string {
  const raw = username.trim();
  const lower = raw.toLowerCase();
  if (lower === 'administrator') return 'admin@schuelerunion.at';
  if (lower === 'strategieführung' || lower === 'leitung') return 'strategie@schuelerunion.at';
  return raw.includes('@') ? lower : `${normalizeUsernameForComparison(raw)}@schuelerunion.at`;
}

function recordToAccount(record: RecordModel): MemberAccount {
  // Die Rolle kommt ausschließlich vom Server. Ohne gültige Rolle gibt es nur Mitgliedsrechte.
  const role: MemberAccount['role'] = ROLES.includes(record.role) ? record.role : 'mitglied';
  return {
    id: record.id,
    name: record.name || record.email || 'Unbekannt',
    username: record.email || '',
    role,
    isExternal: Boolean(record.isExternal || role === 'gast'),
    expiresAt: record.expiresAt || null,
    isDisabled: Boolean(record.isDisabled),
    createdAt: record.created,
  };
}

function getBlockedReason(account: MemberAccount): string | null {
  if (account.isDisabled) {
    return 'Dieser Account wurde deaktiviert. Bitte wende dich an die Administration.';
  }
  if (isAccountExpired(account)) {
    const expDate = new Date(account.expiresAt!).toLocaleString('de-AT', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    return `Dieser Zugang ist am ${expDate} Uhr abgelaufen. Bitte wende dich an die Administration für eine Verlängerung.`;
  }
  return null;
}

export interface PocketBaseLoginResult {
  account?: MemberAccount;
  /** Passwort stimmt, der Server verlangt noch einen App- oder Notfallcode */
  needsCode?: boolean;
  /** Der Superuser hat für dieses Konto gerade eine neue 2FA-Einrichtung erlaubt */
  setupAllowed?: boolean;
  /** Das Passwort stimmt, ist aber nur vorläufig und muss zuerst geändert werden */
  mustChangePassword?: boolean;
  errorReason?: string;
}

function describeTwoFactorError(reason: unknown): string {
  switch (reason) {
    case 'locked':
      return 'Zu viele falsche Eingaben. Bitte versuche es in 15 Minuten erneut.';
    case 'password':
      return 'Das Passwort ist falsch.';
    case 'setup_required':
      return 'Für dieses Admin-Konto ist noch keine 2FA eingerichtet. Bitte den PocketBase-Superuser, die Einrichtung freizugeben, und melde dich dann noch einmal an.';
    case 'used':
      return 'Dieser Code wurde schon benutzt. Bitte warte auf den nächsten.';
    case 'expired':
      return 'Die Einrichtung ist abgelaufen. Bitte beginne noch einmal von vorn.';
    case 'too_many':
      return 'Es sind höchstens 5 Geräte möglich. Entferne zuerst eines, das du nicht mehr brauchst.';
    case 'last_device':
      return 'Das letzte Gerät kannst du nicht entfernen. Füge zuerst ein anderes hinzu.';
    case 'not_found':
      return 'Dieses Gerät gibt es nicht mehr. Bitte lade die Seite neu.';
    case 'not_allowed':
      return 'Die Freigabe ist abgelaufen oder wurde schon benutzt. Bitte den PocketBase-Superuser um eine neue.';
    default:
      return 'Dieser Code stimmt nicht. Prüfe, ob du den richtigen Eintrag in der App verwendest.';
  }
}

/** Einziger Anmeldeweg: PocketBase-Collection `users`. Bei Erfolg liegt das Token in `pb.authStore`. */
export async function authenticateWithPocketBaseUsers(
  rawUser: string,
  plainPassword: string,
  twoFactorCode?: string,
): Promise<PocketBaseLoginResult> {
  try {
    const { record } = await pb
      .collection(PB_USERS_COLLECTION)
      .authWithPassword(toPocketBaseEmail(rawUser), plainPassword, {
        requestKey: null,
        headers: twoFactorCode ? { 'X-SiP-2FA': twoFactorCode.trim() } : {},
      });
    const account = recordToAccount(record);
    const blockedReason = getBlockedReason(account);
    if (blockedReason) {
      pb.authStore.clear();
      return { errorReason: blockedReason };
    }
    return { account };
  } catch (err) {
    pb.authStore.clear();
    if (responseField(err, 'sipPassword') === 'change_required')
      return { mustChangePassword: true };
    const reason = responseField(err, 'sip2fa');
    const setupAllowed = Boolean(responseField(err, 'setupAllowed'));
    if (reason === 'required') return { needsCode: true, setupAllowed };
    if (reason === 'invalid' || reason === 'used') {
      return { needsCode: true, setupAllowed, errorReason: describeTwoFactorError(reason) };
    }
    if (reason === 'setup_required' && setupAllowed) return { setupAllowed };
    if (reason) return { errorReason: describeTwoFactorError(reason), setupAllowed };
    const status = errorStatus(err);
    if (status === 0 || status >= 500) {
      return {
        errorReason: 'Der Server ist gerade nicht erreichbar. Bitte versuche es später erneut.',
      };
    }
    if (status === 429) {
      return { errorReason: 'Zu viele Anmeldeversuche. Bitte warte kurz und versuche es erneut.' };
    }
    return { errorReason: INVALID_LOGIN };
  }
}

/**
 * Prüft das gespeicherte Token beim Server und holt den aktuellen Kontostand (Rolle, Sperre, Ablauf).
 * Nur bei einem Verbindungsfehler gilt vorübergehend der zuletzt bekannte Stand.
 */
export async function refreshPocketBaseSession(): Promise<MemberAccount | null> {
  if (!pb.authStore.isValid || pb.authStore.record?.collectionName !== PB_USERS_COLLECTION) {
    pb.authStore.clear();
    return null;
  }
  let record: RecordModel = pb.authStore.record;
  try {
    record = (await pb.collection(PB_USERS_COLLECTION).authRefresh({ requestKey: null })).record;
  } catch (err) {
    const status = errorStatus(err);
    if (status !== 0 && status !== 429 && status < 500) {
      pb.authStore.clear();
      return null;
    }
  }
  const account = recordToAccount(record);
  if (getBlockedReason(account)) {
    pb.authStore.clear();
    return null;
  }
  return account;
}

/** Lädt alle Konten, die das angemeldete Konto laut List-Regel sehen darf. */
export async function listPocketBaseUsers(): Promise<MemberAccount[]> {
  const records = await pb
    .collection(PB_USERS_COLLECTION)
    .getFullList({ sort: 'name', requestKey: null });
  return records.map(recordToAccount);
}

export async function createPocketBaseUser(
  account: Omit<MemberAccount, 'id'>,
  password: string,
): Promise<void> {
  await pb.collection(PB_USERS_COLLECTION).create(
    {
      email: toPocketBaseEmail(account.username),
      emailVisibility: false,
      name: account.name,
      role: account.role || 'mitglied',
      isExternal: Boolean(account.isExternal),
      isDisabled: Boolean(account.isDisabled),
      expiresAt: account.expiresAt || '',
      password,
      passwordConfirm: password,
    },
    { requestKey: null },
  );
}

export async function updatePocketBaseUser(
  id: string,
  changes: Partial<Pick<MemberAccount, 'role' | 'isDisabled' | 'expiresAt'>>,
): Promise<void> {
  const payload: Record<string, unknown> = { ...changes };
  if ('expiresAt' in changes) payload.expiresAt = changes.expiresAt || '';
  await pb.collection(PB_USERS_COLLECTION).update(id, payload, { requestKey: null });
}

/** Benötigt die Manage-Regel der Collection, weil das alte Passwort nicht mitgeschickt wird. */
export async function setPocketBaseUserPassword(id: string, password: string): Promise<void> {
  await pb
    .collection(PB_USERS_COLLECTION)
    .update(id, { password, passwordConfirm: password }, { requestKey: null });
}

export async function deletePocketBaseUser(id: string): Promise<void> {
  await pb.collection(PB_USERS_COLLECTION).delete(id, { requestKey: null });
}

export function clearPocketBaseAuth(): void {
  pb.authStore.clear();
}

export interface TwoFactorDevice {
  id: string;
  name: string;
  /** Leer beim Gerät aus der Zeit vor „mehrere Geräte“ */
  created: string;
}

export interface TwoFactorStatus {
  enabled: boolean;
  codesLeft: number;
  devices?: TwoFactorDevice[];
}

/** Ab so vielen übrigen Notfallcodes erinnert die App daran, neue zu erstellen. */
export const LOW_BACKUP_CODES = 3;

async function sendTwoFactorRequest<T>(path: string, body: Record<string, string>): Promise<T> {
  try {
    return await pb.send<T>(`/api/sip/2fa/${path}`, { method: 'POST', body, requestKey: null });
  } catch (err) {
    const reason = responseField(err, 'sip2fa');
    throw new Error(
      reason ? describeTwoFactorError(reason) : 'Der Server konnte die Anfrage nicht ausführen.',
    );
  }
}

/** Schlägt fehl, solange die 2FA-Hooks nicht auf dem Server installiert sind. */
export function getTwoFactorStatus(): Promise<TwoFactorStatus> {
  return pb.send<TwoFactorStatus>('/api/sip/2fa', { method: 'GET', requestKey: null });
}

export function startDeviceSetup(name: string, password: string, code: string) {
  return sendTwoFactorRequest<{ secret: string }>('devices/start', { name, password, code });
}

export function confirmDeviceSetup(code: string) {
  return sendTwoFactorRequest<{ codes: string[]; loggedOut: boolean }>('devices/confirm', { code });
}

export function removeTwoFactorDevice(id: string, password: string, code: string) {
  return sendTwoFactorRequest<{ loggedOut: boolean }>('devices/remove', { id, password, code });
}

export function regenerateBackupCodes(code: string) {
  return sendTwoFactorRequest<{ codes: string[] }>('codes', { code });
}

/** Wiederherstellung nach Freigabe durch den Superuser. Dabei entsteht keine Anmeldung. */
export function startRecovery(rawUser: string, password: string, name: string) {
  const identity = toPocketBaseEmail(rawUser);
  return sendTwoFactorRequest<{ secret: string }>('recovery/start', { identity, password, name });
}

export function confirmRecovery(rawUser: string, password: string, code: string) {
  const identity = toPocketBaseEmail(rawUser);
  return sendTwoFactorRequest<{ codes: string[] }>('recovery/confirm', {
    identity,
    password,
    code,
  });
}

/** Muss zu MIN_LENGTH in server/pb_hooks/sip_password_lib.js passen */
export const OWN_PASSWORD_MIN_LENGTH = 10;

/** Ersetzt ein vorläufiges Passwort. Gibt eine Fehlermeldung zurück oder null, wenn es geklappt hat. */
export async function changeTemporaryPassword(
  rawUser: string,
  oldPassword: string,
  newPassword: string,
): Promise<string | null> {
  try {
    await pb.send('/api/sip/password', {
      method: 'POST',
      body: { identity: toPocketBaseEmail(rawUser), oldPassword, newPassword },
      requestKey: null,
    });
    return null;
  } catch (err) {
    switch (responseField(err, 'sipPassword')) {
      case 'too_short':
        return `Das neue Passwort muss mindestens ${OWN_PASSWORD_MIN_LENGTH} Zeichen haben.`;
      case 'too_long':
        return 'Das neue Passwort ist zu lang. Bitte wähle ein kürzeres.';
      case 'same':
        return 'Bitte wähle ein anderes Passwort als das vorläufige.';
      case 'spaces':
        return 'Das Passwort darf nicht mit einem Leerzeichen anfangen oder aufhören.';
      case 'invalid':
        return 'Das vorläufige Passwort gilt nicht mehr. Bitte melde dich noch einmal an.';
      default:
        return 'Das Passwort konnte nicht geändert werden. Bitte versuche es später noch einmal.';
    }
  }
}
