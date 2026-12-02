import React, { useState } from 'react';
import { confirmRecovery, startRecovery } from '../utils/pocketbaseAuth';
import {
  TwoFactorBackupCodes,
  twoFactorInputClass,
  twoFactorPrimaryClass,
  TwoFactorQrStep,
  twoFactorSecondaryClass,
} from './TwoFactorSetupSteps';

interface TwoFactorRecoveryProps {
  username: string;
  password: string;
  onClose: () => void;
}

/**
 * 2FA neu einrichten, nachdem der Superuser es für dieses Konto erlaubt hat. Dabei wird man NICHT
 * angemeldet. Das geht erst danach, mit Passwort und dem neuen Code.
 */
export const TwoFactorRecovery: React.FC<TwoFactorRecoveryProps> = ({
  username,
  password,
  onClose,
}) => {
  const [deviceName, setDeviceName] = useState('');
  const [secret, setSecret] = useState('');
  const [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (err: any) {
      setError(err?.message || 'Unbekannter Fehler.');
    } finally {
      setBusy(false);
    }
  }

  function renderStep() {
    if (codes.length > 0) {
      return (
        <TwoFactorBackupCodes
          codes={codes}
          doneLabel="Gespeichert, zur Anmeldung"
          onDone={onClose}
        />
      );
    }
    if (secret) {
      return (
        <TwoFactorQrStep
          secret={secret}
          deviceName={deviceName}
          busy={busy}
          onConfirm={(code) =>
            void run(async () => {
              setCodes((await confirmRecovery(username, password, code)).codes);
              setSecret('');
            })
          }
          onCancel={onClose}
        />
      );
    }
    return (
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            setSecret((await startRecovery(username, password, deviceName)).secret);
          });
        }}
      >
        <p className="text-sm text-muted">
          Die Einrichtung ist für kurze Zeit freigegeben. Sobald du sie abschließt, gelten{' '}
          <strong>alle bisherigen Geräte und Notfallcodes dieses Kontos nicht mehr</strong>.
        </p>
        <label className="block text-sm space-y-1">
          <span>Name des Geräts, zum Beispiel „Handy“</span>
          <input
            type="text"
            autoComplete="off"
            maxLength={40}
            autoFocus
            value={deviceName}
            onChange={(e) => setDeviceName(e.target.value)}
            className={twoFactorInputClass}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={busy || !deviceName.trim()}
            className={twoFactorPrimaryClass}
          >
            Weiter zum QR-Code
          </button>
          <button
            type="button"
            disabled={busy}
            className={twoFactorSecondaryClass}
            onClick={onClose}
          >
            Abbrechen
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-3">
      <h2 className="font-bold">2FA neu einrichten</h2>
      {renderStep()}
      {error && (
        <p role="alert" className="text-sm text-no">
          {error}
        </p>
      )}
    </div>
  );
};
