import React, { useState } from 'react';
import {
  Lock,
  User,
  LogIn,
  AlertCircle,
  Eye,
  EyeOff,
  Smartphone,
  KeyRound,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';
import { MemberAccount } from '../types';
import suLogo from '../assets/su-logo.png';
import { PasswordChangeForm } from './PasswordChangeForm';
import { TwoFactorRecovery } from './TwoFactorRecovery';
import { authenticateWithPocketBaseUsers } from '../utils/pocketbaseAuth';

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
      setErrorMsg('ungültiger Benutzername oder Passwort, bitte versuche es erneut');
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
    <div className="min-h-screen bg-graphite-950 flex flex-col justify-center items-center p-4 relative overflow-hidden selection:bg-accent-500 selection:text-graphite-950">
      {/* Background Glows */}
      <div className="absolute top-1/4 -left-32 w-80 h-80 bg-accent-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-32 w-80 h-80 bg-accent-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative w-full max-w-md bg-graphite-900 border border-graphite-800 rounded-3xl p-6 sm:p-8 shadow-2xl text-white">
        {/* Header Icon & Title */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-20 h-20 rounded-2xl bg-white p-2 shadow-xl flex items-center justify-center mb-3">
            <img
              src={suLogo}
              alt="Schülerunion Vorarlberg Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-accent-400 mb-1">
            Schüler:innenparlament
          </span>
          <h1 className="text-2xl font-black text-white">SiP Live-Tool Login</h1>
          <p className="text-xs text-graphite-400 mt-1">Melde dich mit deinen Zugangsdaten an</p>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-start gap-2.5 text-xs text-rose-300 animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
        )}

        {/* STUFE 1: Reguläres Login-Formular */}
        {stage === 'credentials' && (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Username Input */}
            <div className="relative">
              <label className="block text-xs font-semibold text-graphite-300 mb-1">
                Benutzername
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-graphite-400">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="Benutzername"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-graphite-950 border border-graphite-800 text-white placeholder-graphite-500 text-sm focus:outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500"
                />
              </div>

            </div>

            {/* Password Input */}
            <div>
              <label className="block text-xs font-semibold text-graphite-300 mb-1">Passwort</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-graphite-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Passwort"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-graphite-950 border border-graphite-800 text-white placeholder-graphite-500 text-sm focus:outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-graphite-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isVerifying}
              className="disabled:opacity-50 w-full mt-2 flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-accent-500 hover:bg-accent-400 text-on-accent font-bold text-sm transition cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Im SiP anmelden</span>
            </button>
          </form>
        )}

        {/* STUFE 2: 2FA Handycode für Admin */}
        {stage === 'admin_totp' && (
          <form onSubmit={handleTotpSubmit} className="space-y-4 animate-in fade-in">
            <div className="p-4 rounded-2xl bg-accent-500/10 border border-accent-500/30 text-center space-y-1.5">
              <div className="w-10 h-10 mx-auto rounded-xl bg-accent-500/20 text-accent-400 flex items-center justify-center">
                <Smartphone className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-white">Zwei-Faktor-Authentifizierung (2FA)</h3>
              <p className="text-xs text-graphite-300 leading-relaxed">
                Gib den aktuellen 6-stelligen Bestätigungscode aus deiner{' '}
                <strong>Authenticator-App</strong> ein:
              </p>
            </div>

            <div>
              <input
                type="text"
                required
                autoFocus
                maxLength={6}
                value={totpCodeInput}
                onChange={(e) => setTotpCodeInput(e.target.value.replace(/\D/g, ''))}
                placeholder="123456"
                className="w-full py-3 px-4 rounded-xl bg-graphite-950 border border-graphite-700 text-white font-mono text-center tracking-[0.5em] text-2xl font-bold focus:outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500"
              />
            </div>

            <button
              type="submit"
              disabled={isVerifying || totpCodeInput.length !== 6}
              className="w-full py-3 px-4 rounded-xl bg-accent-500 hover:bg-accent-400 disabled:opacity-50 text-on-accent font-bold text-sm transition cursor-pointer flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{isVerifying ? 'Überprüfe Code...' : 'Code bestätigen & anmelden'}</span>
            </button>

            <div className="pt-2 flex flex-col items-center gap-2 text-xs border-t border-graphite-800/60">
              <button
                type="button"
                onClick={() => {
                  setStage('admin_backup_code');
                  setErrorMsg(null);
                }}
                className="text-amber-400 hover:underline cursor-pointer"
              >
                Kein Zugriff auf das Smartphone? Notfallcode verwenden
              </button>
              <button
                type="button"
                onClick={backToCredentials}
                className="text-graphite-400 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Zurück zur Passworteingabe</span>
              </button>
            </div>
          </form>
        )}

        {setupAllowed && (stage === 'admin_totp' || stage === 'admin_backup_code') && (
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setStage('recovery');
            }}
            className="mb-4 w-full min-h-11 rounded-lg border border-graphite-700 px-4 py-2 text-sm font-semibold hover:bg-graphite-800 cursor-pointer"
          >
            Kein Gerät und keine Notfallcodes mehr? 2FA neu einrichten
          </button>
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

        {/* NOTFALLSTUFE: Ersatzcode für Admin */}
        {stage === 'admin_backup_code' && (
          <form onSubmit={handleBackupCodeSubmit} className="space-y-4 animate-in fade-in">
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-1.5">
              <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
                <KeyRound className="w-4 h-4" />
                <span>Admin-Notfallzugang</span>
              </div>
              <p className="text-xs text-graphite-300 leading-relaxed">
                Gib einen deiner 10 Notfallcodes ein. Jeder Code kann genau einmal genutzt werden,
                falls du dein Handy verloren hast.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-graphite-300 mb-1">
                Ersatzcode eingeben (z. B. XXXX-XXXX)
              </label>
              <input
                type="text"
                required
                autoFocus
                value={backupCodeInput}
                onChange={(e) => setBackupCodeInput(e.target.value.toUpperCase())}
                placeholder="XXXX-XXXX"
                className="w-full py-2.5 px-3.5 rounded-xl bg-graphite-950 border border-graphite-700 text-white font-mono text-center tracking-widest text-base font-bold focus:outline-none focus:border-amber-500 uppercase"
              />
            </div>

            <button
              type="submit"
              disabled={isVerifying || !backupCodeInput.trim()}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 disabled:opacity-50 text-on-accent font-bold text-sm shadow-lg shadow-amber-500/25 transition cursor-pointer flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {isVerifying ? 'Prüfe Notfallcode...' : 'Mit Notfallcode als Admin anmelden'}
              </span>
            </button>

            <div className="pt-2 text-center border-t border-graphite-800/60">
              <button
                type="button"
                onClick={backToCredentials}
                className="text-xs text-graphite-400 hover:text-white flex items-center justify-center gap-1 mx-auto cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Zurück zur regulären Anmeldung</span>
              </button>
            </div>
          </form>
        )}

        <div className="mt-6 pt-4 border-t border-graphite-800/80 text-center space-y-2">
          <p className="text-[11px] text-graphite-400 leading-relaxed">
            Zugangsdaten vergessen oder externer Gast? Wende dich an die{' '}
            <strong>Strategieführung</strong> im Plenum.
          </p>
          <p className="text-[11px] text-graphite-500 font-medium">© Elias Mathis</p>
        </div>
      </div>
    </div>
  );
};
