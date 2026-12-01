import React, { useState, useMemo } from 'react';
import {
  Users,
  UserPlus,
  ShieldCheck,
  Clock,
  Key,
  Copy,
  Check,
  Trash2,
  RefreshCw,
  Search,
  Settings,
  Star,
  StarOff,
  X,
} from 'lucide-react';
import {
  AppSettings,
  defaultRoleTabAccess,
  generateRandomMemberPassword,
  isAccountExpired,
  MemberAccount,
  SipRoleKey,
  SipSubTab,
} from '../types';
import { comparePeopleByLastName } from '../sip/utils/sortPeople';
import { buildCredentialsText } from '../utils/credentials';
import { AdminBulkPasswords } from './admin/AdminBulkPasswords';
import { AdminCreateUserModal } from './admin/AdminModals';
import { AdminSecurityAnd2FASection } from './admin/AdminSecurityAnd2FASection';
import { AdminRolePermissionsSection } from './admin/AdminRolePermissionsSection';
import {
  createPocketBaseUser,
  deletePocketBaseUser,
  PB_MIN_PASSWORD_LENGTH,
  setPocketBaseUserPassword,
  updatePocketBaseUser,
} from '../utils/pocketbaseAuth';

interface SipAdminViewProps {
  settings: AppSettings;
  onUpdateSettings: (changes: Pick<AppSettings, 'roleTabAccess'>) => void;
  onReloadAccounts: () => Promise<void>;
  onLogout: () => void;
}

function describeError(err: any): string {
  const status = err?.status ?? 0;
  if (status === 0) return 'Server nicht erreichbar.';
  if (status === 403 || status === 404) return 'Der Server hat die Änderung nicht erlaubt (API-Regeln prüfen).';
  const details = Object.entries(err?.response?.data ?? {})
    .map(([field, value]: [string, any]) => `${field}: ${value?.message ?? 'ungültig'}`)
    .join(', ');
  return details || err?.message || 'Unbekannter Fehler.';
}

