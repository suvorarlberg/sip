import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Button } from './ui/Button';
import { Field, fieldClass, Notice } from './ui/Field';
import { MemberAccount } from '../types';
import suLogo from '../assets/su-logo.png';
import { PasswordChangeForm } from './PasswordChangeForm';
import { TwoFactorRecovery } from './TwoFactorRecovery';
import { authenticateWithPocketBaseUsers } from '../utils/pocketbaseAuth';
import { Copyright } from './ui/Copyright';

interface SipLoginViewProps {
  onLoginSuccess: (account: MemberAccount) => void;
}

export const SipLoginView: React.FC<SipLoginViewProps> = ({
  onLoginSuccess,
}) => {
  const [stage, setStage] = useState<
    'credentials' | 'admin_totp' | 'admin_backup_code' | 'recovery' | 'change_password'
  >('credentials');
  const [setupAllowed, setSetupAllowed] = useState(false);
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [totpCodeInput, setTotpCodeInput] = useState('');
  const [backupCodeInput, setBackupCodeInput] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function backToCredentials() {
    setPasswordInput('');
    setTotpCodeInput('');
    setBackupCodeInput('');
    setErrorMsg(null);
    setSetupAllowed(false);
    setStage('credentials');
  }

  // Der Server gibt erst mit richtigem Passwort UND (falls aktiv) richtigem Code ein Token heraus.
  async function submitLogin(code?: string, newPassword?: string) {
    if (isVerifying) return;
    setErrorMsg(null);
    const rawUser = usernameInput.trim();
    const rawPass = newPassword ?? passwordInput.trim();
    if (!rawUser || !rawPass) {
      setErrorMsg('Benutzername oder Passwort ist falsch. Bitte versuch es noch einmal.');
      return;
    }

    setIsVerifying(true);
    try {
      const result = await authenticateWithPocketBaseUsers(rawUser, rawPass, code);
      if (result.account) {
        onLoginSuccess(result.account);
        return;
      }
      setTotpCodeInput('');
      setBackupCodeInput('');
      setErrorMsg(result.errorReason ?? null);
      setSetupAllowed(Boolean(result.setupAllowed));
      if (result.needsCode && stage === 'credentials') setStage('admin_totp');
      // Noch gar keine 2FA eingerichtet und vom Superuser freigegeben
      if (!result.needsCode && !result.errorReason && result.setupAllowed) setStage('recovery');
      if (result.mustChangePassword) setStage('change_password');
      // Passwort ist geändert, nur die Anmeldung danach hat nicht geklappt
      else if (newPassword && !result.needsCode) setStage('credentials');
    } finally {
      setIsVerifying(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitLogin();
  }

  function handleTotpSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitLogin(totpCodeInput);
  }

  function handleBackupCodeSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitLogin(backupCodeInput);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-page p-4 text-fg">
      <main className="flex w-full max-w-md flex-col gap-5 rounded-lg border border-line bg-panel p-5 sm:p-7">
        <div className="flex items-center gap-3">
          <img src={suLogo} alt="" className="h-12 w-12 rounded-md bg-white object-contain p-1" />
          <div>
            <h1 className="text-[21px] leading-tight font-bold">Schüler:innenparlament</h1>
            <p className="text-[15px] text-muted">Anmeldung</p>
          </div>
        </div>

        {errorMsg && <Notice tone="no">{errorMsg}</Notice>}

        {stage === 'credentials' && (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Field label="Benutzername">
              <input
                type="text"
                required
                autoComplete="username"
                autoCapitalize="none"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                className={fieldClass}
              />
            </Field>
            <div className="flex flex-col gap-1">
              <label htmlFor="login-password" className="text-[15px] text-muted">
                Passwort
              </label>
              <div className="flex gap-2">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className={`${fieldClass} min-w-0`}
                />
                <Button
                  aria-label={showPassword ? 'Passwort verbergen' : 'Passwort anzeigen'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? (
                    <EyeOff className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-5 w-5" aria-hidden="true" />
                  )}
                </Button>
              </div>
            </div>
            <Button type="submit" variant="primary" fullWidth isLoading={isVerifying}>
              Anmelden
            </Button>
          </form>
        )}

        {stage === 'admin_totp' && (
          <form onSubmit={handleTotpSubmit} className="flex flex-col gap-4">
            <Field label="6-stelliger Code aus deiner Authenticator-App">
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                autoFocus
                maxLength={6}
                value={totpCodeInput}
                onChange={(e) => setTotpCodeInput(e.target.value.replace(/\D/g, ''))}
                className={`${fieldClass} text-center font-mono tracking-[0.3em]`}
              />
            </Field>
            <Button
              type="submit"
              variant="primary"
              fullWidth
              isLoading={isVerifying}
              disabled={totpCodeInput.length !== 6}
            >
              Code bestätigen
            </Button>
            <Button
              onClick={() => {
                setStage('admin_backup_code');
                setErrorMsg(null);
              }}
            >
              Notfallcode verwenden
            </Button>
            <Button variant="quiet" onClick={backToCredentials}>
              Zurück
            </Button>
          </form>
        )}

        {stage === 'admin_backup_code' && (
          <form onSubmit={handleBackupCodeSubmit} className="flex flex-col gap-4">
            <Field label="Notfallcode" hint="Jeder Code gilt nur einmal.">
              <input
                type="text"
                required
                autoFocus
                autoComplete="off"
                value={backupCodeInput}
                onChange={(e) => setBackupCodeInput(e.target.value.toUpperCase())}
                placeholder="XXXX-XXXX"
                className={`${fieldClass} text-center font-mono tracking-widest uppercase`}
              />
            </Field>
            <Button
              type="submit"
              variant="primary"
              fullWidth
              isLoading={isVerifying}
              disabled={!backupCodeInput.trim()}
            >
              Mit Notfallcode anmelden
            </Button>
            <Button variant="quiet" onClick={backToCredentials}>
              Zurück
            </Button>
          </form>
        )}

        {setupAllowed && (stage === 'admin_totp' || stage === 'admin_backup_code') && (
          <Button
            onClick={() => {
              setErrorMsg(null);
              setStage('recovery');
            }}
          >
            Kein Gerät und keine Notfallcodes mehr? 2FA neu einrichten
          </Button>
        )}

        {stage === 'change_password' && (
          <PasswordChangeForm
            username={usernameInput.trim()}
            temporaryPassword={passwordInput.trim()}
            onChanged={(newPassword) => {
              setPasswordInput(newPassword);
              void submitLogin(undefined, newPassword);
            }}
            onCancel={backToCredentials}
          />
        )}

        {stage === 'recovery' && (
          <TwoFactorRecovery
            username={usernameInput.trim()}
            password={passwordInput.trim()}
            onClose={backToCredentials}
          />
        )}

        <div className="flex flex-col gap-1 border-t border-line pt-4 text-[15px] text-muted">
          <p>Zugangsdaten vergessen? Wende dich an die Strategieführung.</p>
          <p>
            <Copyright />
          </p>
        </div>
      </main>
    </div>
  );
};
