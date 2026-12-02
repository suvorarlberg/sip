import React, { useCallback, useEffect, useState } from 'react';
import { Database, Smartphone } from 'lucide-react';
import {
  confirmDeviceSetup,
  getTwoFactorStatus,
  LOW_BACKUP_CODES,
  regenerateBackupCodes,
  removeTwoFactorDevice,
  startDeviceSetup,
  TwoFactorStatus,
} from '../../utils/pocketbaseAuth';
import { POCKETBASE_URL } from '../../utils/pocketbaseSync';
import {
  TwoFactorBackupCodes,
  twoFactorInputClass as inputClass,
  twoFactorPrimaryClass as primaryClass,
  TwoFactorQrStep,
  twoFactorSecondaryClass as secondaryClass,
} from '../TwoFactorSetupSteps';

type Action = { type: 'add' } | { type: 'codes' } | { type: 'remove'; id: string; name: string };

export const AdminSecurityAnd2FASection: React.FC<{ onLogout: () => void }> = ({ onLogout }) => {
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [deviceName, setDeviceName] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [secret, setSecret] = useState('');
  const [newCodes, setNewCodes] = useState<string[]>([]);
  const [mustLogin, setMustLogin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await getTwoFactorStatus());
      setUnavailable(false);
    } catch {
      setUnavailable(true);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  function choose(next: Action | null) {
    setAction(next);
    setPassword('');
    setCode('');
    setError(null);
    setNotice(null);
  }

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (err: any) {
      setError(err?.message || 'Unbekannter Fehler.');
    } finally {
      setCode('');
      setBusy(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const current: Action = action ?? { type: 'add' };
    void run(async () => {
      if (current.type === 'add') {
        setSecret((await startDeviceSetup(deviceName, password, code)).secret);
        setPassword('');
      } else if (current.type === 'codes') {
        setNewCodes((await regenerateBackupCodes(code)).codes);
        setAction(null);
        await loadStatus();
      } else {
        await removeTwoFactorDevice(current.id, password, code);
        onLogout();
      }
    });
  }

  function handleConfirm(confirmCode: string) {
    void run(async () => {
      const result = await confirmDeviceSetup(confirmCode);
      setSecret('');
      setAction(null);
      setDeviceName('');
      if (result.codes.length > 0) {
        setNewCodes(result.codes);
        setMustLogin(result.loggedOut);
      } else {
        setNotice('Das Gerät ist hinzugefügt. Alle anderen Geräte und Notfallcodes gelten weiter.');
        await loadStatus();
      }
    });
  }

  function renderForm(current: Action) {
    const enabled = Boolean(status?.enabled);
    const needsPassword = current.type !== 'codes';
    const labels = {
      add: 'Weiter zum QR-Code',
      codes: '10 neue Notfallcodes erstellen',
      remove: 'Gerät entfernen und neu anmelden',
    };
    return (
      <form className="space-y-3 border-t border-line pt-3" onSubmit={handleSubmit}>
        <h3 className="font-semibold text-sm">
          {current.type === 'add' && (enabled ? 'Gerät hinzufügen' : '2FA einrichten')}
          {current.type === 'codes' && 'Neue Notfallcodes'}
          {current.type === 'remove' && `„${current.name}“ entfernen`}
        </h3>
        {current.type === 'remove' && (
          <p className="text-sm text-muted">
            Danach wird dieses Konto auf allen Geräten abgemeldet. Nimm den Code von einem Gerät,
            das du behältst.
          </p>
        )}
        {current.type === 'add' && (
          <label className="block text-sm space-y-1">
            <span>Name des Geräts, zum Beispiel „Handy“ oder „Tablet“</span>
            <input
              type="text"
              autoComplete="off"
              maxLength={40}
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              className={inputClass}
            />
          </label>
        )}
        {needsPassword && (
          <label className="block text-sm space-y-1">
            <span>Dein Passwort</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
          </label>
        )}
        {enabled && (
          <label className="block text-sm space-y-1">
            <span>Neuer Code aus der App</span>
            <input
              type="text"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className={inputClass}
            />
            <span className="block text-muted">
              Nimm einen Code, den du noch nicht benutzt hast, auch nicht zum Anmelden. Warte sonst
              auf den nächsten. Nur wenn du kein Gerät hast, nimm einen Notfallcode.
            </span>
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={
              busy ||
              (needsPassword && !password) ||
              (enabled && !code.trim()) ||
              (current.type === 'add' && !deviceName.trim())
            }
            className={primaryClass}
          >
            {labels[current.type]}
          </button>
          {enabled && (
            <button
              type="button"
              disabled={busy}
              className={secondaryClass}
              onClick={() => choose(null)}
            >
              Abbrechen
            </button>
          )}
        </div>
      </form>
    );
  }

  function renderTwoFactor() {
    if (newCodes.length > 0) {
      return (
        <TwoFactorBackupCodes
          codes={newCodes}
          doneLabel={mustLogin ? 'Gespeichert, neu anmelden' : 'Gespeichert, schließen'}
          onDone={() => (mustLogin ? onLogout() : setNewCodes([]))}
        />
      );
    }
    if (secret) {
      return (
        <TwoFactorQrStep
          secret={secret}
          deviceName={deviceName}
          busy={busy}
          onConfirm={handleConfirm}
          onCancel={() => {
            setSecret('');
            choose(null);
          }}
        />
      );
    }
    if (unavailable) {
      return (
        <p className="text-sm text-fg">
          2FA ist gerade nicht verfügbar. Bitte prüfe die Verbindung und ob die Server-Dateien
          installiert sind.
        </p>
      );
    }
    if (!status) return <p className="text-sm text-muted">Wird geladen …</p>;
    if (!status.enabled) return renderForm({ type: 'add' });

    const devices = status.devices;
    if (!devices) {
      return (
        <p className="text-sm text-fg">
          2FA ist aktiv. Damit du Geräte verwalten kannst, müssen zuerst die neuen Server-Dateien
          installiert werden.
        </p>
      );
    }
    return (
      <>
        {status.codesLeft <= LOW_BACKUP_CODES && (
          <p role="alert" className="text-sm rounded-lg border border-accent-500 p-3">
            {status.codesLeft === 0
              ? 'Du hast keine Notfallcodes mehr.'
              : `Du hast nur noch ${status.codesLeft} Notfallcode${status.codesLeft === 1 ? '' : 's'}.`}{' '}
            Erstelle jetzt neue. Dafür reicht ein Code aus der App.
          </p>
        )}
        <ul className="space-y-2">
          {devices.map((device) => (
            <li
              key={device.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-page px-3 py-2"
            >
              <span className="text-sm min-w-0 break-words">
                {device.name}
                {device.created && (
                  <span className="text-muted">
                    {' '}
                    · seit {new Date(device.created).toLocaleDateString('de-AT')}
                  </span>
                )}
              </span>
              {devices.length > 1 && (
                <button
                  type="button"
                  disabled={busy}
                  className={secondaryClass}
                  onClick={() => choose({ type: 'remove', id: device.id, name: device.name })}
                >
                  Entfernen
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted">Noch {status.codesLeft} von 10 Notfallcodes übrig.</p>
        {action ? (
          renderForm(action)
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primaryClass} onClick={() => choose({ type: 'add' })}>
              Gerät hinzufügen
            </button>
            <button
              type="button"
              className={secondaryClass}
              onClick={() => choose({ type: 'codes' })}
            >
              Neue Notfallcodes
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <section className="bg-panel border border-line rounded-lg p-5 text-fg space-y-3 max-w-xl">
        <h2 className="font-bold flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-fg" />
          Zwei-Faktor-Anmeldung
        </h2>
        {renderTwoFactor()}
        {notice && (
          <p role="status" className="text-sm text-ok">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-no">
            {error}
          </p>
        )}
      </section>

      <section className="bg-panel border border-line rounded-lg p-5 text-fg space-y-2 max-w-xl">
        <h2 className="font-bold flex items-center gap-2">
          <Database className="w-4 h-4 text-fg" />
          PocketBase
        </h2>
        <p className="text-sm text-muted leading-relaxed">
          Konten, Rollen und Passwörter liegen in der Collection <code>users</code>. Admin-Rollen
          werden im PocketBase-Dashboard vergeben.
        </p>
        <code className="text-sm text-muted break-all">{POCKETBASE_URL}</code>
      </section>
    </div>
  );
};