export const SipAdminView: React.FC<SipAdminViewProps> = ({
  settings,
  onUpdateSettings,
  onReloadAccounts,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<'users' | 'settings' | 'permissions'>('users');
  // Nur in dieser Ansicht neu gesetzte Passwörter, damit man sie einmal weitergeben kann
  const [newPasswords, setNewPasswords] = useState<Record<string, string>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<
    'ALL' | 'STRATEGIE' | 'MEMBER' | 'INTERNAL' | 'EXTERNAL' | 'EXPIRED'
  >('ALL');
  const [accountStatusScope, setAccountStatusScope] = useState<'all' | 'category' | 'individual'>(
    'all',
  );
  const [accountStatusCategory, setAccountStatusCategory] = useState<
    'gast' | 'mitglied' | 'strategie'
  >('gast');
  const [accountStatusSearch, setAccountStatusSearch] = useState('');
  const [selectedStatusUsernames, setSelectedStatusUsernames] = useState<string[]>([]);

  // Modal für neuen Zugang
  const [showAddModal, setShowAddModal] = useState(false);
  const [showBulkPasswords, setShowBulkPasswords] = useState(false);
  const [showBulkGuestExpirationModal, setShowBulkGuestExpirationModal] = useState(false);
  const [bulkGuestExpirationValue, setBulkGuestExpirationValue] = useState('');
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState(generateRandomMemberPassword());
  const [newRole, setNewRole] = useState<'gast' | 'mitglied' | 'strategie'>('gast');
  const [expirationPreset, setExpirationPreset] = useState<
    'never' | '2h' | '6h' | '12h' | '24h' | '48h' | 'custom'
  >('12h');
  const [customExpiresAt, setCustomExpiresAt] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingPasswordUser, setEditingPasswordUser] = useState<string | null>(null);
  const [editingPasswordValue, setEditingPasswordValue] = useState('');
  const [editingExpirationUser, setEditingExpirationUser] = useState<string | null>(null);
  const [editingExpirationValue, setEditingExpirationValue] = useState('');
  const [deletingUsername, setDeletingUsername] = useState<string | null>(null);

  // Settings state (General)
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  function showBanner(msg: string) {
    setBannerMessage(msg);
    setTimeout(() => {
      setBannerMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  }

  /** Führt eine Änderung auf dem Server aus und lädt danach die Konten neu. */
  async function runAccountChange(
    change: () => Promise<void>,
    successMessage: string,
  ): Promise<boolean> {
    let succeeded = true;
    let message = successMessage;
    try {
      await change();
    } catch (err) {
      console.error('[PocketBase Users] Änderung fehlgeschlagen:', err);
      succeeded = false;
      message = `Fehler: ${describeError(err)}`;
    }
    try {
      await onReloadAccounts();
    } catch (err) {
      console.error('[PocketBase Users] Kontenliste konnte nicht neu geladen werden:', err);
      message += ' Die Kontenliste konnte nicht neu geladen werden.';
    }
    showBanner(message);
    return succeeded;
  }

  /** Mehrere Konten ändern. Bricht nicht beim ersten Fehler ab, meldet aber, wie viele fehlgeschlagen sind. */
  async function updateMany(
    accounts: MemberAccount[],
    changes: Parameters<typeof updatePocketBaseUser>[1],
  ) {
    let failed = 0;
    let lastError: unknown = null;
    for (const account of accounts) {
      try {
        await updatePocketBaseUser(account.id, changes);
      } catch (err) {
        failed++;
        lastError = err;
      }
    }
    if (failed > 0) {
      throw new Error(
        `${failed} von ${accounts.length} Konten nicht geändert. ${describeError(lastError)}`,
      );
    }
  }

  function getAccountCategory(acc: MemberAccount): string {
    if (acc.role === 'strategie') return 'Strategieführung';
    if (acc.isExternal || acc.role === 'gast') return 'Externe Gäste';
    if (acc.role === 'admin') return 'Administratoren';
    return 'Mitglieder';
  }
  // Filtered accounts
  const filteredAccounts = useMemo(() => {
    return settings.memberAccounts
      .filter((acc) => {
        const isExp = isAccountExpired(acc);

        if (roleFilter === 'STRATEGIE' && acc.role !== 'strategie') return false;
        if (roleFilter === 'MEMBER' && (acc.isExternal || acc.role === 'strategie')) return false;
        if (roleFilter === 'INTERNAL' && acc.role !== 'mitglied') return false;
        if (roleFilter === 'EXTERNAL' && (!acc.isExternal || isExp)) return false;
        if (roleFilter === 'EXPIRED' && !isExp) return false;

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return (
            acc.name.toLowerCase().includes(q) ||
            acc.username.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (roleFilter === 'EXPIRED') {
          const categoryOrder = [
            'Externe Gäste',
            'Mitglieder',
            'Strategieführung',
            'Administratoren',
          ];
          const categoryDifference =
            categoryOrder.indexOf(getAccountCategory(a)) -
            categoryOrder.indexOf(getAccountCategory(b));

          if (categoryDifference !== 0) return categoryDifference;
        }

        // Pro Kategorie erst nicht deaktivierte, dann deaktivierte Accounts;
        // innerhalb der Gruppen alphabetisch sortieren.
        const disabledDifference = Number(Boolean(a.isDisabled)) - Number(Boolean(b.isDisabled));
        return disabledDifference || comparePeopleByLastName(a.name, b.name);
      });
  }, [settings.memberAccounts, roleFilter, searchQuery]);

  function calculateExpiresAt(preset: string, customDate: string): string | null {
    if (preset === 'never') return null;
    if (preset === 'custom') return customDate ? new Date(customDate).toISOString() : null;

    const now = Date.now();
    let ms = 0;
    if (preset === '2h') ms = 2 * 3600 * 1000;
    else if (preset === '6h') ms = 6 * 3600 * 1000;
    else if (preset === '12h') ms = 12 * 3600 * 1000;
    else if (preset === '24h') ms = 24 * 3600 * 1000;
    else if (preset === '48h') ms = 48 * 3600 * 1000;

    return new Date(now + ms).toISOString();
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) return;

    let cleanUser = newUsername.trim();
    if (!cleanUser) {
      cleanUser =
        cleanName
          .toLowerCase()
          .replace(/ä/g, 'ae')
          .replace(/ö/g, 'oe')
          .replace(/ü/g, 'ue')
          .replace(/ß/g, 'ss')
          .replace(/[^a-z0-9]+/g, '.') + (newRole === 'gast' ? '@gast.sip' : '@schuelerunion.at');
    }

    const expiresAt = calculateExpiresAt(expirationPreset, customExpiresAt);

    const password = newPassword.trim() || generateRandomMemberPassword();
    if (password.length < PB_MIN_PASSWORD_LENGTH) {
      showBanner(`Das Passwort muss mindestens ${PB_MIN_PASSWORD_LENGTH} Zeichen haben.`);
      return;
    }

    const ok = await runAccountChange(
      () =>
        createPocketBaseUser(
          {
            name: cleanName,
            username: cleanUser,
            role: newRole,
            isExternal: newRole === 'gast',
            expiresAt,
          },
          password,
        ),
      `Zugang für „${cleanName}“ erfolgreich erstellt!`,
    );
    if (!ok) return;

    const savedUsername = cleanUser.includes('@') ? cleanUser : `${cleanUser}@schuelerunion.at`;
    setNewPasswords((prev) => ({ ...prev, [savedUsername.toLowerCase()]: password }));
    setNewName('');
    setNewUsername('');
    setNewPassword(generateRandomMemberPassword());
    setShowAddModal(false);
  }

  async function handleToggleStrategieRole(username: string) {
    const target = settings.memberAccounts.find((a) => a.username === username);
    if (!target) return;
    if (target.role === 'admin') {
      showBanner('Die Rolle von Admin-Konten kann nur im PocketBase-Dashboard geändert werden.');
      return;
    }
    const nextRole = target.role === 'strategie' ? 'mitglied' : 'strategie';
    await runAccountChange(
      () => updatePocketBaseUser(target.id, { role: nextRole }),
      nextRole === 'strategie'
        ? `„${target.name}“ wurde zur Strategieführung ernannt!`
        : `Strategieführungs-Rolle für „${target.name}“ aufgehoben.`,
    );
  }

  function getAccountStatusTargets() {
    // Admin-Zugänge werden durch diese Massenaktion nicht deaktiviert.
    const accounts = settings.memberAccounts.filter((account) => account.role !== 'admin');

    if (accountStatusScope === 'all') return accounts;

    if (accountStatusScope === 'individual') {
      return accounts.filter((account) => selectedStatusUsernames.includes(account.username));
    }

    return accounts.filter((account) => {
      switch (accountStatusCategory) {
        case 'gast':
          return account.isExternal || account.role === 'gast';
        case 'mitglied':
          return !account.isExternal && account.role === 'mitglied';
        case 'strategie':
          return account.role === 'strategie';
      }
    });
  }

  async function handleSetAccountsDisabled(disabled: boolean) {
    const targets = getAccountStatusTargets().filter(
      (account) => Boolean(account.isDisabled) !== disabled,
    );

    if (targets.length === 0) {
      showBanner('Für die Auswahl gibt es keine zu ändernden Konten.');
      return;
    }

    const action = disabled ? 'deaktivieren' : 'reaktivieren';
    if (!window.confirm(`${targets.length} Konto/Konten wirklich ${action}?`)) return;

    await runAccountChange(
      () => updateMany(targets, { isDisabled: disabled }),
      `${targets.length} Konto/Konten ${disabled ? 'deaktiviert' : 'reaktiviert'}.`,
    );
  }

  async function handleDeleteUser(username: string) {
    const target = settings.memberAccounts.find((a) => a.username === username);
    if (!target) return;
    if (target.role === 'admin') {
      showBanner('Admin-Konten können nur im PocketBase-Dashboard gelöscht werden.');
      return;
    }
    if (!confirm('Diesen Benutzerzugang wirklich unwiderruflich löschen?')) return;

    setDeletingUsername(username);
    await runAccountChange(() => deletePocketBaseUser(target.id), 'Benutzerzugang gelöscht.');
    setDeletingUsername((prev) => (prev === username ? null : prev));
  }

  async function handleExtendUser(username: string, additionalHours: number) {
    const target = settings.memberAccounts.find((a) => a.username === username);
    if (!target) return;
    const baseTime =
      target.expiresAt && !isAccountExpired(target)
        ? new Date(target.expiresAt).getTime()
        : Date.now();
    const expiresAt = new Date(baseTime + additionalHours * 3600 * 1000).toISOString();
    await runAccountChange(
      () => updatePocketBaseUser(target.id, { expiresAt }),
      `Gültigkeit um +${additionalHours} Stunden verlängert.`,
    );
  }

  function toDateTimeLocal(value: string | null | undefined): string {
    if (!value) return '';
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  }

  async function handleSetAllGuestExpiration(value: string | null) {
    const guestAccounts = settings.memberAccounts.filter(
      (acc) => acc.isExternal || acc.role === 'gast',
    );

    const expiresAt = value ? new Date(value).toISOString() : null;
    const ok = await runAccountChange(
      () => updateMany(guestAccounts, { expiresAt }),
      `Ablaufzeit für ${guestAccounts.length} Gäste aktualisiert${value ? '.' : ' – Zugang unbegrenzt.'}`,
    );
    if (ok) {
      setShowBulkGuestExpirationModal(false);
      setBulkGuestExpirationValue('');
    }
  }

  async function handleSetExpiration(username: string, value: string | null) {
    const target = settings.memberAccounts.find((a) => a.username === username);
    if (!target) return;
    const expiresAt = value ? new Date(value).toISOString() : null;
    const ok = await runAccountChange(
      () => updatePocketBaseUser(target.id, { expiresAt }),
      value ? 'Ablaufzeit aktualisiert.' : 'Zugang auf unbegrenzt gesetzt.',
    );
    if (ok) setEditingExpirationUser(null);
  }

  async function handleUpdateUserPassword(username: string) {
    const cleanPass = editingPasswordValue.trim();
    const target = settings.memberAccounts.find((a) => a.username === username);
    if (!cleanPass || !target) return;
    if (target.role === 'admin') {
      showBanner('Admin-Passwörter können nur im PocketBase-Dashboard geändert werden.');
      return;
    }
    if (cleanPass.length < PB_MIN_PASSWORD_LENGTH) {
      showBanner(`Das Passwort muss mindestens ${PB_MIN_PASSWORD_LENGTH} Zeichen haben.`);
      return;
    }
    const ok = await runAccountChange(
      () => setPocketBaseUserPassword(target.id, cleanPass),
      `Passwort für „${target.name}“ wurde aktualisiert!`,
    );
    if (!ok) return;
    setNewPasswords((prev) => ({ ...prev, [username.toLowerCase()]: cleanPass }));
    setEditingPasswordUser(null);
    setEditingPasswordValue('');
  }

  function handleCopyCredentials(acc: MemberAccount) {
    void navigator.clipboard.writeText(
      buildCredentialsText(acc, newPasswords[acc.username.toLowerCase()]),
    );
    setCopiedId(acc.username);
    setTimeout(() => setCopiedId(null), 3000);
  }

  const roleKeys: SipRoleKey[] = ['strategie', 'mitglied', 'gast'];
  const tabKeys: SipSubTab[] = ['antraege', 'past_antraege', 'drive', 'memes', 'archive', 'go'];

  const tabLabels: Record<SipSubTab, string> = {
    antraege: 'Anträge',
    past_antraege: 'Vergangene Anträge',
    drive: 'Drive',
    memes: 'Memes',
    archive: 'Archiv',
    go: 'Geschäftsordnung',
  };
  function handleTabPermissionChange(
    role: SipRoleKey,
    tab: SipSubTab,
    field: 'visible' | 'editable',
    value: boolean,
  ) {
    const currentAccess = settings.roleTabAccess ?? defaultRoleTabAccess;

    const nextAccess = {
      ...currentAccess,
      [role]: {
        ...currentAccess[role],
        [tab]: {
          ...currentAccess[role][tab],
          [field]: value,
          ...(field === 'visible' && !value ? { editable: false } : {}),
        },
      },
    };

    onUpdateSettings({ roleTabAccess: nextAccess });
  }

  // ...existing code...

  return (
    <>
      {/* Toast Banner */}
      {bannerMessage && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-xs sm:text-sm font-semibold flex items-center justify-between shadow-xl animate-in fade-in">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{bannerMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-emerald-400 hover:text-white p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header Bar */}
      <div className="bg-graphite-900 border border-graphite-800 rounded-3xl p-5 sm:p-6 shadow-xl text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black">SiP Administration & Strategie</h1>
            <p className="text-xs text-graphite-400">
              Verwalte Konten, Rollen und Zugangsdaten in PocketBase
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowBulkGuestExpirationModal(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-graphite-800 hover:bg-graphite-700 border border-graphite-700 text-graphite-200 font-bold text-xs sm:text-sm"
            >
              <Clock className="w-4 h-4" />
              <span>Ablaufzeit aller Gäste</span>
            </button>

            <button
              type="button"
              onClick={() => setShowBulkPasswords(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-graphite-800 hover:bg-graphite-700 border border-graphite-700 text-graphite-200 font-bold text-xs sm:text-sm cursor-pointer"
            >
              <Key className="w-4 h-4" />
              <span>Neue Passwörter</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-accent-500 hover:bg-accent-400 text-on-accent font-bold text-xs sm:text-sm cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Neuen Zugang anlegen</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-graphite-800 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
            activeTab === 'users'
              ? 'bg-accent-500 text-graphite-950 shadow-md'
              : 'text-graphite-400 hover:bg-graphite-800'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Benutzer & Konten ({settings.memberAccounts.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
            activeTab === 'settings'
              ? 'bg-accent-500 text-graphite-950 shadow-md'
              : 'text-graphite-400 hover:bg-graphite-800'
          }`}
        >
          <Settings className="w-4 h-4" />
          <span>2FA & Cloud</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('permissions')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
            activeTab === 'permissions'
              ? 'bg-accent-500 text-graphite-950 shadow-md'
              : 'text-graphite-400 hover:bg-graphite-800'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Berechtigungen</span>
        </button>
      </div>

      {/* Tab 1: Users & Strategy Team */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <section className="space-y-3 rounded-2xl border border-graphite-800 bg-graphite-900 p-4 text-white">
            <div>
              <h2 className="font-bold">Konten deaktivieren oder reaktivieren</h2>
              <p className="mt-1 text-xs text-graphite-400">
                Ablaufdaten bleiben unverändert. Admin-Konten sind von dieser Aktion ausgenommen.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setAccountStatusScope('all')}
                className={`rounded-lg px-3 py-2 text-xs font-bold ${
                  accountStatusScope === 'all'
                    ? 'bg-accent-500 text-graphite-950'
                    : 'bg-graphite-800 text-graphite-300'
                }`}
              >
                Alle Konten
              </button>
              <button
                type="button"
                onClick={() => setAccountStatusScope('category')}
                className={`rounded-lg px-3 py-2 text-xs font-bold ${
                  accountStatusScope === 'category'
                    ? 'bg-accent-500 text-graphite-950'
                    : 'bg-graphite-800 text-graphite-300'
                }`}
              >
                Kategorie
              </button>
              <button
                type="button"
                onClick={() => setAccountStatusScope('individual')}
                className={`rounded-lg px-3 py-2 text-xs font-bold ${
                  accountStatusScope === 'individual'
                    ? 'bg-accent-500 text-graphite-950'
                    : 'bg-graphite-800 text-graphite-300'
                }`}
              >
                Einzelne Konten
              </button>
            </div>

            {accountStatusScope === 'category' && (
              <select
                value={accountStatusCategory}
                onChange={(event) =>
                  setAccountStatusCategory(
                    event.target.value as 'gast' | 'mitglied' | 'strategie',
                  )
                }
                className="rounded-xl border border-graphite-700 bg-graphite-950 px-3 py-2 text-sm text-white"
              >
                <option value="gast">Gäste</option>
                <option value="mitglied">Mitglieder</option>
                <option value="strategie">Strategieführung</option>
              </select>
            )}

            {accountStatusScope === 'individual' && (
              <div className="space-y-2">
                <input
                  type="search"
                  value={accountStatusSearch}
                  onChange={(event) => setAccountStatusSearch(event.target.value)}
                  placeholder="Name oder Benutzername suchen…"
                  className="w-full rounded-xl border border-graphite-700 bg-graphite-950 px-3 py-2 text-sm text-white"
                />
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-graphite-800 p-2">
                  {settings.memberAccounts
                    .filter((account) => account.role !== 'admin')
                    .filter((account) => {
                      const query = accountStatusSearch.trim().toLocaleLowerCase('de');
                      return (
                        !query ||
                        account.name.toLocaleLowerCase('de').includes(query) ||
                        account.username.toLocaleLowerCase('de').includes(query)
                      );
                    })
                    .sort((a, b) => comparePeopleByLastName(a.name, b.name))
                    .map((account) => (
                      <label
                        key={account.username}
                        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-graphite-800"
                      >
                        <input
                          type="checkbox"
                          checked={selectedStatusUsernames.includes(account.username)}
                          onChange={(event) =>
                            setSelectedStatusUsernames((current) =>
                              event.target.checked
                                ? [...new Set([...current, account.username])]
                                : current.filter((username) => username !== account.username),
                            )
                          }
                        />
                        <span>{account.name}</span>
                        <span className="ml-auto text-xs text-graphite-500">{account.username}</span>
                        <span className="text-xs text-graphite-400">
                          {account.isDisabled ? 'Deaktiviert' : 'Aktiv'}
                        </span>
                      </label>
                    ))}
                </div>
                <p className="text-xs text-graphite-400">
                  Ausgewählt: {selectedStatusUsernames.length}
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t border-graphite-800 pt-3">
              <button
                type="button"
                onClick={() => void handleSetAccountsDisabled(true)}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-500"
              >
                Auswahl deaktivieren
              </button>
              <button
                type="button"
                onClick={() => void handleSetAccountsDisabled(false)}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-graphite-950 hover:bg-emerald-400"
              >
                Auswahl reaktivieren
              </button>
            </div>
          </section>
          {/* Filter Bar */}
          <div className="bg-graphite-900 border border-graphite-800 rounded-2xl p-3 flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-graphite-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Person suchen..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-graphite-950 border border-graphite-800 text-white placeholder-graphite-500 text-xs focus:outline-none focus:border-accent-500"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0 text-xs">
              <button
                type="button"
                onClick={() => setRoleFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl font-semibold transition cursor-pointer ${
                  roleFilter === 'ALL'
                    ? 'bg-graphite-700 text-white'
                    : 'text-graphite-400 hover:bg-graphite-800'
                }`}
              >
                Alle ({settings.memberAccounts.length})
              </button>

              <button
                type="button"
                onClick={() => setRoleFilter('STRATEGIE')}
                className={`px-3 py-1.5 rounded-xl font-semibold transition cursor-pointer flex items-center gap-1 ${
                  roleFilter === 'STRATEGIE'
                    ? 'bg-amber-500 text-graphite-950'
                    : 'text-amber-300 hover:bg-graphite-800'
                }`}
              >
                <Star className="w-3 h-3 fill-current" />
                <span>
                  Strategieführung (
                  {settings.memberAccounts.filter((a) => a.role === 'strategie').length})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setRoleFilter('INTERNAL')}
                className={`px-3 py-1.5 rounded-xl font-semibold transition cursor-pointer ${
                  roleFilter === 'INTERNAL'
                    ? 'bg-accent-500 text-graphite-950'
                    : 'text-graphite-400 hover:bg-graphite-800'
                }`}
              >
                Reguläre Mitglieder (
                {settings.memberAccounts.filter((a) => a.role === 'mitglied').length})
              </button>

              <button
                type="button"
                onClick={() => setRoleFilter('EXTERNAL')}
                className={`px-3 py-1.5 rounded-xl font-semibold transition cursor-pointer ${
                  roleFilter === 'EXTERNAL'
                    ? 'bg-accent-500 text-graphite-950'
                    : 'text-graphite-400 hover:bg-graphite-800'
                }`}
              >
                Externe Gäste (
                {settings.memberAccounts.filter((a) => a.isExternal && !isAccountExpired(a)).length}
                )
              </button>

              <button
                type="button"
                onClick={() => setRoleFilter('EXPIRED')}
                className={`px-3 py-1.5 rounded-xl font-semibold transition cursor-pointer ${
                  roleFilter === 'EXPIRED'
                    ? 'bg-rose-500 text-white'
                    : 'text-graphite-400 hover:bg-graphite-800'
                }`}
              >
                Abgelaufen ({settings.memberAccounts.filter((a) => isAccountExpired(a)).length})
              </button>
            </div>
          </div>

          {/* User Cards Grid */}
          {filteredAccounts.map((acc, index) => {
            const isExpired = isAccountExpired(acc);
            const isDisabled = Boolean(acc.isDisabled);
            const isLeader = acc.role === 'strategie';
            const category = getAccountCategory(acc);
            const previousCategory =
              index > 0 ? getAccountCategory(filteredAccounts[index - 1]) : null;

            return (
              <React.Fragment key={acc.username}>
                {roleFilter === 'EXPIRED' && category !== previousCategory && (
                  <h3 className="md:col-span-2 border-b border-graphite-700 pb-1 text-sm font-bold text-graphite-300">
                    {category}
                  </h3>
                )}
                <div
                  className={`p-4 rounded-2xl border transition-all ${
                    isExpired
                      ? 'bg-rose-950/10 border-rose-500/30'
                      : isLeader
                        ? 'bg-amber-950/20 border-amber-500/40 shadow-lg shadow-amber-500/5'
                        : acc.isExternal
                          ? 'bg-accent-950/15 border-accent-500/30'
                          : 'bg-graphite-900 border-graphite-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap mb-1">
                        <span className="font-bold text-white text-sm">{acc.name}</span>
                        {isDisabled && (
                          <span className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                            Deaktiviert
                          </span>
                        )}
                        {isLeader && (
                          <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/50 text-[10px] font-black flex items-center gap-1">
                            <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                            Strategieführung
                          </span>
                        )}
                        {acc.role === 'admin' && (
                          <span className="px-2 py-0.5 rounded-md bg-graphite-800 text-graphite-200 border border-graphite-600 text-[10px] font-bold">
                            Admin
                          </span>
                        )}
                        {acc.isExternal && (
                          <span className="px-2 py-0.5 rounded-md bg-accent-500/20 text-accent-300 border border-accent-500/40 text-[10px] font-bold">
                            Gast / Extern
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-graphite-400 font-mono block">{acc.username}</span>
                    </div>

                    {acc.role !== 'admin' && (
                      <button
                        type="button"
                        onClick={() => handleCopyCredentials(acc)}
                        className="p-1.5 rounded-lg bg-graphite-800 hover:bg-graphite-700 text-graphite-300 hover:text-white transition cursor-pointer"
                        title="Zugangsdaten für WhatsApp/Signal kopieren"
                      >
                        {copiedId === acc.username ? (
                          <Check className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    )}
                  </div>

                  {acc.role === 'admin' ? (
                    <p className="mt-2 pt-2 border-t border-graphite-800/80 text-sm text-graphite-300">
                      Passwort und Rolle können nur im PocketBase-Dashboard geändert werden.
                    </p>
                  ) : (
                    <>
                      {/* Password & Expiration Box */}
                      <div className="mt-2 pt-2 border-t border-graphite-800/80 flex items-center justify-between text-xs gap-2 flex-wrap">
                        {editingPasswordUser === acc.username ? (
                          <div className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                            <input
                              type="text"
                              value={editingPasswordValue}
                              onChange={(e) => setEditingPasswordValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleUpdateUserPassword(acc.username);
                                if (e.key === 'Escape') setEditingPasswordUser(null);
                              }}
                              autoFocus
                              placeholder="Neues Passwort..."
                              className="w-full px-2.5 py-1 rounded-lg bg-graphite-950 border border-accent-500 text-white font-mono text-xs focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setEditingPasswordValue(generateRandomMemberPassword())}
                              className="p-1.5 rounded-lg bg-graphite-800 hover:bg-graphite-700 text-accent-400 transition cursor-pointer shrink-0"
                              title="Zufälliges Passwort generieren"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateUserPassword(acc.username)}
                              className="p-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-on-accent font-bold transition cursor-pointer shrink-0"
                              title="Passwort speichern"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingPasswordUser(null)}
                              className="p-1.5 rounded-lg bg-graphite-800 hover:bg-graphite-700 text-graphite-400 hover:text-white transition cursor-pointer shrink-0"
                              title="Abbrechen"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <div className="flex items-center gap-1.5 font-mono text-graphite-300 bg-graphite-950 px-2.5 py-1 rounded-lg border border-graphite-800">
                              <Key className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span>
                                {newPasswords[acc.username.toLowerCase()] ?? '🔒 In PocketBase geschützt'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPasswordUser(acc.username);
                                setEditingPasswordValue('');
                              }}
                              className="px-2 py-1 rounded-lg bg-graphite-800 hover:bg-graphite-700 text-graphite-300 hover:text-white text-[11px] font-semibold transition cursor-pointer"
                              title="Passwort ändern"
                            >
                              Ändern
                            </button>
                          </div>
                        )}

                        {acc.expiresAt ? (
                          <div
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium ${
                              isExpired
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                : 'bg-amber-500/10 text-amber-300 border border-amber-500/30'
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            <span>
                              {isExpired
                                ? 'Abgelaufen'
                                : `Bis ${new Date(acc.expiresAt).toLocaleDateString('de-AT')} · ${new Date(
                                    acc.expiresAt,
                                  ).toLocaleTimeString('de-AT', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })} Uhr`}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[11px] text-graphite-500">Unbegrenzt</span>
                        )}
                      </div>

                      {/* Strategy & Expiration Action Controls */}
                      <div className="mt-3 pt-2.5 border-t border-graphite-800/80 flex items-center justify-between text-xs gap-2 flex-wrap">
                        {/* 1-Click Role Toggle: Zur Strategieführung ernennen */}
                        <button
                          type="button"
                          onClick={() => handleToggleStrategieRole(acc.username)}
                          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer border ${
                            isLeader
                              ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40'
                              : 'bg-graphite-800 hover:bg-amber-500/10 text-graphite-400 hover:text-amber-300 border-graphite-700 hover:border-amber-500/30'
                          }`}
                          title={
                            isLeader
                              ? 'Strategieführungs-Rechte aufheben'
                              : 'Zur Strategieführung ernennen'
                          }
                        >
                          {isLeader ? (
                            <>
                              <StarOff className="w-3 h-3 text-amber-400" />
                              <span>Strategieführung aufheben</span>
                            </>
                          ) : (
                            <>
                              <Star className="w-3 h-3 text-amber-400" />
                              <span>Zur Strategieführung ernennen</span>
                            </>
                          )}
                        </button>

                        {/* Expiration extensions / deletion */}
                        <div className="flex items-center gap-1 ml-auto">
                          {acc.isExternal && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleExtendUser(acc.username, 6)}
                                className="px-2 py-1 rounded bg-graphite-800 hover:bg-graphite-700 text-graphite-300 text-[11px] cursor-pointer"
                                title="Um 6 Stunden verlängern"
                              >
                                +6 Std.
                              </button>
                              <button
                                type="button"
                                onClick={() => handleExtendUser(acc.username, 24)}
                                className="px-2 py-1 rounded bg-graphite-800 hover:bg-graphite-700 text-graphite-300 text-[11px] cursor-pointer"
                                title="Um 24 Stunden verlängern"
                              >
                                +24 Std.
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setEditingExpirationUser(acc.username);
                                  setEditingExpirationValue(toDateTimeLocal(acc.expiresAt));
                                }}
                                className="px-2 py-1 rounded bg-graphite-800 hover:bg-graphite-700 text-graphite-300 text-[11px] cursor-pointer"
                              >
                                mehr...
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            disabled={deletingUsername === acc.username}
                            onClick={() => handleDeleteUser(acc.username)}
                            className="p-1 rounded text-graphite-500 hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 transition cursor-pointer"
                            title="Benutzerzugang löschen"
                          >
                            {deletingUsername === acc.username ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin text-rose-400" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        {editingExpirationUser === acc.username && (
                          <div className="w-full flex flex-wrap items-center gap-2">
                            <input
                              type="datetime-local"
                              value={editingExpirationValue}
                              onChange={(e) => setEditingExpirationValue(e.target.value)}
                              className="px-2 py-1 rounded bg-graphite-950 border border-graphite-700 text-white text-xs"
                            />
                            <button
                              type="button"
                              disabled={!editingExpirationValue}
                              onClick={() => handleSetExpiration(acc.username, editingExpirationValue)}
                              className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] disabled:opacity-50"
                            >
                              Speichern
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSetExpiration(acc.username, null)}
                              className="px-2 py-1 rounded bg-graphite-700 text-graphite-200 text-[11px]"
                            >
                              Unbegrenzt
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingExpirationUser(null)}
                              className="px-2 py-1 rounded bg-graphite-800 text-graphite-400 text-[11px]"
                            >
                              Abbrechen
                            </button>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* Tab 2: 2FA & Cloud */}
      {activeTab === 'settings' && (
        <AdminSecurityAnd2FASection onLogout={onLogout} />
      )}

      {/* Tab 3: Rollenbasierte Tab-Berechtigungen */}
      {activeTab === 'permissions' && (
        <AdminRolePermissionsSection
          settings={settings}
          roleKeys={roleKeys}
          tabKeys={tabKeys}
          tabLabels={tabLabels}
          onTabPermissionChange={handleTabPermissionChange}
        />
      )}

      {showBulkPasswords && (
        <AdminBulkPasswords
          accounts={settings.memberAccounts}
          describeError={describeError}
          onPasswordSet={(username, password) =>
            setNewPasswords((prev) => ({ ...prev, [username.toLowerCase()]: password }))
          }
          onClose={() => setShowBulkPasswords(false)}
        />
      )}

      {/* Modal: Ablaufzeit aller Gäste ändern */}
      {showBulkGuestExpirationModal && (
        <div className="fixed inset-0 z-50 bg-graphite-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-graphite-900 border border-graphite-800 rounded-3xl p-6 shadow-2xl max-w-md w-full text-white space-y-4">
            <h2 className="text-lg font-bold">Ablaufzeit aller Gäste ändern</h2>
            <p className="text-sm text-graphite-400">
              Das betrifft{' '}
              {settings.memberAccounts.filter((a) => a.isExternal || a.role === 'gast').length}{' '}
              externe Gästekonten.
            </p>

            <input
              type="datetime-local"
              value={bulkGuestExpirationValue}
              onChange={(e) => setBulkGuestExpirationValue(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-graphite-950 border border-graphite-700 text-white"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!bulkGuestExpirationValue}
                onClick={() => handleSetAllGuestExpiration(bulkGuestExpirationValue)}
                className="px-4 py-2 rounded-xl bg-accent-500 text-on-accent font-bold text-sm disabled:opacity-50"
              >
                Für alle Gäste festlegen
              </button>
              <button
                type="button"
                onClick={() => handleSetAllGuestExpiration(null)}
                className="px-4 py-2 rounded-xl bg-graphite-800 text-graphite-200 text-sm"
              >
                Unbegrenzt
              </button>
              <button
                type="button"
                onClick={() => setShowBulkGuestExpirationModal(false)}
                className="px-4 py-2 rounded-xl bg-graphite-800 text-graphite-400 text-sm"
              >
                Abbrechen
              </button>
            </div>
          </div>
        </div>
      )}

      <AdminCreateUserModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        newName={newName}
        onChangeName={setNewName}
        newRole={newRole}
        onChangeRole={setNewRole}
        newUsername={newUsername}
        onChangeUsername={setNewUsername}
        newPassword={newPassword}
        onChangePassword={setNewPassword}
        expirationPreset={expirationPreset}
        onChangePreset={setExpirationPreset}
        customExpiresAt={customExpiresAt}
        onChangeCustomExpiresAt={setCustomExpiresAt}
        onSubmit={handleCreateUser}
      />
    </>
  );
};
