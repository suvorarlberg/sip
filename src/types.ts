import {
  DEFAULT_ADMIN_PASSWORD_HASH,
  DEFAULT_STRATEGIE_PASSWORD_HASH,
} from './utils/passwordHash';

export interface MemberAccount {
  name: string;
  username: string;
  password: string;
  role?: 'mitglied' | 'gast' | 'presse' | 'strategie' | 'admin';
  isExternal?: boolean;
  isInternal?: boolean;
  /** ISO-String, wenn der Zugang zeitlich begrenzt ist */
  expiresAt?: string | null;
  /** Deaktivierte Konten dürfen sich nicht anmelden. */
  isDisabled?: boolean;
  createdAt?: string;
  notes?: string;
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
  adminPassword: string;
  strategiePassword: string;
  adminEmail?: string;
  totpSecret?: string;
  totpEnabled?: boolean;
  totpBackupCodes?: string[];
  allowedMembers: string[];
  memberAccounts: MemberAccount[];
  deletedUsernames?: string[];
  updatedAt?: string;
  pocketbaseUrl?: string;
  adminDashboardUsernames?: string[];
  roleTabAccess?: SipRoleTabAccess;
}

export const DEFAULT_ALLOWED_MEMBERS: string[] = [
  'Aaron Hammerer',
  'Amina Amann',
  'Angelina Fitsch',
  'Anton Loss',
  'Celil-Kaan Beler',
  'Chiara Forcher',
  'Elias Mantler',
  'Elias Mathis',
  'Elisabeth Himmer',
  'Emil Schmalfuss',
  'Emma Holzer',
  'Fabian Stauss',
  'Hannah Grabher',
  'Ian Hörburger',
  'Ismail Öztoprak',
  'Jeramis Dengel',
  'Josefine Müller',
  'Juliana Moosbrugger',
  'Kaspar Riedmann',
  'Katharina Nigg',
  'Leon Schwendinger',
  'Liljana Walser',
  'Marian Kolanovic',
  'Nick Klein',
  'Paulus Cukrowicz',
  'Rania Moosbrugger',
  'Simon Märker',
  'Sophia-Maria Thoma',
];

