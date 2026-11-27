import React, { useState, useMemo, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  Users,
  UserPlus,
  ShieldCheck,
  Clock,
  Key,
  Copy,
  Check,
  Trash2,
  Calendar,
  AlertTriangle,
  RefreshCw,
  Search,
  Settings,
  Mail,
  Lock,
  Star,
  StarOff,
  Send,
  AlertCircle,
  X,
  QrCode,
  Smartphone,
  KeyRound,
  Database,
  Download,
  CheckCircle2,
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
import { sendAdmin2FAEmail, verifyAdmin2FACode } from '../utils/pocketbaseSync';
import { hashSipPassword, isPasswordHashed } from '../utils/passwordHash';
import {
  generateTotpSecret,
  getTotpUri,
  verifyTotpCode,
  formatSecretForDisplay,
  generateBackupCodes,
  verifyAndConsumeBackupCode,
  downloadBackupCodesTxt,
} from '../utils/totp';
import { comparePeopleByLastName } from '../sip/utils/sortPeople';
import {
  AdminTotpSetupModal,
  AdminManageBackupCodesModal,
  AdminCreateUserModal,
} from './admin/AdminModals';
import { AdminSecurityAnd2FASection } from './admin/AdminSecurityAnd2FASection';
import { AdminRolePermissionsSection } from './admin/AdminRolePermissionsSection';
import {
  upsertPocketBaseAuthUser,
  deletePocketBaseAuthUser,
} from '../utils/pocketbaseAuth';

interface SipAdminViewProps {
  settings: AppSettings;
  onUpdateSettings: (newSettings: AppSettings) => Promise<void> | void;
  onDeleteUser?: (username: string, updatedSettings: AppSettings) => Promise<void>;
  onClose: () => void;
  initial2FAVerified?: boolean;
}

export const SipAdminView: React.FC<SipAdminViewProps> = ({
  settings,
  onUpdateSettings,
  onDeleteUser,
  onClose,
  initial2FAVerified,
}) => {
  const [activeTab, setActiveTab] = useState<'users' | 'settings' | 'permissions'>(
    initial2FAVerified ? 'settings' : 'users',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [adminAccessQuery, setAdminAccessQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<
    'ALL' | 'STRATEGIE' | 'MEMBER' | 'INTERNAL' | 'EXTERNAL' | 'EXPIRED'
  >('ALL');
  const [accountStatusScope, setAccountStatusScope] = useState<'all' | 'category' | 'individual'>(
    'all',
  );
  const [accountStatusCategory, setAccountStatusCategory] = useState<
    'gast' | 'mitglied' | 'strategie' | 'presse'
  >('gast');
  const [accountStatusSearch, setAccountStatusSearch] = useState('');
  const [selectedStatusUsernames, setSelectedStatusUsernames] = useState<string[]>([]);

  // Modal für neuen Zugang
  const [showAddModal, setShowAddModal] = useState(false);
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

  // TOTP Authenticator-App State
  const [showTotpSetupModal, setShowTotpSetupModal] = useState(false);
  const [totpSetupStep, setTotpSetupStep] = useState<'qr' | 'backup_codes'>('qr');
  const [generatedBackupCodes, setGeneratedBackupCodes] = useState<string[]>([]);
  const [showManageBackupCodesModal, setShowManageBackupCodesModal] = useState(false);
  const [copiedBackupCodesNotice, setCopiedBackupCodesNotice] = useState(false);
  const [totpDraftSecret, setTotpDraftSecret] = useState(settings.totpSecret || '');
  const [totpQrDataUrl, setTotpQrDataUrl] = useState<string | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [totpError, setTotpError] = useState<string | null>(null);
  const [copiedTotpSecret, setCopiedTotpSecret] = useState(false);

  // 2FA Protected Area State
  const [twoFactorStage, setTwoFactorStage] = useState<'idle' | 'code_sent' | 'verified'>(
    initial2FAVerified ? 'verified' : 'idle',
  );
  const [twoFactorLoading, setTwoFactorLoading] = useState(false);
  const [twoFactorCodeInput, setTwoFactorCodeInput] = useState('');
  const [twoFactorError, setTwoFactorError] = useState<string | null>(null);
  const [initial2FAEmailInput, setInitial2FAEmailInput] = useState(settings.adminEmail || '');

  const [twoFactorNewAdminPassword, setTwoFactorNewAdminPassword] = useState('');
  const [twoFactorNewStrategiePassword, setTwoFactorNewStrategiePassword] = useState('');
  const [twoFactorNewEmail, setTwoFactorNewEmail] = useState(settings.adminEmail || '');

  function showBanner(msg: string) {
    setBannerMessage(msg);
    setTimeout(() => {
      setBannerMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  }

  useEffect(() => {
    if (initial2FAVerified) {
      setActiveTab('settings');
      setTwoFactorStage('verified');
      setTwoFactorNewEmail(settings.adminEmail || '');
      showBanner(
        '2FA erfolgreich bestätigt! Du kannst die Passwörter und die 2FA-E-Mail jetzt ändern.',
      );
    }
  }, [initial2FAVerified, settings.adminEmail]);

  // TOTP QR-Code Vorbereitung
  async function prepareTotpQr(secretToUse?: string) {
    const sec = secretToUse || settings.totpSecret || generateTotpSecret();
    setTotpDraftSecret(sec);
    setTotpError(null);
    setTotpVerifyCode('');
    setTotpSetupStep('qr');
    try {
      const uri = getTotpUri(sec, 'Admin', 'SiP-Parlament');
      const url = await QRCode.toDataURL(uri, {
        width: 240,
        margin: 1,
        color: { dark: '#0284c7', light: '#ffffff' },
      });
      setTotpQrDataUrl(url);
      setShowTotpSetupModal(true);
    } catch (e) {
      console.error('Fehler beim Generieren des QR-Codes:', e);
    }
  }

  async function handleConfirmTotpActivation(e: React.FormEvent) {
    e.preventDefault();
    setTotpError(null);
    const clean = totpVerifyCode.trim();
    const valid = await verifyTotpCode(totpDraftSecret, clean);
    if (!valid) {
      setTotpError('Ungültiger 6-stelliger Code. Bitte überprüfe deine Authenticator-App!');
      return;
    }

    // 2FA-Code war korrekt -> Generiere sofort die 10 Notfallcodes (Ersatzcodes)
    const freshBackupCodes = generateBackupCodes(10);
    setGeneratedBackupCodes(freshBackupCodes);
    setTotpSetupStep('backup_codes');
  }

  function handleFinishTotpActivationWithBackupCodes() {
    onUpdateSettings({
      ...settings,
      totpSecret: totpDraftSecret,
      totpEnabled: true,
      totpBackupCodes: generatedBackupCodes,
    });
    setShowTotpSetupModal(false);
    setTotpSetupStep('qr');
    setTotpVerifyCode('');
    showBanner('2FA und 10 Notfallcodes erfolgreich aktiviert!');
  }

  function handleGenerateNewBackupCodes() {
    if (
      !confirm(
        'Möchtest du 10 neue Notfallcodes generieren? Alle bisherigen Notfallcodes werden damit sofort ungültig.',
      )
    )
      return;
    const fresh = generateBackupCodes(10);
    onUpdateSettings({
      ...settings,
      totpBackupCodes: fresh,
    });
    setGeneratedBackupCodes(fresh);
    setShowManageBackupCodesModal(true);
    showBanner('10 neue Notfallcodes wurden erfolgreich generiert!');
  }

  async function handleVerifyTotpForPasswordChange(e: React.FormEvent) {
    e.preventDefault();
    const clean = totpVerifyCode.trim();
    if (!clean) return;

    let valid = false;

    // 1. Zuerst 6-stelligen TOTP-Code prüfen (falls Secret vorhanden)
    if (settings.totpSecret && clean.length === 6) {
      valid = await verifyTotpCode(settings.totpSecret, clean);
    }

    // 2. Falls ungültig, prüfen ob es sich um einen Notfallcode handelt
    if (!valid && settings.totpBackupCodes && settings.totpBackupCodes.length > 0) {
      const backupCheck = verifyAndConsumeBackupCode(clean, settings.totpBackupCodes);
      if (backupCheck.valid) {
        valid = true;
        onUpdateSettings({
          ...settings,
          totpBackupCodes: backupCheck.remainingCodes,
        });
      }
    }

    if (!valid) {
      setTwoFactorError('Ungültiger Bestätigungscode oder Notfallcode, bitte versuche es erneut!');
      return;
    }

    setTwoFactorStage('verified');
    setTotpVerifyCode('');
    setTwoFactorError(null);
    showBanner('2FA erfolgreich bestätigt! Du kannst die Passwörter jetzt ändern.');
  }

  function handleResetTotpSecret() {
    if (
      !confirm(
        'Möchtest du wirklich einen neuen 2FA-Schlüssel generieren? Alle bisherigen Handys müssen den neuen QR-Code erneut scannen.',
      )
    )
      return;
    const newSec = generateTotpSecret();
    prepareTotpQr(newSec);
  }
  function getAccountCategory(acc: MemberAccount): string {
    if (acc.role === 'strategie') return 'Strategieführung';
    if (acc.isExternal || acc.role === 'gast') return 'Externe Gäste';
    if (acc.role === 'presse') return 'Presse';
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
            acc.username.toLowerCase().includes(q) ||
            (acc.notes || '').toLowerCase().includes(q)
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
            'Presse',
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

    const newAccount: MemberAccount = {
      name: cleanName,
      username: cleanUser,
      password: newPassword.trim() || generateRandomMemberPassword(),
      role: newRole,
      isExternal: newRole === 'gast',
      isInternal: newRole === 'mitglied',
      expiresAt,
      createdAt: new Date().toISOString(),
    };

    const updatedAccounts = [newAccount, ...settings.memberAccounts];
    void upsertPocketBaseAuthUser(newAccount);
    setNewName('');
    setNewUsername('');
    setNewPassword(generateRandomMemberPassword());
    setShowAddModal(false);
    showBanner(`Zugang für „${cleanName}“ erfolgreich erstellt!`);

    try {
      await onUpdateSettings({
        ...settings,
        memberAccounts: updatedAccounts,
      });
    } catch (err) {
      console.error('Fehler beim Erstellen des Benutzerzugangs:', err);
      showBanner('Fehler beim Speichern des Zugangs in der Datenbank.');
    }
  }

  async function handleToggleStrategieRole(username: string) {
    const target = settings.memberAccounts.find((a) => a.username === username);
    if (!target) return;
    const isNowLeader = target.role === 'strategie';
    const nextRole = isNowLeader ? 'mitglied' : 'strategie';

    const updated = settings.memberAccounts.map((acc) => {
      if (acc.username !== username) return acc;
      return {
        ...acc,
        role: nextRole as MemberAccount['role'],
      };
    });

    void upsertPocketBaseAuthUser({ ...target, role: nextRole as MemberAccount['role'] });

    showBanner(
      nextRole === 'strategie'
        ? `„${target.name}“ wurde zur Strategieführung ernannt! (Führungsfunktionen beim Login aktiv)`
        : `Strategieführungs-Rolle für „${target.name}“ aufgehoben.`,
    );

    try {
      await onUpdateSettings({ ...settings, memberAccounts: updated });
    } catch (err) {
      console.error('Fehler beim Ändern der Strategieführungs-Rolle:', err);
      showBanner('Fehler beim Speichern der Rollenänderung.');
    }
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
        case 'presse':
          return account.role === 'presse';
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

    const targetUsernames = new Set(targets.map((account) => account.username));
    const updatedAccounts = settings.memberAccounts.map((account) =>
      targetUsernames.has(account.username) ? { ...account, isDisabled: disabled } : account,
    );

    targets.forEach((acc) => void upsertPocketBaseAuthUser({ ...acc, isDisabled: disabled }));

    try {
      await onUpdateSettings({ ...settings, memberAccounts: updatedAccounts });
      showBanner(`${targets.length} Konto/Konten ${disabled ? 'deaktiviert' : 'reaktiviert'}.`);
    } catch (error) {
      console.error('Fehler beim Ändern des Kontostatus:', error);
      showBanner('Der Kontostatus konnte nicht gespeichert werden.');
    }
  }

  async function handleDeleteUser(username: string) {
    if (!confirm('Diesen Benutzerzugang wirklich unwiderruflich löschen?')) return;

    setDeletingUsername(username);
    void deletePocketBaseAuthUser(username);

    const updatedSettings: AppSettings = {
      ...settings,
      memberAccounts: settings.memberAccounts.filter((account) => account.username !== username),
      adminDashboardUsernames: (settings.adminDashboardUsernames ?? []).filter(
        (name) => name !== username,
      ),
    };

    try {
      if (onDeleteUser) {
        await onDeleteUser(username, updatedSettings);
      } else {
        await onUpdateSettings(updatedSettings);
      }

      showBanner('Benutzerzugang gelöscht.');
    } catch (err) {
      console.error('Fehler beim Löschen des Benutzerzugangs:', err);
      showBanner('Fehler beim Löschen des Zugangs in der Datenbank.');
    } finally {
      setDeletingUsername((prev) => (prev === username ? null : prev));
    }
  }

  async function handleExtendUser(username: string, additionalHours: number) {
    const updated = settings.memberAccounts.map((acc) => {
      if (acc.username !== username) return acc;

      const baseTime =
        acc.expiresAt && !isAccountExpired(acc) ? new Date(acc.expiresAt).getTime() : Date.now();
      const newExp = new Date(baseTime + additionalHours * 3600 * 1000).toISOString();

      return { ...acc, expiresAt: newExp };
    });

    showBanner(`Gültigkeit um +${additionalHours} Stunden verlängert.`);
    try {
      await onUpdateSettings({ ...settings, memberAccounts: updated });
    } catch (err) {
      console.error('Fehler beim Verlängern des Benutzerzugangs:', err);
      showBanner('Fehler beim Verlängern der Gültigkeit.');
    }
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
    const updatedAccounts = settings.memberAccounts.map((acc) =>
      acc.isExternal || acc.role === 'gast' ? { ...acc, expiresAt } : acc,
    );

    try {
      await onUpdateSettings({ ...settings, memberAccounts: updatedAccounts });
      setShowBulkGuestExpirationModal(false);
      setBulkGuestExpirationValue('');
      showBanner(
        `Ablaufzeit für ${guestAccounts.length} Gäste aktualisiert${value ? '.' : ' – Zugang unbegrenzt.'}`,
      );
    } catch (err) {
      console.error('Fehler beim Aktualisieren der Gäste-Ablaufzeiten:', err);
      showBanner('Fehler beim Speichern der Gäste-Ablaufzeiten.');
    }
  }

  async function handleSetExpiration(username: string, value: string | null) {
    const updated = settings.memberAccounts.map((acc) =>
      acc.username === username
        ? { ...acc, expiresAt: value ? new Date(value).toISOString() : null }
        : acc,
    );

    try {
      await onUpdateSettings({ ...settings, memberAccounts: updated });
      setEditingExpirationUser(null);
      showBanner(value ? 'Ablaufzeit aktualisiert.' : 'Zugang auf unbegrenzt gesetzt.');
    } catch (err) {
      console.error('Fehler beim Ändern der Ablaufzeit:', err);
      showBanner('Fehler beim Speichern der Ablaufzeit.');
    }
  }

  async function handleUpdateUserPassword(username: string) {
    const cleanPass = editingPasswordValue.trim();
    if (!cleanPass) return;

    const target = settings.memberAccounts.find((a) => a.username === username);
    const updated = settings.memberAccounts.map((acc) =>
      acc.username === username ? { ...acc, password: cleanPass } : acc,
    );

    setEditingPasswordUser(null);
    setEditingPasswordValue('');
    showBanner(`Passwort für „${target?.name || username}“ wurde aktualisiert!`);

    try {
      await onUpdateSettings({
        ...settings,
        memberAccounts: updated,
      });
    } catch (err) {
      console.error('Fehler beim Aktualisieren des Passworts:', err);
      showBanner('Fehler beim Speichern des neuen Passworts.');
    }
  }

  function handleCopyCredentials(acc: MemberAccount) {
    const displayPassword = isPasswordHashed(acc.password)
      ? '(Initiales SiP-Passwort aktiv – zum Versenden ggf. auf „Ändern“ klicken)'
      : acc.password;
    let text = `🏛️ SiP Zugangsdaten für: ${acc.name}\n`;
    text += `👤 Benutzername: ${acc.username}\n`;
    text += `🔑 Passwort: ${displayPassword}\n`;
    text += `🌐 URL: https://sip.schuelerunion-vorarlberg.at/\n`;
    if (acc.role === 'strategie') {
      text += `⭐ Rolle: Strategieführung (Plenumsleitung & Antragssteuerung)\n`;
    }
    if (acc.expiresAt) {
      const formatted = new Date(acc.expiresAt).toLocaleString('de-AT', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      text += `⏳ Gültig bis: ${formatted} Uhr\n`;
    } else {
      text += `⏳ Gültigkeit: Unbegrenzt\n`;
    }

    navigator.clipboard.writeText(text);
    setCopiedId(acc.username);
    setTimeout(() => setCopiedId(null), 3000);
  }

  // 2FA Handlers
  function handleSaveInitial2FAEmail() {
    const clean = initial2FAEmailInput.trim();
    if (!clean || !clean.includes('@')) {
      setTwoFactorError('Bitte eine gültige E-Mail-Adresse für den 2FA-Schutz eingeben.');
      return;
    }
    const updated: AppSettings = {
      ...settings,
      adminEmail: clean,
    };
    onUpdateSettings(updated);
    setTwoFactorError(null);
    showBanner(`2FA-Schutz mit E-Mail „${clean}“ erfolgreich aktiviert!`);
  }

  async function handleRequest2FACode() {
    if (!settings.adminEmail?.trim()) return;
    setTwoFactorLoading(true);
    setTwoFactorError(null);
    try {
      const res = await sendAdmin2FAEmail(settings, settings.adminEmail);
      setTwoFactorStage('code_sent');
      setTwoFactorNewEmail(settings.adminEmail);
      setTwoFactorNewAdminPassword('');
      setTwoFactorNewStrategiePassword('');
      if (res.rateLimited) {
        showBanner(
          'Eingabefeld geöffnet! (Pocketbase E-Mail-Limit erreicht - verwende den empfangenen Link oder Backup-Code).',
        );
      } else {
        showBanner(`2FA-Bestätigungs-E-Mail wurde an ${settings.adminEmail} gesendet!`);
      }
    } catch (err) {
      setTwoFactorStage('code_sent');
      setTwoFactorError('ungültiges Passwort, bitte versuche es erneut!');
    } finally {
      setTwoFactorLoading(false);
    }
  }

  async function handleVerify2FACode(e: React.FormEvent) {
    e.preventDefault();
    if (!settings.adminEmail?.trim() || !twoFactorCodeInput.trim()) return;
    setTwoFactorLoading(true);
    setTwoFactorError(null);
    try {
      const ok = await verifyAdmin2FACode(settings, settings.adminEmail, twoFactorCodeInput);
      if (ok) {
        setTwoFactorStage('verified');
        setTwoFactorCodeInput('');
        setTwoFactorError(null);
        setTwoFactorNewEmail(settings.adminEmail);
        showBanner(
          '2FA erfolgreich bestätigt! Du kannst die Passwörter und die 2FA-E-Mail jetzt ändern.',
        );
      } else {
        setTwoFactorError('ungültiges Passwort, bitte versuche es erneut!');
      }
    } catch (err) {
      setTwoFactorError('ungültiges Passwort, bitte versuche es erneut!');
    } finally {
      setTwoFactorLoading(false);
    }
  }

  function handleSave2FAProtectedChanges(e: React.FormEvent) {
    e.preventDefault();
    if (twoFactorStage !== 'verified') return;

    const nextEmail = twoFactorNewEmail.trim() || settings.adminEmail || '';
    const rawNewAdmin = twoFactorNewAdminPassword.trim();
    const rawNewStrategie = twoFactorNewStrategiePassword.trim();

    if (rawNewAdmin === 'admin') {
      setTwoFactorError('ungültiges Passwort, bitte versuche es erneut!');
      return;
    }

    const nextAdminPassword = rawNewAdmin
      ? hashSipPassword(rawNewAdmin)
      : settings.adminPassword;
    const nextStrategiePassword = rawNewStrategie
      ? hashSipPassword(rawNewStrategie)
      : settings.strategiePassword;

    const updated: AppSettings = {
      ...settings,
      adminPassword: nextAdminPassword,
      strategiePassword: nextStrategiePassword,
      adminEmail: nextEmail,
    };

    onUpdateSettings(updated);
    setTwoFactorStage('idle');
    setTwoFactorNewAdminPassword('');
    setTwoFactorNewStrategiePassword('');
    setTwoFactorError(null);
    showBanner(
      'Admin-Passwort, Strategieführungs-Passwort und 2FA-E-Mail wurden sicher aktualisiert!',
    );
  }
  const roleKeys: SipRoleKey[] = ['strategie', 'mitglied', 'gast'];
  const adminDashboardUsernames = useMemo(
    () => [...new Set(settings.adminDashboardUsernames ?? [])].slice(0, 3),
    [settings.adminDashboardUsernames],
  );
  const adminDashboardSuggestions = useMemo(() => {
    const query = adminAccessQuery.trim().toLocaleLowerCase('de');
    if (!query) return [];

    return settings.memberAccounts
      .filter((account) => !adminDashboardUsernames.includes(account.username))
      .filter(
        (account) =>
          account.name.toLocaleLowerCase('de').includes(query) ||
          account.username.toLocaleLowerCase('de').includes(query),
      )
      .sort((a, b) => comparePeopleByLastName(a.name, b.name))
      .slice(0, 8);
  }, [settings.memberAccounts, adminDashboardUsernames, adminAccessQuery]);

  async function handleToggleAdminDashboardAccess(username: string, enabled: boolean) {
    let nextUsernames = adminDashboardUsernames;

    if (enabled) {
      if (nextUsernames.includes(username)) return;

      if (nextUsernames.length >= 3) {
        showBanner('Der Admin-Button kann höchstens drei weiteren Konten freigeschaltet werden.');
        return;
      }

      nextUsernames = [...nextUsernames, username];
    } else {
      const account = settings.memberAccounts.find((item) => item.username === username);
      const displayName = account?.name ?? username;

      if (!window.confirm(`Die Freischaltung für „${displayName}“ wirklich entfernen?`)) {
        return;
      }

      nextUsernames = nextUsernames.filter((name) => name !== username);
    }

    try {
      await onUpdateSettings({
        ...settings,
        adminDashboardUsernames: nextUsernames,
      });
      showBanner(enabled ? 'Admin-Dashboard freigeschaltet.' : 'Freischaltung entfernt.');
    } catch (error) {
      console.error('Fehler beim Ändern der Admin-Dashboard-Freischaltung:', error);
      showBanner('Die Freischaltung konnte nicht gespeichert werden.');
    }
  }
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

    void onUpdateSettings({
      ...settings,
      roleTabAccess: nextAccess,
    });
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
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black">SiP Administration & Strategie</h1>
            <p className="text-xs text-slate-400">
              Verwalte Zugangsdaten, erhebe Mitglieder zur Strategieführung und sichere Passwörter
              mit 2FA
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowBulkGuestExpirationModal(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-xs sm:text-sm"
            >
              <Clock className="w-4 h-4" />
              <span>Ablaufzeit aller Gäste</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-slate-950 font-bold text-xs sm:text-sm shadow-lg shadow-sky-500/20 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Neuen Zugang anlegen</span>
            </button>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
            activeTab === 'users'
              ? 'bg-sky-500 text-slate-950 shadow-md'
              : 'text-slate-400 hover:bg-slate-800'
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
              ? 'bg-sky-500 text-slate-950 shadow-md'
              : 'text-slate-400 hover:bg-slate-800'
          }`}
        >
          <Settings className="w-4 h-4" />
          <span>Passwörter, 2FA & Cloud</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('permissions')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
            activeTab === 'permissions'
              ? 'bg-sky-500 text-slate-950 shadow-md'
              : 'text-slate-400 hover:bg-slate-800'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Berechtigungen</span>
        </button>
      </div>

      {/* Tab 1: Users & Strategy Team */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 text-white">
            <div>
              <h2 className="font-bold">Konten deaktivieren oder reaktivieren</h2>
              <p className="mt-1 text-xs text-slate-400">
                Ablaufdaten bleiben unverändert. Admin-Konten sind von dieser Aktion ausgenommen.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setAccountStatusScope('all')}
                className={`rounded-lg px-3 py-2 text-xs font-bold ${
                  accountStatusScope === 'all'
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                Alle Konten
              </button>
              <button
                type="button"
                onClick={() => setAccountStatusScope('category')}
                className={`rounded-lg px-3 py-2 text-xs font-bold ${
                  accountStatusScope === 'category'
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                Kategorie
              </button>
              <button
                type="button"
                onClick={() => setAccountStatusScope('individual')}
                className={`rounded-lg px-3 py-2 text-xs font-bold ${
                  accountStatusScope === 'individual'
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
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
                    event.target.value as 'gast' | 'mitglied' | 'strategie' | 'presse',
                  )
                }
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="gast">Gäste</option>
                <option value="mitglied">Mitglieder</option>
                <option value="strategie">Strategieführung</option>
                <option value="presse">Presse</option>
              </select>
            )}

            {accountStatusScope === 'individual' && (
              <div className="space-y-2">
                <input
                  type="search"
                  value={accountStatusSearch}
                  onChange={(event) => setAccountStatusSearch(event.target.value)}
                  placeholder="Name oder Benutzername suchen…"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-slate-800 p-2">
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
                        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-800"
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
                        <span className="ml-auto text-xs text-slate-500">{account.username}</span>
                        <span className="text-xs text-slate-400">
                          {account.isDisabled ? 'Deaktiviert' : 'Aktiv'}
                        </span>
                      </label>
                    ))}
                </div>
                <p className="text-xs text-slate-400">
                  Ausgewählt: {selectedStatusUsernames.length}
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-3">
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
                className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                Auswahl reaktivieren
              </button>
            </div>
          </section>
          {/* Filter Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Person suchen..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-white placeholder-slate-500 text-xs focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0 text-xs">
              <button
                type="button"
                onClick={() => setRoleFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl font-semibold transition cursor-pointer ${
                  roleFilter === 'ALL'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:bg-slate-800'
                }`}
              >
                Alle ({settings.memberAccounts.length})
              </button>

              <button
                type="button"
                onClick={() => setRoleFilter('STRATEGIE')}
                className={`px-3 py-1.5 rounded-xl font-semibold transition cursor-pointer flex items-center gap-1 ${
                  roleFilter === 'STRATEGIE'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-amber-300 hover:bg-slate-800'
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
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-400 hover:bg-slate-800'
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
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-400 hover:bg-slate-800'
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
                    : 'text-slate-400 hover:bg-slate-800'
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
                  <h3 className="md:col-span-2 border-b border-slate-700 pb-1 text-sm font-bold text-slate-300">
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
                          ? 'bg-sky-950/15 border-sky-500/30'
                          : 'bg-slate-900 border-slate-800'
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
                        {acc.isExternal && (
                          <span className="px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 border border-sky-500/40 text-[10px] font-bold">
                            Gast / Extern
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-400 font-mono block">{acc.username}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleCopyCredentials(acc)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
                      title="Zugangsdaten für WhatsApp/Signal kopieren"
                    >
                      {copiedId === acc.username ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {/* Password & Expiration Box */}
                  <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs gap-2 flex-wrap">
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
                          className="w-full px-2.5 py-1 rounded-lg bg-slate-950 border border-sky-500 text-white font-mono text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setEditingPasswordValue(generateRandomMemberPassword())}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-400 transition cursor-pointer shrink-0"
                          title="Zufälliges Passwort generieren"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateUserPassword(acc.username)}
                          className="p-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold transition cursor-pointer shrink-0"
                          title="Passwort speichern"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPasswordUser(null)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer shrink-0"
                          title="Abbrechen"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <div className="flex items-center gap-1.5 font-mono text-slate-300 bg-slate-950 px-2.5 py-1 rounded-lg border border-slate-800">
                          <Key className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>
                            {isPasswordHashed(acc.password) ? '🔒 SHA-256 geschützt' : acc.password}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPasswordUser(acc.username);
                            setEditingPasswordValue(
                              isPasswordHashed(acc.password) ? '' : acc.password,
                            );
                          }}
                          className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-semibold transition cursor-pointer"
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
                      <span className="text-[11px] text-slate-500">Unbegrenzt</span>
                    )}
                  </div>

                  {/* Strategy & Expiration Action Controls */}
                  <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-xs gap-2 flex-wrap">
                    {/* 1-Click Role Toggle: Zur Strategieführung ernennen */}
                    <button
                      type="button"
                      onClick={() => handleToggleStrategieRole(acc.username)}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer border ${
                        isLeader
                          ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-500/40'
                          : 'bg-slate-800 hover:bg-amber-500/10 text-slate-400 hover:text-amber-300 border-slate-700 hover:border-amber-500/30'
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
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] cursor-pointer"
                            title="Um 6 Stunden verlängern"
                          >
                            +6 Std.
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExtendUser(acc.username, 24)}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] cursor-pointer"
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
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] cursor-pointer"
                          >
                            mehr...
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        disabled={deletingUsername === acc.username}
                        onClick={() => handleDeleteUser(acc.username)}
                        className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 transition cursor-pointer"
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
                          className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white text-xs"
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
                          className="px-2 py-1 rounded bg-slate-700 text-slate-200 text-[11px]"
                        >
                          Unbegrenzt
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingExpirationUser(null)}
                          className="px-2 py-1 rounded bg-slate-800 text-slate-400 text-[11px]"
                        >
                          Abbrechen
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* Tab 2: Passwörter, 2FA-Schutz & Cloud-Datenbank */}
      {activeTab === 'settings' && (
        <AdminSecurityAnd2FASection
          settings={settings}
          prepareTotpQr={prepareTotpQr}
          handleResetTotpSecret={handleResetTotpSecret}
          twoFactorStage={twoFactorStage}
          onSetTwoFactorStage={setTwoFactorStage}
          totpVerifyCode={totpVerifyCode}
          onChangeTotpVerifyCode={setTotpVerifyCode}
          handleVerifyTotpForPasswordChange={handleVerifyTotpForPasswordChange}
          handleSave2FAProtectedChanges={handleSave2FAProtectedChanges}
          twoFactorNewAdminPassword={twoFactorNewAdminPassword}
          onChangeNewAdminPassword={setTwoFactorNewAdminPassword}
          twoFactorNewStrategiePassword={twoFactorNewStrategiePassword}
          onChangeNewStrategiePassword={setTwoFactorNewStrategiePassword}
          twoFactorNewEmail={twoFactorNewEmail}
          onChangeNewEmail={setTwoFactorNewEmail}
          onShowManageBackupCodesModal={() => setShowManageBackupCodesModal(true)}
          handleGenerateNewBackupCodes={handleGenerateNewBackupCodes}
        />
      )}

      {/* Tab 3: Rollenbasierte Tab-Berechtigungen */}
      {activeTab === 'permissions' && (
        <AdminRolePermissionsSection
          settings={settings}
          roleKeys={roleKeys}
          tabKeys={tabKeys}
          tabLabels={tabLabels}
          onTabPermissionChange={handleTabPermissionChange}
          adminDashboardUsernames={adminDashboardUsernames}
          adminAccessQuery={adminAccessQuery}
          onChangeAdminAccessQuery={setAdminAccessQuery}
          adminDashboardSuggestions={adminDashboardSuggestions}
          onToggleAdminDashboardAccess={handleToggleAdminDashboardAccess}
        />
      )}

      <AdminTotpSetupModal
        isOpen={showTotpSetupModal}
        onClose={() => setShowTotpSetupModal(false)}
        totpSetupStep={totpSetupStep}
        totpQrDataUrl={totpQrDataUrl}
        totpDraftSecret={totpDraftSecret}
        copiedTotpSecret={copiedTotpSecret}
        onCopySecret={() => {
          navigator.clipboard.writeText(totpDraftSecret);
          setCopiedTotpSecret(true);
          setTimeout(() => setCopiedTotpSecret(false), 2500);
        }}
        totpError={totpError}
        totpVerifyCode={totpVerifyCode}
        onChangeVerifyCode={setTotpVerifyCode}
        onConfirmTotpActivation={handleConfirmTotpActivation}
        generatedBackupCodes={generatedBackupCodes}
        copiedBackupCodesNotice={copiedBackupCodesNotice}
        onCopyBackupCodes={() => {
          navigator.clipboard.writeText(generatedBackupCodes.join('\n'));
          setCopiedBackupCodesNotice(true);
          setTimeout(() => setCopiedBackupCodesNotice(false), 2500);
        }}
        onDownloadBackupCodes={() => downloadBackupCodesTxt(generatedBackupCodes, settings.clubName)}
        onFinishActivation={handleFinishTotpActivationWithBackupCodes}
      />

      <AdminManageBackupCodesModal
        isOpen={showManageBackupCodesModal}
        onClose={() => setShowManageBackupCodesModal(false)}
        settings={settings}
        copiedBackupCodesNotice={copiedBackupCodesNotice}
        onCopyCodes={() => {
          navigator.clipboard.writeText((settings.totpBackupCodes || []).join('\n'));
          setCopiedBackupCodesNotice(true);
          setTimeout(() => setCopiedBackupCodesNotice(false), 2500);
        }}
        onDownloadCodes={() =>
          downloadBackupCodesTxt(settings.totpBackupCodes || [], settings.clubName)
        }
        onGenerateNewCodes={handleGenerateNewBackupCodes}
      />

      {/* Modal: Ablaufzeit aller Gäste ändern */}
      {showBulkGuestExpirationModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl max-w-md w-full text-white space-y-4">
            <h2 className="text-lg font-bold">Ablaufzeit aller Gäste ändern</h2>
            <p className="text-sm text-slate-400">
              Das betrifft{' '}
              {settings.memberAccounts.filter((a) => a.isExternal || a.role === 'gast').length}{' '}
              externe Gästekonten.
            </p>

            <input
              type="datetime-local"
              value={bulkGuestExpirationValue}
              onChange={(e) => setBulkGuestExpirationValue(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!bulkGuestExpirationValue}
                onClick={() => handleSetAllGuestExpiration(bulkGuestExpirationValue)}
                className="px-4 py-2 rounded-xl bg-sky-500 text-slate-950 font-bold text-sm disabled:opacity-50"
              >
                Für alle Gäste festlegen
              </button>
              <button
                type="button"
                onClick={() => handleSetAllGuestExpiration(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-sm"
              >
                Unbegrenzt
              </button>
              <button
                type="button"
                onClick={() => setShowBulkGuestExpirationModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-400 text-sm"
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
