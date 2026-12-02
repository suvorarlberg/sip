import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { fieldClass as twoFactorInputClass } from './ui/Field';
import { downloadBackupCodesTxt, formatSecretForDisplay, getTotpUri } from '../utils/totp';

export { fieldClass as twoFactorInputClass } from './ui/Field';
// Gleiches Aussehen wie Button (primary und secondary)
export const twoFactorPrimaryClass =
  'min-h-11 px-3.5 py-2 rounded-lg border border-accent-500 bg-accent-500 enabled:hover:bg-accent-400 text-on-accent text-[15px] font-semibold disabled:border-line disabled:bg-transparent disabled:text-muted cursor-pointer disabled:cursor-not-allowed';
export const twoFactorSecondaryClass =
  'min-h-11 px-3.5 py-2 rounded-lg border border-control enabled:hover:bg-raised text-fg text-[15px] font-medium disabled:border-line disabled:text-muted cursor-pointer disabled:cursor-not-allowed';

interface QrStepProps {
  secret: string;
  deviceName: string;
  busy: boolean;
  onConfirm: (code: string) => void;
  onCancel: () => void;
}

/** QR-Code anzeigen und das neue Gerät mit seinem ersten Code bestätigen */
export const TwoFactorQrStep: React.FC<QrStepProps> = ({
  secret,
  deviceName,
  busy,
  onConfirm,
  onCancel,
}) => {
  const [qrUrl, setQrUrl] = useState('');
  const [code, setCode] = useState('');

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(getTotpUri(secret, deviceName || 'Admin', 'SiP-Parlament'), { width: 220 })
      .then((url) => {
        if (!cancelled) setQrUrl(url);
      })
      .catch((err) => console.error('QR-Code konnte nicht erstellt werden:', err));
    return () => {
      cancelled = true;
    };
  }, [secret, deviceName]);

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onConfirm(code);
        setCode('');
      }}
    >
      <p className="text-sm text-muted">
        Scanne den QR-Code mit der Authenticator-App und gib den angezeigten Code ein. Erst danach
        gilt das neue Gerät. Dafür hast du 10 Minuten Zeit.
      </p>
      {qrUrl && <img src={qrUrl} alt="QR-Code für die Authenticator-App" className="rounded-lg" />}
      <p className="text-sm text-muted">
        Geht das Scannen nicht? Dann gib diesen Schlüssel in der App ein:
      </p>
      <code className="block text-sm break-all">{formatSecretForDisplay(secret)}</code>
      <label className="block text-sm space-y-1">
        <span>Code vom neuen Gerät</span>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className={twoFactorInputClass}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !code.trim()} className={twoFactorPrimaryClass}>
          Gerät bestätigen
        </button>
        <button
          type="button"
          disabled={busy}
          className={twoFactorSecondaryClass}
          onClick={onCancel}
        >
          Abbrechen
        </button>
      </div>
    </form>
  );
};

/** Notfallcodes einmalig anzeigen */
export const TwoFactorBackupCodes: React.FC<{
  codes: string[];
  doneLabel: string;
  onDone: () => void;
}> = ({ codes, doneLabel, onDone }) => (
  <div className="space-y-3">
    <p className="text-sm text-muted">
      Speichere diese Notfallcodes jetzt, am besten getrennt vom Handy. Sie werden nur einmal
      angezeigt, und jeder gilt einmal. Frühere Notfallcodes gelten nicht mehr.
    </p>
    <div className="grid grid-cols-2 gap-2 font-mono text-sm">
      {codes.map((c) => (
        <span key={c} className="bg-page rounded-lg px-3 py-1.5 text-center">
          {c}
        </span>
      ))}
    </div>
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        className={twoFactorSecondaryClass}
        onClick={() => downloadBackupCodesTxt(codes)}
      >
        Als .txt speichern
      </button>
      <button type="button" className={twoFactorPrimaryClass} onClick={onDone}>
        {doneLabel}
      </button>
    </div>
  </div>
);
