import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { Gavel, LogOut, Wrench, Loader2, Moon, Sun, Users } from 'lucide-react';
import { AppSettings, DEFAULT_SIP_SETTINGS, MemberAccount } from './types';
import suLogo from './assets/su-logo.png';
import { Button } from './components/ui/Button';
import { RoleBadge } from './components/ui/RoleBadge';
import { Copyright } from './components/ui/Copyright';
import { useTheme } from './utils/theme';
import { NotificationButton } from './components/NotificationButton';
import { SipLoginView } from './components/SipLoginView';
import { MaintenanceView } from './MaintenanceView';
import { sipRealtime } from './sip/sipRealtime';
import { useMaintenance } from './utils/maintenance';
import { loadRoleTabAccess, saveRoleTabAccess } from './utils/sharedSettings';

const SipAdminView = lazy(() =>
  import('./components/SipAdminView').then((m) => ({ default: m.SipAdminView })),
);
const SipMainView = lazy(() =>
  import('./sip/components/SipMainView').then((m) => ({ default: m.SipMainView })),
);

import {
  clearPocketBaseAuth,
  getTwoFactorStatus,
  listPocketBaseUsers,
  LOW_BACKUP_CODES,
  refreshPocketBaseSession,
} from './utils/pocketbaseAuth';
import { askConfirm, showMessage } from './components/ui/dialogs';

const STORAGE_KEYS = {
  SETTINGS: 'sip_local_settings_v4',
  // Nur noch lesen, nie überschreiben oder löschen
  LEGACY_SETTINGS: 'sip_standalone_settings_v3',
  // Erst nach vollständiger Anmeldung (inkl. 2FA) gesetzt; enthält nur die Konto-ID
  SESSION_USER_ID: 'sip_session_user_id_v4',
};

const SESSION_REFRESH_INTERVAL_MS = 60_000;

function loadLocalSettings(): AppSettings {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEYS.SETTINGS) ||
      localStorage.getItem(STORAGE_KEYS.LEGACY_SETTINGS);
    if (raw) {
      const saved = JSON.parse(raw);
      return {
        ...DEFAULT_SIP_SETTINGS,
        roleTabAccess: saved.roleTabAccess,
      };
    }
  } catch (err) {
    console.error('Lokale Einstellungen konnten nicht gelesen werden:', err);
  }
  return DEFAULT_SIP_SETTINGS;
}

function getSessionUserId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.SESSION_USER_ID);
  } catch {
    return null;
  }
}

function setSessionUserId(id: string | null) {
  try {
    if (id) localStorage.setItem(STORAGE_KEYS.SESSION_USER_ID, id);
    else localStorage.removeItem(STORAGE_KEYS.SESSION_USER_ID);
  } catch {
    // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
  }
}

/**
 * Stellt die Daten auf dieses Konto ein, bevor etwas angezeigt wird. War schon ein anderes Konto oder
 * eine andere Rolle aktiv, lädt die Seite neu, damit nichts davon im Speicher bleibt.
 */
function prepareDataFor(account: MemberAccount): boolean {
  if (sipRealtime.setUser(account)) return true;
  window.location.reload();
  return false;
}

