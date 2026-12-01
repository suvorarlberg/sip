import React, { useState } from 'react';
import { changeTemporaryPassword, OWN_PASSWORD_MIN_LENGTH } from '../utils/pocketbaseAuth';
import {
  twoFactorInputClass as inputClass,
  twoFactorPrimaryClass as primaryClass,
  twoFactorSecondaryClass as secondaryClass,
} from './TwoFactorSetupSteps';

interface PasswordChangeFormProps {
  username: string;
  temporaryPassword: string;
  onChanged: (newPassword: string) => void;
  onCancel: () => void;
}

/** Erste Anmeldung: vorläufiges Passwort durch ein eigenes ersetzen */
export const PasswordChangeForm: React.FC<PasswordChangeFormProps> = ({
  username,
  temporaryPassword,
  onChanged,
  onCancel,
}) => {
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (password !== repeat) {
      setError('Die beiden Passwörter sind nicht gleich.');
      return;
    }
    setBusy(true);
    setError(null);
    const errorReason = await changeTemporaryPassword(username, temporaryPassword, password);
    setBusy(false);
    if (errorReason) setError(errorReason);
    else onChanged(password);
  }

  return (
    <form className="space-y-3" onSubmit={handleSubmit}>
      <h2 className="font-bold">Eigenes Passwort festlegen</h2>
      <p className="text-sm text-graphite-300">
        Dein bisheriges Passwort ist nur vorläufig. Wähle jetzt ein eigenes mit mindestens{' '}
        {OWN_PASSWORD_MIN_LENGTH} Zeichen. Verwende keines, das du schon woanders benutzt.
      </p>
      <input type="text" autoComplete="username" value={username} readOnly hidden />
      <label className="block text-sm space-y-1">
        <span>Neues Passwort</span>
        <input
          type="password"
          autoComplete="new-password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={inputClass}
        />
      </label>
      <label className="block text-sm space-y-1">
        <span>Neues Passwort wiederholen</span>
        <input
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          className={inputClass}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !password || !repeat} className={primaryClass}>
          Speichern und anmelden
        </button>
        <button type="button" disabled={busy} className={secondaryClass} onClick={onCancel}>
          Abbrechen
        </button>
      </div>
    </form>
  );
};
