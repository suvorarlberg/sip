import React, { useState } from 'react';
import { Button } from './components/ui/Button';
import { Field, fieldClass, Notice } from './components/ui/Field';
import { Modal } from './components/ui/Modal';
import { Copyright } from './components/ui/Copyright';
import suLogo from './assets/su-logo.png';
import { TwoFactorRecovery } from './components/TwoFactorRecovery';
import { MemberAccount } from './types';
import { authenticateWithPocketBaseUsers, clearPocketBaseAuth } from './utils/pocketbaseAuth';

interface MaintenanceViewProps {
  onBypass: (account: MemberAccount) => void;
  estimatedTime?: string;
}

export const MaintenanceView: React.FC<MaintenanceViewProps> = ({
  onBypass,
  estimatedTime = '',
}) => {
  const [showAdminBypass, setShowAdminBypass] = useState(false);
  const [bypassKey, setBypassKey] = useState('');
  const [bypassUser, setBypassUser] = useState('admin');
  const [bypassError, setBypassError] = useState<string | null>(null);
  const [bypassCode, setBypassCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [setupAllowed, setSetupAllowed] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      window.location.reload();
    }, 600);
  };

  const handleBypassSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isChecking) return;
    setIsChecking(true);
    setBypassError(null);
    const result = await authenticateWithPocketBaseUsers(
      bypassUser,
      bypassKey,
      needsCode ? bypassCode : undefined,
    );
    setIsChecking(false);
    setBypassCode('');
    if (result.account?.role === 'admin') {
      onBypass(result.account);
    } else if (result.account || result.mustChangePassword) {
      clearPocketBaseAuth();
      setBypassError('Dafür brauchst du ein Admin-Konto.');
    } else {
      setNeedsCode(Boolean(result.needsCode));
      setSetupAllowed(Boolean(result.setupAllowed));
      if (!result.needsCode && !result.errorReason && result.setupAllowed) setShowRecovery(true);
      setBypassError(result.errorReason ?? null);
    }
  };

  function closeBypass() {
    setShowAdminBypass(false);
    setShowRecovery(false);
    setBypassError(null);
    setBypassKey('');
  }

  return (
    <div className="flex min-h-screen flex-col bg-page text-fg">
      <header className="flex items-center gap-2.5 border-b border-line bg-panel px-4 py-3 sm:px-5">
        <img src={suLogo} alt="" className="h-9 w-9 rounded-md bg-white object-contain p-1" />
        <span className="text-[17px] font-semibold">Schüler:innenparlament</span>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-10 text-center">
        <p className="text-balance text-muted">
          <span
            aria-hidden="true"
            className="mr-2 inline-block h-2.5 w-2.5 rounded-full border border-control bg-accent-500"
          />
          Geplante Wartungs- und Optimierungsarbeiten
        </p>
        <h1 className="text-[32px] leading-tight font-bold text-balance">
          Das SiP-Portal wird umgebaut.
        </h1>
        {estimatedTime.trim() && (
          <p className="text-[17px] text-balance wrap-anywhere">
            Voraussichtliche Wiederverfügbarkeit: {estimatedTime}
          </p>
        )}
        <Button isLoading={isRefreshing} onClick={handleManualRefresh}>
          Noch einmal laden
        </Button>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-[15px] text-muted sm:px-5">
        <Copyright />
        <Button variant="quiet" onClick={() => setShowAdminBypass(true)}>
          Admin-Zugang
        </Button>
      </footer>

      {showAdminBypass && (
        <Modal title="Wartung umgehen" maxWidth="md" onClose={closeBypass}>
          {showRecovery ? (
            <TwoFactorRecovery
              username={bypassUser.trim()}
              password={bypassKey}
              onClose={() => {
                setShowRecovery(false);
                setSetupAllowed(false);
                setNeedsCode(false);
                setBypassKey('');
                setBypassError(null);
              }}
            />
          ) : (
            <form onSubmit={handleBypassSubmit} className="flex flex-col gap-4">
              <p className="text-muted">Dafür brauchst du ein Admin-Konto.</p>
              <Field label="Benutzername">
                <input
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  value={bypassUser}
                  onChange={(e) => setBypassUser(e.target.value)}
                  className={fieldClass}
                />
              </Field>
              <Field label="Passwort">
                <input
                  type="password"
                  autoComplete="current-password"
                  autoFocus
                  value={bypassKey}
                  onChange={(e) => {
                    setBypassKey(e.target.value);
                    setBypassError(null);
                  }}
                  className={fieldClass}
                />
              </Field>
              {needsCode && (
                <Field label="Code aus der App oder Notfallcode">
                  <input
                    type="text"
                    autoComplete="one-time-code"
                    autoFocus
                    value={bypassCode}
                    onChange={(e) => setBypassCode(e.target.value)}
                    className={fieldClass}
                  />
                </Field>
              )}
              {bypassError && <Notice tone="no">{bypassError}</Notice>}
              {needsCode && setupAllowed && (
                <Button onClick={() => setShowRecovery(true)}>
                  Kein Gerät und keine Notfallcodes mehr? 2FA neu einrichten
                </Button>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <Button onClick={closeBypass}>Abbrechen</Button>
                <Button type="submit" variant="primary" isLoading={isChecking}>
                  Anmelden
                </Button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
};

export default MaintenanceView;