/** Salted SHA-256 Hashes der initialen SiP-Mitglieder-Passwörter (kein Klartext im Bundle) */
export const INITIAL_SIP_PASSWORDS_BY_NAME: Record<string, string> = {
  'Aaron Hammerer': 'sha256:6496e3e5f774e8872a5c63e1dc18d3bf22a489fd583b63f8efb4296f0e45267d',
  'Amina Amann': 'sha256:4f8949df5b0785643515170e00d4035f18d0d9fbd6a714fa87eef992e614ca5f',
  'Angelina Fitsch': 'sha256:d60ec6544b18a14721021eada4a23a299d9401f9a3bc12fd22184a679037f4b5',
  'Anton Loss': 'sha256:4a068fe40dc8c0ac63c6c504613f0b181e29042dbd6c4b20772130a9233cfa3e',
  'Celil-Kaan Beler': 'sha256:1c7d27e394211e4d1363f4954762c2c581518f29f8a49b02e1063e6760e7cd43',
  'Chiara Forcher': 'sha256:7dbdc5928b0da68562b2b6654f790327cb0593d5c2a5d18f763bafc70d31af6a',
  'Elias Mantler': 'sha256:e6af56255a2ff6769c0ad87e8b5320db88e753bcd291577ac2b2afc437a611ed',
  'Elias Mathis': 'sha256:1b899029aec08a1c3de4d1d93abbfe488683d98764e20621b3f292f2f427aae2',
  'Elisabeth Himmer': 'sha256:186f43ce33cc538e787f2bef87593bb8675ed5bbacea7a8147617d11a4612285',
  'Emil Schmalfuss': 'sha256:8446780733c99323021117ca0432041ea297a965dd68786713f4e001208330c2',
  'Emma Holzer': 'sha256:982b0c3156fe33e2615b5b713402ac1e75cfb07ec0b861ab1bd5d0924e9c65c4',
  'Fabian Stauss': 'sha256:787c74f94df49574cea5e68067a1cd5de3caaf16e22c1dced5ba79a820a36d3f',
  'Hannah Grabher': 'sha256:3de9e155d438f8bdb274872f535a11a1e112bce3bc77586c18e91b6e6cf17a84',
  'Ian Hörburger': 'sha256:cf6e04386256c68a22d2681c01ce97ec1dd7a5d68e9141f4ae6c6e1ed016b532',
  'Ismail Öztoprak': 'sha256:7d6176e7116c916fb697b3d6e994d5a8fa03c68918e7814d566269a91a105423',
  'Jeramis Dengel': 'sha256:819a5262d0da05b0a71436fb3b84e557d362058996a3b071d040b286eb3c2661',
  'Josefine Müller': 'sha256:e027ea51c340f9f1a3573fea8fa97db994344ed42a076dfaecaa3e430cbbe102',
  'Juliana Moosbrugger': 'sha256:038237ac7cc73c5ef4e77010c8961a8f2e625b7df038bb8db0546368c9777597',
  'Kaspar Riedmann': 'sha256:2cf56268323fe7814609afb7bc901ebb329d4baaa56f174edae3d8fc5c26761d',
  'Katharina Nigg': 'sha256:e8416371c86fecdc759d3fcbab8f798c05d5f9b8476498f8eafe0a4880860b03',
  'Leon Schwendinger': 'sha256:9f3412d9eaf266ffe656347d24c0248f285f20d178c654653bd36cc903812ea7',
  'Liljana Walser': 'sha256:018d65ef5e95a7e2271c13f84bebfabfc1d7a2e40a7579fee830a2b83133f0e4',
  'Marian Kolanovic': 'sha256:48fe49a1d2be953a8900ebc6a1bd001afefd20523e2325af4e063a438d495629',
  'Nick Klein': 'sha256:8dbb2fa75ace707bb0537b180583280c80a204c7846835ed06997f1c75d35cb5',
  'Paulus Cukrowicz': 'sha256:20bf0faf43ec6e8688da6bb57ee51be8a3c362ffc5cf73242ea7b5115c6c71d7',
  'Rania Moosbrugger': 'sha256:749d0edfaae085d56dba66b928cb0a28ee9a1001519c12026b728d9e826f992f',
  'Simon Märker': 'sha256:dc36df35445f941b5a8ee2150621e669eeb6e69dd9c409a4dc980da9c433fa86',
  'Sophia-Maria Thoma': 'sha256:d7af81816fc065d558f46ef29946803cb91b21df65fa553be9993dc67f120b94',
};

export function buildMemberUsername(fullName: string): string {
  const cleaned = fullName
    .trim()
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const words = cleaned
    .split(/\s+/)
    .map((w) =>
      w
        .replace(/[^a-z0-9-]+/g, '')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, ''),
    )
    .filter(Boolean);

  if (words.length === 0) return 'mitglied@schuelerunion.at';
  if (words.length === 1) return `${words[0]}@schuelerunion.at`;

  const lastName = words[words.length - 1];
  const firstNames = words.slice(0, -1).join('-');
  return `${firstNames}.${lastName}@schuelerunion.at`;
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

export function generateRandomMemberPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let result = 'SIP-';
  for (let i = 0; i < 4; i++) result += chars.charAt(Math.floor(Math.random() * chars.length));
  result += '-';
  for (let i = 0; i < 2; i++) result += chars.charAt(Math.floor(Math.random() * chars.length));
  return result;
}

export function isAccountExpired(account: MemberAccount): boolean {
  if (!account.expiresAt) return false;
  return new Date(account.expiresAt).getTime() < Date.now();
}

export const DEFAULT_SIP_SETTINGS: AppSettings = {
  clubName: 'Schüler:innenparlament (SiP)',
  adminPassword: DEFAULT_ADMIN_PASSWORD_HASH,
  strategiePassword: DEFAULT_STRATEGIE_PASSWORD_HASH,
  adminEmail: '',
  totpSecret: '',
  totpEnabled: false,
  totpBackupCodes: [],
  allowedMembers: DEFAULT_ALLOWED_MEMBERS,
  adminDashboardUsernames: [],
  memberAccounts: DEFAULT_ALLOWED_MEMBERS.map((name) => ({
    name,
    username: buildMemberUsername(name),
    password: INITIAL_SIP_PASSWORDS_BY_NAME[name] || generateRandomMemberPassword(),
    role: 'mitglied',
    isExternal: false,
    expiresAt: null,
  })),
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
