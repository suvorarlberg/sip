export interface MemberAccount {
  /** Datensatz-ID in der PocketBase-Collection `users` */
  id: string;
  name: string;
  /** E-Mail-Adresse in PocketBase */
  username: string;
  role?: 'mitglied' | 'gast' | 'strategie' | 'admin';
  isExternal?: boolean;
  /** ISO-String, wenn der Zugang zeitlich begrenzt ist */
  expiresAt?: string | null;
  /** Deaktivierte Konten dürfen sich nicht anmelden. */
  isDisabled?: boolean;
  createdAt?: string;
}

export interface SipStateRecord<T = any> {
  id: string;
  payload: T;
  created?: string;
  updated?: string;
  collectionId?: string;
  collectionName?: string;
}

export interface AppSettings {
  clubName: string;
  /** Aus PocketBase geladen, wird nie lokal gespeichert */
  memberAccounts: MemberAccount[];
  pocketbaseUrl?: string;
  roleTabAccess?: SipRoleTabAccess;
}

export function normalizeUsernameForComparison(rawUsername: string): string {
  return rawUsername
    .trim()
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '');
}

/** Konten für Personenlisten (Admin-Bereich, Zuweisen). Admins gehören nie dazu, siehe sip_admin_protect.pb.js */
export function getManageableAccounts(accounts: MemberAccount[]): MemberAccount[] {
  return accounts.filter((account) => account.role !== 'admin');
}

/** Zufälliges Passwort, z. B. SIP-aB3d-Ef5g-Hj7k. Ohne leicht verwechselbare Zeichen. */
export function generateRandomMemberPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const limit = 256 - (256 % chars.length); // gleichmäßige Verteilung
  let random = '';
  while (random.length < 12) {
    for (const byte of crypto.getRandomValues(new Uint8Array(24))) {
      if (byte < limit && random.length < 12) random += chars[byte % chars.length];
    }
  }
  return `SIP-${random.match(/.{4}/g)!.join('-')}`;
}

export function isAccountExpired(account: MemberAccount): boolean {
  if (!account.expiresAt) return false;
  return new Date(account.expiresAt).getTime() < Date.now();
}

export const DEFAULT_SIP_SETTINGS: AppSettings = {
  clubName: 'Schüler:innenparlament (SiP)',
  memberAccounts: [],
  pocketbaseUrl: 'https://api.sip.schuelerunion-vorarlberg.at',
};

export type SipRoleKey = 'admin' | 'strategie' | 'mitglied' | 'gast';

export type SipSubTab = 'antraege' | 'past_antraege' | 'drive' | 'memes' | 'archive' | 'go';

export type SipTabPermission = {
  visible: boolean;
  editable: boolean;
};

export type SipRoleTabAccess = Record<SipRoleKey, Record<SipSubTab, SipTabPermission>>;

export const defaultRoleTabAccess: SipRoleTabAccess = {
  admin: {
    antraege: { visible: true, editable: true },
    past_antraege: { visible: true, editable: true },
    drive: { visible: true, editable: true },
    memes: { visible: true, editable: true },
    archive: { visible: true, editable: true },
    go: { visible: true, editable: true },
  },
  strategie: {
    antraege: { visible: true, editable: true },
    past_antraege: { visible: true, editable: true },
    drive: { visible: true, editable: true },
    memes: { visible: true, editable: true },
    archive: { visible: true, editable: true },
    go: { visible: true, editable: true },
  },
  mitglied: {
    antraege: { visible: true, editable: true },
    past_antraege: { visible: true, editable: false },
    drive: { visible: false, editable: false },
    memes: { visible: true, editable: false },
    archive: { visible: false, editable: false },
    go: { visible: false, editable: false },
  },
  gast: {
    antraege: { visible: true, editable: false },
    past_antraege: { visible: false, editable: false },
    drive: { visible: false, editable: false },
    memes: { visible: false, editable: false },
    archive: { visible: false, editable: false },
    go: { visible: false, editable: false },
  },
};
