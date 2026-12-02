import React, { useState, useMemo } from 'react';
import {
  AppSettings,
  defaultRoleTabAccess,
  generateRandomMemberPassword,
  getManageableAccounts,
  isAccountExpired,
  MemberAccount,
  SipRoleKey,
  SipSubTab,
} from '../types';
import { comparePeopleByLastName } from '../sip/utils/sortPeople';
import { buildCredentialsText } from '../utils/credentials';
import { Button } from './ui/Button';
import { Field, fieldClass, Notice } from './ui/Field';
import { Modal } from './ui/Modal';
import { AccountRow } from './admin/AccountRow';
import { AdminBulkPasswords } from './admin/AdminBulkPasswords';
import { AdminCreateUserModal } from './admin/AdminModals';
import { AdminSecurityAnd2FASection } from './admin/AdminSecurityAnd2FASection';
import { AdminRolePermissionsSection } from './admin/AdminRolePermissionsSection';
import { AdminMaintenanceSection } from './admin/AdminMaintenanceSection';
import {
  createPocketBaseUser,
  deletePocketBaseUser,
  PB_MIN_PASSWORD_LENGTH,
  setPocketBaseUserPassword,
  updatePocketBaseUser,
} from '../utils/pocketbaseAuth';
import { askConfirm } from './ui/dialogs';

const selectedClass = 'border-fg bg-raised font-semibold ring-1 ring-fg';

interface SipAdminViewProps {
  settings: AppSettings;
  onUpdateSettings: (changes: Pick<AppSettings, 'roleTabAccess'>) => void;
  onReloadAccounts: () => Promise<void>;
  onLogout: () => void;
}