export const App: React.FC = () => {
  const [theme, toggleTheme] = useTheme();
  // Wird im Admin-Bereich unter „Wartung“ geschaltet und liegt auf dem Server
  const maintenance = useMaintenance();
  const [settings, setSettings] = useState<AppSettings>(loadLocalSettings);
  const [currentUser, setCurrentUser] = useState<MemberAccount | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState(true);
  const [currentView, setCurrentView] = useState<'parliament' | 'admin'>('parliament');
  const currentUserId = currentUser?.id;
  const isAdmin = currentUser?.role === 'admin';
  const [backupCodesLeft, setBackupCodesLeft] = useState<number | null>(null);

  // Anmeldung wiederherstellen: nur mit gültigem Token und abgeschlossener Anmeldung
  useEffect(() => {
    let cancelled = false;
    async function restore() {
      const sessionUserId = getSessionUserId();
      const account = sessionUserId ? await refreshPocketBaseSession() : null;
      if (cancelled) return;
      if (account && account.id === sessionUserId) {
        if (!prepareDataFor(account)) return;
        setCurrentUser(account);
      } else {
        clearPocketBaseAuth();
        setSessionUserId(null);
      }
      setIsRestoringSession(false);
    }
    void restore();
    return () => {
      cancelled = true;
    };
  }, []);

  // Rolle, Sperre und Ablaufzeit regelmäßig vom Server übernehmen
  useEffect(() => {
    if (!currentUserId) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      const account = await refreshPocketBaseSession();
      if (cancelled) {
        // Während der Anfrage abgemeldet: erneuertes Token nicht behalten
        if (!getSessionUserId()) clearPocketBaseAuth();
        return;
      }
      if (account && account.id === currentUserId) {
        if (prepareDataFor(account)) setCurrentUser(account);
      } else {
        endSession(false);
      }
    }, SESSION_REFRESH_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [currentUserId]);

  // In einem anderen Tab abgemeldet oder mit einem anderen Konto angemeldet
  useEffect(() => {
    if (!currentUserId) return;
    function handleStorage(event: StorageEvent) {
      if (event.key !== STORAGE_KEYS.SESSION_USER_ID || event.newValue === currentUserId) return;
      if (event.newValue) window.location.reload();
      else endSession(false);
    }
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [currentUserId]);

  // Admins nach der Anmeldung (und nach dem Admin-Bereich) an neue Notfallcodes erinnern
  useEffect(() => {
    setBackupCodesLeft(null);
    if (!currentUserId || !isAdmin || currentView === 'admin') return;
    let cancelled = false;
    getTwoFactorStatus()
      .then((status) => {
        if (!cancelled && status.enabled) setBackupCodesLeft(status.codesLeft);
      })
      .catch((err) => console.warn('2FA-Status konnte nicht geladen werden:', err));
    return () => {
      cancelled = true;
    };
  }, [currentUserId, isAdmin, currentView]);

  // Kontenliste laden. Wer alle Konten sehen darf, entscheidet die List-Regel des Servers.
  const reloadAccounts = useCallback(async () => {
    const memberAccounts = await listPocketBaseUsers();
    setSettings((prev) => ({ ...prev, memberAccounts }));
  }, []);

  useEffect(() => {
    if (!currentUserId) {
      setSettings((prev) => ({ ...prev, memberAccounts: [] }));
      return;
    }
    reloadAccounts().catch((err) =>
      console.error('[PocketBase Users] Kontenliste konnte nicht geladen werden:', err),
    );
  }, [currentUserId, currentUser?.role, reloadAccounts]);

  // Sitzungsdaten erst nach der Anmeldung laden, damit der Server sie schützen kann
  useEffect(() => {
    if (currentUserId) sipRealtime.init(settings);
  }, [currentUserId]);

  // Sichtbare Bereiche gelten für alle Geräte und liegen auf dem Server. Jede Minute neu laden.
  // Ohne Antwort vom Server bleibt der Stand dieses Browsers.
  useEffect(() => {
    if (!currentUserId) return;
    let cancelled = false;
    async function load() {
      const roleTabAccess = await loadRoleTabAccess();
      if (cancelled || !roleTabAccess) return;
      storeLocalSettings(roleTabAccess);
      setSettings((prev) => ({ ...prev, roleTabAccess }));
    }
    void load();
    const timer = setInterval(() => void load(), SESSION_REFRESH_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [currentUserId]);

  function storeLocalSettings(roleTabAccess: AppSettings['roleTabAccess']) {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify({ roleTabAccess }));
    } catch {
      // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
    }
  }

  /** Speichert die sichtbaren Bereiche für alle Geräte. Konten liegen ausschließlich in PocketBase. */
  async function handleSaveSettings(changes: Pick<AppSettings, 'roleTabAccess'>) {
    const previous = settings.roleTabAccess;
    setSettings((prev) => ({ ...prev, ...changes }));
    if (!changes.roleTabAccess) return;
    try {
      await saveRoleTabAccess(changes.roleTabAccess);
      storeLocalSettings(changes.roleTabAccess);
    } catch (err) {
      console.error('Sichtbare Bereiche konnten nicht gespeichert werden:', err);
      setSettings((prev) => ({ ...prev, roleTabAccess: previous }));
      showMessage('Die Änderung wurde nicht gespeichert. Bitte versuche es noch einmal.', 'no');
    }
  }

  function handleLoginSuccess(account: MemberAccount) {
    setSessionUserId(account.id);
    if (prepareDataFor(account)) setCurrentUser(account);
  }

  async function handleLogout() {
    if (
      sipRealtime.hasUnsavedChanges() &&
      !(await askConfirm({
        title: 'Noch nicht gespeichert',
        message:
          'Deine letzten Änderungen sind noch nicht auf dem Server gespeichert. Wenn du dich jetzt abmeldest, gehen sie verloren.',
        confirmLabel: 'Trotzdem abmelden',
        danger: true,
      }))
    ) {
      return;
    }
    endSession(true);
  }

  /**
   * `discard`: Auch ungespeicherte Änderungen verwerfen. Läuft dagegen nur die Anmeldung ab, bleiben
   * sie erhalten, bis sich dasselbe Konto wieder anmeldet. Ein anderes Konto bekommt sie nie.
   */
  function endSession(discard: boolean) {
    const keepChanges = !discard && sipRealtime.hasUnsavedChanges();
    setSessionUserId(null);
    clearPocketBaseAuth();
    setCurrentUser(null);
    setCurrentView('parliament');
    if (!keepChanges) {
      sipRealtime.clearUserData();
      window.location.reload();
    }
  }

  const canAccessAdminDashboard = currentUser?.role === 'admin';

  function handleAdminButtonClick() {
    if (!canAccessAdminDashboard) return;
    setCurrentView(currentView === 'admin' ? 'parliament' : 'admin');
  }

  const [maintenanceBypassed, setMaintenanceBypassed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sip_maintenance_bypass') === 'true';
    } catch {
      return false;
    }
  });

  // Nur ein angemeldeter Admin kommt an der Wartungsseite vorbei. Meldet er sich ab oder ist ein
  // anderes Konto angemeldet, erscheint wieder die Wartungsseite.
  if (maintenance.active && !(maintenanceBypassed && (isRestoringSession || isAdmin))) {
    return (
      <MaintenanceView
        estimatedTime={maintenance.message}
        onBypass={(account) => {
          localStorage.setItem('sip_maintenance_bypass', 'true');
          handleLoginSuccess(account);
          setMaintenanceBypassed(true);
        }}
      />
    );
  }

  if (isRestoringSession) {
    return (
      <div className="min-h-screen bg-page flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-fg" />
      </div>
    );
  }

  // 1. Vorgeschaltetes Login-Fenster wenn nicht angemeldet
  if (!currentUser) {
    return <SipLoginView onLoginSuccess={handleLoginSuccess} />;
  }

  // 2. Angemeldeter Bereich
  return (
    <div className="min-h-screen bg-page text-fg flex flex-col font-sans selection:bg-accent-500 selection:text-on-accent">
      <header className="sticky top-0 z-40 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-panel px-4 py-2 sm:px-5">
        <button
          type="button"
          onClick={() => setCurrentView('parliament')}
          aria-label="Schüler:innenparlament, zur Sitzung"
          className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
        >
          <img
            src={suLogo}
            alt=""
            className="h-9 w-9 shrink-0 rounded-md bg-white object-contain p-1"
          />
          {/* Wird gekürzt statt überdeckt, wenn rechts viele Knöpfe stehen */}
          <span className="hidden min-w-0 truncate text-[17px] leading-tight font-semibold sm:inline">
            Schüler:innenparlament
          </span>
        </button>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <span className="flex flex-wrap items-center gap-2">
            {/* Erst am Laptop: Auf dem Tablet reicht die Rolle, sonst wird es zu eng */}
            <span className="hidden max-w-48 truncate text-[15px] lg:inline">
              {currentUser.name}
            </span>
            <RoleBadge role={currentUser.role} />
          </span>
          {maintenance.active && maintenanceBypassed && isAdmin && (
            <Button
              variant="quiet"
              title="Zurück zum Wartungsbildschirm"
              aria-label="Wartungsansicht"
              onClick={() => {
                localStorage.removeItem('sip_maintenance_bypass');
                setMaintenanceBypassed(false);
              }}
            >
              <Wrench className="h-4 w-4" aria-hidden="true" />
              <span className="hidden xl:inline">Wartungsansicht</span>
            </Button>
          )}
          {canAccessAdminDashboard && (
            <Button
              onClick={handleAdminButtonClick}
              aria-label={currentView === 'admin' ? 'Zur Sitzung' : 'Admin & Konten'}
            >
              {currentView === 'admin' ? (
                <Gavel className="h-4 w-4 sm:hidden" aria-hidden="true" />
              ) : (
                <Users className="h-4 w-4 sm:hidden" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {currentView === 'admin' ? 'Zur Sitzung' : 'Admin & Konten'}
              </span>
            </Button>
          )}
          <NotificationButton />
          <Button
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Dunkel anzeigen' : 'Hell anzeigen'}
            title={theme === 'light' ? 'Dunkel anzeigen' : 'Hell anzeigen'}
          >
            {theme === 'light' ? (
              <Moon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Sun className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="hidden lg:inline">{theme === 'light' ? 'Dunkel' : 'Hell'}</span>
          </Button>
          <Button onClick={handleLogout} aria-label="Abmelden">
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Abmelden</span>
          </Button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1">
        {backupCodesLeft !== null && backupCodesLeft <= LOW_BACKUP_CODES && (
          <div role="alert" className="flex flex-wrap items-center gap-3 px-4 pt-4 sm:px-5">
            <span>
              {backupCodesLeft === 0
                ? 'Du hast keine 2FA-Notfallcodes mehr.'
                : `Nur noch ${backupCodesLeft} 2FA-Notfallcode${backupCodesLeft === 1 ? '' : 's'} übrig.`}{' '}
              Erstelle neue unter „Admin &amp; Konten“ → „2FA &amp; Cloud“.
            </span>
            <button
              type="button"
              onClick={() => setCurrentView('admin')}
              className="min-h-11 px-4 py-2 rounded-lg border border-accent-500 font-semibold hover:bg-raised cursor-pointer"
            >
              Zum Admin-Bereich
            </button>
          </div>
        )}
        <Suspense
          fallback={
            <div className="flex flex-col items-center justify-center py-24 text-muted gap-3">
              <Loader2 className="w-7 h-7 animate-spin text-fg" />
              <span className="text-sm font-medium">Lade Ansicht...</span>
            </div>
          }
        >
          {currentView === 'admin' && canAccessAdminDashboard ? (
            <div className="space-y-5 px-4 py-5 sm:px-5">
              <SipAdminView
                settings={settings}
                onUpdateSettings={(changes) => void handleSaveSettings(changes)}
                onReloadAccounts={reloadAccounts}
                onLogout={handleLogout}
              />
            </div>
          ) : (
            <SipMainView
              settings={settings}
              currentMember={currentUser}
              isAdminUnlocked={currentUser.role === 'admin'}
            />
          )}
        </Suspense>
      </main>

      {/* Footer */}
      <footer className="py-4 text-center text-sm text-muted border-t border-line flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-3">
        <span>
          Schüler:innenparlament (SiP) • Angemeldet als{' '}
          <strong className="text-muted font-medium">{currentUser.name}</strong> (
          {currentUser.username})
        </span>
        <span className="hidden sm:inline text-muted">•</span>
        <Copyright className="text-muted font-medium" />
      </footer>
    </div>
  );
};
export default App;
