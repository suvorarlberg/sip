import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Database, Smartphone } from 'lucide-react';
import {
  confirmTwoFactorSetup,
  getTwoFactorStatus,
  regenerateBackupCodes,
  startTwoFactorSetup,
  TwoFactorStatus,
} from '../../utils/pocketbaseAuth';
import { POCKETBASE_URL } from '../../utils/pocketbaseSync';
import { downloadBackupCodesTxt, formatSecretForDisplay, getTotpUri } from '../../utils/totp';

const inputClass =
  'w-full bg-graphite-950 border border-graphite-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent-500';
const primaryClass =
  'px-4 py-2 rounded-lg bg-accent-500 hover:bg-accent-400 text-on-accent font-bold text-xs disabled:opacity-50 cursor-pointer';
const secondaryClass =
  'px-4 py-2 rounded-lg bg-graphite-800 hover:bg-graphite-700 text-graphite-200 font-bold text-xs disabled:opacity-50 cursor-pointer';

export const AdminSecurityAnd2FASection: React.FC<{ onLogout: () => void }> = ({ onLogout }) => {
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [secret, setSecret] = useState('');
  const [qrUrl, setQrUrl] = useState('');
  const [newCodes, setNewCodes] = useState<string[]>([]);
  const [mustLogin, setMustLogin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getTwoFactorStatus()
      .then(setStatus)
      .catch(() => setUnavailable(true));
  }, []);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err: any) {
      setError(err?.message || 'Unbekannter Fehler.');
    } finally {
      setCode('');
      setBusy(false);
    }
  }

  const handleStart = () =>
    run(async () => {
      const result = await startTwoFactorSetup(password, code);
      setPassword('');
      setSecret(result.secret);
      setQrUrl(await QRCode.toDataURL(getTotpUri(result.secret, 'Admin', 'SiP-Parlament'), { width: 220 }));
    });

  const handleConfirm = () =>
    run(async () => {
      const result = await confirmTwoFactorSetup(code);
      setSecret('');
      setQrUrl('');
      setNewCodes(result.codes);
      setMustLogin(true);
    });

  const handleNewCodes = () =>
    run(async () => {
      const result = await regenerateBackupCodes(code);
      setNewCodes(result.codes);
      setStatus({ enabled: true, codesLeft: result.codes.length });
    });

  const codeInput = (placeholder: string) => (
    <input
      type="text"
      autoComplete="one-time-code"
      value={code}
      onChange={(e) => setCode(e.target.value)}
      placeholder={placeholder}
      className={inputClass}
    />
  );

  function renderTwoFactor() {
    if (newCodes.length > 0) {
      return (
        <>
          <p className="text-xs text-graphite-300">
            Speichere diese Notfallcodes jetzt. Sie werden nur einmal angezeigt, und jeder gilt einmal.
          </p>
          <div className="grid grid-cols-2 gap-2 font-mono text-sm">
            {newCodes.map((c) => (
              <span key={c} className="bg-graphite-950 rounded-lg px-3 py-1.5 text-center">
                {c}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryClass} onClick={() => downloadBackupCodesTxt(newCodes)}>
              Als .txt speichern
            </button>
            <button
              type="button"
              className={primaryClass}
              onClick={() => (mustLogin ? onLogout() : setNewCodes([]))}
            >
              {mustLogin ? 'Gespeichert, neu anmelden' : 'Gespeichert, schließen'}
            </button>
          </div>
        </>
      );
    }
    if (secret) {
      return (
        <>
          <p className="text-xs text-graphite-300">
            Scanne den QR-Code mit deiner Authenticator-App und gib den angezeigten Code ein. Erst
            danach gilt der neue Schlüssel.
          </p>
          {qrUrl && <img src={qrUrl} alt="QR-Code für die Authenticator-App" className="rounded-lg" />}
          <code className="block text-xs break-all">{formatSecretForDisplay(secret)}</code>
          {codeInput('6-stelliger Code')}
          <button type="button" disabled={busy || !code} className={primaryClass} onClick={handleConfirm}>
            2FA aktivieren
          </button>
        </>
      );
    }
    if (unavailable) {
      return (
        <p className="text-xs text-amber-300">
          2FA ist auf dem Server nicht verfügbar. Bitte prüfe, ob die Hooks installiert sind.
        </p>
      );
    }
    if (!status) return <p className="text-xs text-graphite-400">Wird geladen …</p>;
    return (
      <>
        <p className="text-xs text-graphite-300">
          {status.enabled
            ? `2FA ist aktiv. Noch ${status.codesLeft} von 10 Notfallcodes übrig.`
            : '2FA ist für dein Konto noch nicht eingerichtet.'}
        </p>
        {status.enabled && codeInput('Code aus der App oder Notfallcode')}
        {status.enabled && (
          <button type="button" disabled={busy || !code} className={secondaryClass} onClick={handleNewCodes}>
            10 neue Notfallcodes
          </button>
        )}
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Dein Passwort"
          className={inputClass}
        />
        <button
          type="button"
          disabled={busy || !password || (status.enabled && !code)}
          className={primaryClass}
          onClick={handleStart}
        >
          {status.enabled ? 'Neues Handy einrichten' : '2FA einrichten'}
        </button>
      </>
    );
  }

  return (
    <div className="space-y-4">
      <section className="bg-graphite-900 border border-graphite-800 rounded-2xl p-5 text-white space-y-3 max-w-xl">
        <h2 className="font-bold flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-accent-400" />
          Zwei-Faktor-Anmeldung
        </h2>
        {renderTwoFactor()}
        {error && <p className="text-xs text-rose-400">{error}</p>}
      </section>

      <section className="bg-graphite-900 border border-graphite-800 rounded-2xl p-5 text-white space-y-2 max-w-xl">
        <h2 className="font-bold flex items-center gap-2">
          <Database className="w-4 h-4 text-accent-400" />
          PocketBase
        </h2>
        <p className="text-xs text-graphite-300 leading-relaxed">
          Konten, Rollen und Passwörter liegen in der Collection <code>users</code>. Admin-Rollen
          werden im PocketBase-Dashboard vergeben.
        </p>
        <code className="text-xs text-graphite-400 break-all">{POCKETBASE_URL}</code>
      </section>
    </div>
  );
};