function describeError(err: any): string {
  const status = err?.status ?? 0;
  if (status === 0) return 'Server nicht erreichbar.';
  if (status === 403 || status === 404)
    return 'Der Server hat die Änderung nicht erlaubt (API-Regeln prüfen).';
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
  // Admin-Konten werden nur im PocketBase-Dashboard verwaltet und erscheinen hier nirgends
  const memberAccounts = useMemo(
    () => getManageableAccounts(settings.memberAccounts),
    [settings.memberAccounts],
  );
  const [activeTab, setActiveTab] = useState<'users' | 'settings' | 'permissions' | 'maintenance'>(
    'users',
  );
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
  const [deletingUsername, setDeletingUsername] = useState<string | null>(null);

  // Settings state (General)
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [bannerIsError, setBannerIsError] = useState(false);

  function showBanner(msg: string, isError = false) {
    setBannerMessage(msg);
    setBannerIsError(isError);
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
    showBanner(message, !succeeded);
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
    return 'Mitglieder';
  }
  // Filtered accounts
  const filteredAccounts = useMemo(() => {
    return memberAccounts
      .filter((acc) => {
        const isExp = isAccountExpired(acc);

        if (roleFilter === 'STRATEGIE' && acc.role !== 'strategie') return false;
        if (roleFilter === 'MEMBER' && (acc.isExternal || acc.role === 'strategie')) return false;
        if (roleFilter === 'INTERNAL' && acc.role !== 'mitglied') return false;
        if (roleFilter === 'EXTERNAL' && (!acc.isExternal || isExp)) return false;
        if (roleFilter === 'EXPIRED' && !isExp) return false;

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return acc.name.toLowerCase().includes(q) || acc.username.toLowerCase().includes(q);
        }
        return true;
      })
      .sort((a, b) => {
        if (roleFilter === 'EXPIRED') {
          const categoryOrder = ['Externe Gäste', 'Mitglieder', 'Strategieführung'];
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
  }, [memberAccounts, roleFilter, searchQuery]);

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
      showBanner(`Das Passwort muss mindestens ${PB_MIN_PASSWORD_LENGTH} Zeichen haben.`, true);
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
    const target = memberAccounts.find((a) => a.username === username);
    if (!target) return;
    const nextRole = target.role === 'strategie' ? 'mitglied' : 'strategie';
    await runAccountChange(
      () => updatePocketBaseUser(target.id, { role: nextRole }),
      nextRole === 'strategie'
        ? `„${target.name}“ wurde zur Strategieführung ernannt!`
        : `Strategieführungs-Rolle für „${target.name}“ aufgehoben.`,
    );
  }

  function getAccountStatusTargets() {
    const accounts = memberAccounts;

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
    if (
      !(await askConfirm({
        message: `${targets.length} Konto/Konten wirklich ${action}?`,
        confirmLabel: disabled ? 'Deaktivieren' : 'Reaktivieren',
        danger: disabled,
      }))
    )
      return;

    await runAccountChange(
      () => updateMany(targets, { isDisabled: disabled }),
      `${targets.length} Konto/Konten ${disabled ? 'deaktiviert' : 'reaktiviert'}.`,
    );
  }

  async function handleDeleteUser(username: string) {
    const target = memberAccounts.find((a) => a.username === username);
    if (!target) return;
    if (
      !(await askConfirm({
        message: `Den Zugang von ${target.name} wirklich löschen? Das lässt sich nicht rückgängig machen.`,
        confirmLabel: 'Löschen',
        danger: true,
      }))
    )
      return;

    setDeletingUsername(username);
    await runAccountChange(() => deletePocketBaseUser(target.id), 'Benutzerzugang gelöscht.');
    setDeletingUsername((prev) => (prev === username ? null : prev));
  }

  async function handleExtendUser(username: string, additionalHours: number) {
    const target = memberAccounts.find((a) => a.username === username);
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

  async function handleSetAllGuestExpiration(value: string | null) {
    const guestAccounts = memberAccounts.filter((acc) => acc.isExternal || acc.role === 'gast');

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

  async function handleSetExpiration(target: MemberAccount, value: string | null) {
    const expiresAt = value ? new Date(value).toISOString() : null;
    return runAccountChange(
      () => updatePocketBaseUser(target.id, { expiresAt }),
      value ? 'Gültigkeit geändert.' : 'Das Konto ist jetzt unbegrenzt gültig.',
    );
  }

  async function handleUpdateUserPassword(target: MemberAccount, value: string) {
    const password = value.trim();
    if (password.length < PB_MIN_PASSWORD_LENGTH) {
      showBanner(`Das Passwort muss mindestens ${PB_MIN_PASSWORD_LENGTH} Zeichen haben.`, true);
      return false;
    }
    const ok = await runAccountChange(
      () => setPocketBaseUserPassword(target.id, password),
      `Das Passwort für „${target.name}“ ist geändert.`,
    );
    if (ok) setNewPasswords((prev) => ({ ...prev, [target.username.toLowerCase()]: password }));
    return ok;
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
    antraege: 'Sitzung',
    past_antraege: 'Vergangene Anträge',
    drive: 'Unterlagen',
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

  const roleFilters: [typeof roleFilter, string, number][] = [
    ['ALL', 'Alle', memberAccounts.length],
    ['STRATEGIE', 'Strategieführung', memberAccounts.filter((a) => a.role === 'strategie').length],
    ['INTERNAL', 'Mitglieder', memberAccounts.filter((a) => a.role === 'mitglied').length],
    [
      'EXTERNAL',
      'Gäste',
      memberAccounts.filter((a) => a.isExternal && !isAccountExpired(a)).length,
    ],
    ['EXPIRED', 'Abgelaufen', memberAccounts.filter((a) => isAccountExpired(a)).length],
  ];
  const statusQuery = accountStatusSearch.trim().toLocaleLowerCase('de');
  const guestCount = memberAccounts.filter((a) => a.isExternal || a.role === 'gast').length;

  return (
    <div className="flex flex-col gap-5">
      {bannerMessage && (
        <div className="fixed inset-x-4 bottom-4 z-50 rounded-lg bg-panel sm:left-auto sm:w-96">
          <Notice tone={bannerIsError ? 'no' : 'ok'}>{bannerMessage}</Notice>
        </div>
      )}

      <h1 className="text-[25px] leading-tight font-bold">Admin-Bereich</h1>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Bereich auswählen">
        {(
          [
            ['users', `Konten (${memberAccounts.length})`],
            ['settings', '2FA'],
            ['permissions', 'Sichtbare Bereiche'],
            ['maintenance', 'Wartung'],
          ] as const
        ).map(([tab, label]) => (
          <Button
            key={tab}
            aria-pressed={activeTab === tab}
            onClick={() => setActiveTab(tab)}
            className={activeTab === tab ? selectedClass : ''}
          >
            {label}
          </Button>
        ))}
      </div>

      {activeTab === 'users' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[21px] font-bold">Konten</h2>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setShowBulkGuestExpirationModal(true)}>
                Gültigkeit aller Gäste
              </Button>
              <Button onClick={() => setShowBulkPasswords(true)}>Neue Passwörter</Button>
              <Button variant="primary" onClick={() => setShowAddModal(true)}>
                Konto anlegen
              </Button>
            </div>
          </div>

          <Field label="Suchen">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Name oder Benutzername"
              className={fieldClass}
            />
          </Field>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Nach Rolle filtern">
            {roleFilters.map(([value, label, count]) => (
              <Button
                key={value}
                aria-pressed={roleFilter === value}
                onClick={() => setRoleFilter(value)}
                className={roleFilter === value ? selectedClass : ''}
              >
                {label} ({count})
              </Button>
            ))}
          </div>

          {filteredAccounts.length === 0 ? (
            <p className="text-muted">Dazu gibt es kein Konto. Ändere die Suche oder den Filter.</p>
          ) : (
            <ul className="rounded-lg border border-line bg-panel">
              {filteredAccounts.map((account) => (
                <AccountRow
                  key={account.id}
                  account={account}
                  newPassword={newPasswords[account.username.toLowerCase()]}
                  isCopied={copiedId === account.username}
                  isDeleting={deletingUsername === account.username}
                  onCopy={() => handleCopyCredentials(account)}
                  onSetPassword={(password) => handleUpdateUserPassword(account, password)}
                  onToggleRole={() => void handleToggleStrategieRole(account.username)}
                  onExtend={(hours) => void handleExtendUser(account.username, hours)}
                  onSetExpiration={(value) => handleSetExpiration(account, value)}
                  onDelete={() => void handleDeleteUser(account.username)}
                />
              ))}
            </ul>
          )}

          <details className="rounded-lg border border-line bg-panel">
            <summary className="min-h-11 cursor-pointer px-4 py-3 text-[17px] font-semibold">
              Mehrere Konten deaktivieren oder reaktivieren
            </summary>
            <div className="flex flex-col gap-4 border-t border-line p-4">
              <p className="text-muted">
                Wie lange die Konten gültig sind, ändert sich dabei nicht.
              </p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Welche Konten?">
                {(
                  [
                    ['all', 'Alle Konten'],
                    ['category', 'Eine Rolle'],
                    ['individual', 'Einzelne Konten'],
                  ] as const
                ).map(([scope, label]) => (
                  <Button
                    key={scope}
                    aria-pressed={accountStatusScope === scope}
                    onClick={() => setAccountStatusScope(scope)}
                    className={accountStatusScope === scope ? selectedClass : ''}
                  >
                    {label}
                  </Button>
                ))}
              </div>

              {accountStatusScope === 'category' && (
                <Field label="Rolle">
                  <select
                    value={accountStatusCategory}
                    onChange={(e) =>
                      setAccountStatusCategory(e.target.value as typeof accountStatusCategory)
                    }
                    className={fieldClass}
                  >
                    <option value="gast">Gäste</option>
                    <option value="mitglied">Mitglieder</option>
                    <option value="strategie">Strategieführung</option>
                  </select>
                </Field>
              )}

              {accountStatusScope === 'individual' && (
                <div className="flex flex-col gap-2">
                  <Field label="Konto suchen">
                    <input
                      type="search"
                      value={accountStatusSearch}
                      onChange={(e) => setAccountStatusSearch(e.target.value)}
                      className={fieldClass}
                    />
                  </Field>
                  <div className="max-h-72 overflow-y-auto rounded-lg border border-line">
                    {memberAccounts
                      .filter(
                        (account) =>
                          account.name.toLocaleLowerCase('de').includes(statusQuery) ||
                          account.username.toLocaleLowerCase('de').includes(statusQuery),
                      )
                      .sort((a, b) => comparePeopleByLastName(a.name, b.name))
                      .map((account) => (
                        <label
                          key={account.username}
                          className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2"
                        >
                          <input
                            type="checkbox"
                            className="h-5 w-5 shrink-0"
                            checked={selectedStatusUsernames.includes(account.username)}
                            onChange={(e) =>
                              setSelectedStatusUsernames((current) =>
                                e.target.checked
                                  ? [...new Set([...current, account.username])]
                                  : current.filter((username) => username !== account.username),
                              )
                            }
                          />
                          <span className="min-w-0 flex-1 wrap-anywhere">{account.name}</span>
                          <span className="text-[15px] text-muted">
                            {account.isDisabled ? 'Deaktiviert' : 'Aktiv'}
                          </span>
                        </label>
                      ))}
                  </div>
                  <p className="text-[15px] text-muted">
                    Ausgewählt: {selectedStatusUsernames.length}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button variant="no" onClick={() => void handleSetAccountsDisabled(true)}>
                  Deaktivieren
                </Button>
                <Button onClick={() => void handleSetAccountsDisabled(false)}>Reaktivieren</Button>
              </div>
            </div>
          </details>
        </>
      )}

      {activeTab === 'settings' && <AdminSecurityAnd2FASection onLogout={onLogout} />}

      {activeTab === 'maintenance' && <AdminMaintenanceSection />}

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
          accounts={memberAccounts}
          describeError={describeError}
          onPasswordSet={(username, password) =>
            setNewPasswords((prev) => ({ ...prev, [username.toLowerCase()]: password }))
          }
          onClose={() => setShowBulkPasswords(false)}
        />
      )}

      {showBulkGuestExpirationModal && (
        <Modal
          title="Gültigkeit aller Gäste"
          subtitle={`Das betrifft ${guestCount} ${guestCount === 1 ? 'Konto' : 'Konten'}.`}
          maxWidth="lg"
          onClose={() => setShowBulkGuestExpirationModal(false)}
          footer={
            <>
              <Button onClick={() => void handleSetAllGuestExpiration(null)}>Unbegrenzt</Button>
              <Button
                variant="primary"
                disabled={!bulkGuestExpirationValue}
                onClick={() => void handleSetAllGuestExpiration(bulkGuestExpirationValue)}
              >
                Für alle festlegen
              </Button>
            </>
          }
        >
          <Field label="Gültig bis">
            <input
              type="datetime-local"
              value={bulkGuestExpirationValue}
              onChange={(e) => setBulkGuestExpirationValue(e.target.value)}
              className={fieldClass}
            />
          </Field>
        </Modal>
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
    </div>
  );
};
