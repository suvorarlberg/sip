import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { ShieldCheck, User, LogOut, Star, Wrench, Loader2 } from 'lucide-react';
import {
  AppSettings,
  DEFAULT_SIP_SETTINGS,
  MemberAccount,
} from './types';
import suLogo from './assets/su-logo.png';
import { SipLoginView } from './components/SipLoginView';
import { MaintenanceView } from './MaintenanceView';
import { sipRealtime } from './sip/sipRealtime';

const SipAdminView = lazy(() =>
  import('./components/SipAdminView').then((m) => ({ default: m.SipAdminView })),
);
const SipMainView = lazy(() =>
  import('./sip/components/SipMainView').then((m) => ({ default: m.SipMainView })),
);

/**
 * Schalter für den Wartungsmodus während der System-Überarbeitung.
 * Auf `false` setzen, sobald das SiP-Portal für alle Delegierten wieder live gehen soll.
 */
export const MAINTENANCE_MODE_ACTIVE = true;
import {
  clearPocketBaseAuth,
  getTwoFactorStatus,
  listPocketBaseUsers,
  LOW_BACKUP_CODES,
  refreshPocketBaseSession,
} from './utils/pocketbaseAuth';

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
  } catch {}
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

  /** Speichert nur Einstellungen dieses Browsers. Konten liegen ausschließlich in PocketBase. */
  function handleSaveLocalSettings(changes: Pick<AppSettings, 'roleTabAccess'>) {
    localStorage.setItem(
      STORAGE_KEYS.SETTINGS,
      JSON.stringify({ roleTabAccess: changes.roleTabAccess }),
    );
    setSettings((prev) => ({ ...prev, ...changes }));
  }

  function handleLoginSuccess(account: MemberAccount) {
    setSessionUserId(account.id);
    if (prepareDataFor(account)) setCurrentUser(account);
  }

  function handleLogout() {
    if (
      sipRealtime.hasUnsavedChanges() &&
      !window.confirm(
        'Deine letzten Änderungen sind noch nicht auf dem Server gespeichert. ' +
          'Wenn du dich jetzt abmeldest, gehen sie verloren. Trotzdem abmelden?',
      )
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

  if (MAINTENANCE_MODE_ACTIVE && !maintenanceBypassed) {
    return (
      <MaintenanceView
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
      <div className="min-h-screen bg-graphite-950 flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-accent-500" />
      </div>
    );
  }

  // 1. Vorgeschaltetes Login-Fenster wenn nicht angemeldet
  if (!currentUser) {
    return (
      <SipLoginView onLoginSuccess={handleLoginSuccess} />
    );
  }

  // 2. Angemeldeter Bereich
  return (
    <div className="min-h-screen bg-[#232426] text-[#F4F2ED] flex flex-col font-sans selection:bg-[#FECA00] selection:text-[#1E1F22]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 bg-[#27282B] text-[#F4F2ED] border-b border-[#34363C]">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-2.5 flex items-center justify-between gap-3">
          <div
            onClick={() => setCurrentView('parliament')}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <div className="w-8 h-8 rounded bg-[#F4F2ED] p-1 flex items-center justify-center shrink-0">
              <img
                src={suLogo}
                alt="Schülerunion Vorarlberg"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-[#C6C3BC] group-hover:text-[#F4F2ED] block leading-tight transition-colors">
                Schüler:innenparlament
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {MAINTENANCE_MODE_ACTIVE && maintenanceBypassed && isAdmin && (
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('sip_maintenance_bypass');
                  setMaintenanceBypassed(false);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-[#9A9790] hover:text-[#F4F2ED] hover:bg-[#323438] transition-colors cursor-pointer"
                title="Zurück zum Wartungsbildschirm"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Wartungsansicht</span>
              </button>
            )}

            {/* View Switch: Parlament vs. Admin-Bereich */}
            {canAccessAdminDashboard && (
              <button
                type="button"
                onClick={handleAdminButtonClick}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs transition-colors cursor-pointer ${
                  currentView === 'admin'
                    ? 'bg-[#FECA00] text-[#1E1F22] font-semibold'
                    : 'border border-[#3A3C42] bg-transparent hover:bg-[#323438] text-[#C6C3BC] hover:text-[#F4F2ED] font-medium'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{currentView === 'admin' ? 'Zum Plenum' : 'Admin & Konten'}</span>
              </button>
            )}

            {/* User info (inline, without extra box) */}
            <div className="hidden sm:flex items-center gap-1.5 pl-2 ml-1 border-l border-[#34363C] text-xs text-[#9A9790]">
              <User className="w-3.5 h-3.5 text-[#9A9790]" />
              <span className="font-medium text-[#E6E4DD]">{currentUser.name}</span>
              {currentUser.role === 'strategie' && (
                <span className="text-[10px] text-[#9A9790] font-normal">
                  (Strategie)
                </span>
              )}
              {currentUser.role === 'admin' && (
                <span className="text-[10px] text-[#9A9790] font-normal">
                  (Admin)
                </span>
              )}
              {currentUser.isExternal && (
                <span className="text-[10px] text-[#9A9790] font-normal">
                  (Gast)
                </span>
              )}
            </div>

            {/* Logout button */}
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[#9A9790] hover:text-[#F4F2ED] hover:bg-[#323438] text-xs font-medium transition-colors cursor-pointer"
              title="Abmelden"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Abmelden</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 py-5">
        {backupCodesLeft !== null && backupCodesLeft <= LOW_BACKUP_CODES && (
          <div
            role="alert"
            className="max-w-5xl mx-auto mb-4 px-3 sm:px-6 text-sm flex flex-wrap items-center gap-3"
          >
            <span>
              {backupCodesLeft === 0
                ? 'Du hast keine 2FA-Notfallcodes mehr.'
                : `Nur noch ${backupCodesLeft} 2FA-Notfallcode${backupCodesLeft === 1 ? '' : 's'} übrig.`}{' '}
              Erstelle neue unter „Admin &amp; Konten“ → „2FA &amp; Cloud“.
            </span>
            <button
              type="button"
              onClick={() => setCurrentView('admin')}
              className="min-h-11 px-4 py-2 rounded-lg border border-[#FECA00] font-semibold hover:bg-[#323438] cursor-pointer"
            >
              Zum Admin-Bereich
            </button>
          </div>
        )}
        <Suspense
          fallback={
            <div className="flex flex-col items-center justify-center py-24 text-[#9A9790] gap-3">
              <Loader2 className="w-7 h-7 animate-spin text-[#FECA00]" />
              <span className="text-xs font-medium">Lade Ansicht...</span>
            </div>
          }
        >
          {currentView === 'admin' && canAccessAdminDashboard ? (
            <div className="max-w-5xl mx-auto px-3 sm:px-6">
              <SipAdminView
                settings={settings}
                onUpdateSettings={handleSaveLocalSettings}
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
      <footer className="py-4 text-center text-xs text-[#9A9790] border-t border-[#323438] flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-3">
        <span>
          Schüler:innenparlament (SiP) • Angemeldet als <strong className="text-[#C6C3BC] font-medium">{currentUser.name}</strong> (
          {currentUser.username})
        </span>
        <span className="hidden sm:inline text-[#383A40]">•</span>
        <span className="text-[#C6C3BC] font-medium">© Elias Mathis</span>
      </footer>
    </div>
  );
};
export default App;
