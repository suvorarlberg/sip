import React, { useMemo, useState } from 'react';
import { generateRandomMemberPassword, isAccountExpired, MemberAccount } from '../../types';
import { buildCredentialsText, downloadText } from '../../utils/credentials';
import { setPocketBaseUserPassword } from '../../utils/pocketbaseAuth';
import { comparePeopleByLastName } from '../../sip/utils/sortPeople';
import {
  twoFactorPrimaryClass as primaryClass,
  twoFactorSecondaryClass as secondaryClass,
} from '../TwoFactorSetupSteps';

interface AdminBulkPasswordsProps {
  accounts: MemberAccount[];
  describeError: (err: unknown) => string;
  onPasswordSet: (username: string, password: string) => void;
  onClose: () => void;
}

interface Result {
  account: MemberAccount;
  password?: string;
  error?: string;
}

const ROLE_LABELS = { mitglied: 'Mitglieder', strategie: 'Strategieführung', gast: 'Gäste' };
type BulkRole = keyof typeof ROLE_LABELS;

/** Neue zufällige Passwörter für mehrere Konten. Admins sind ausgenommen. */
export const AdminBulkPasswords: React.FC<AdminBulkPasswordsProps> = ({
  accounts,
  describeError,
  onPasswordSet,
  onClose,
}) => {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [saved, setSaved] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const candidates = useMemo(
    () =>
      accounts
        .filter((a) => a.role !== 'admin')
        .sort((a, b) => comparePeopleByLastName(a.name, b.name)),
    [accounts],
  );
  const chosen = candidates.filter((a) => selected.has(a.id));
  const succeeded = results.filter((r) => r.password);
  const failed = results.filter((r) => r.error);

  function selectRole(role: BulkRole) {
    setConfirming(false);
    setSelected(
      new Set(
        candidates
          .filter((a) => a.role === role && !a.isDisabled && !isAccountExpired(a))
          .map((a) => a.id),
      ),
    );
  }

  function toggle(id: string) {
    setConfirming(false);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function setPasswords(targets: MemberAccount[]) {
    setConfirming(false);
    setBusy(true);
    setSaved(false);
    setProgress(0);
    // Schon gesetzte Passwörter bleiben beim erneuten Versuch sichtbar
    const finished: Result[] = results.filter((r) => r.password);
    for (const account of targets) {
      // Zur Sicherheit noch einmal. Der Server lehnt Admin-Konten ebenfalls ab.
      if (account.role === 'admin') continue;
      const password = generateRandomMemberPassword();
      try {
        await setPocketBaseUserPassword(account.id, password);
        finished.push({ account, password });
        onPasswordSet(account.username, password);
      } catch (err) {
        finished.push({ account, error: describeError(err) });
      }
      setResults([...finished]);
      setProgress((n) => n + 1);
    }
    setBusy(false);
  }

  async function copy(result: Result) {
    try {
      await navigator.clipboard.writeText(buildCredentialsText(result.account, result.password));
      setCopiedId(result.account.id);
    } catch {
      setCopiedId(null);
      alert('Kopieren ist hier nicht möglich. Bitte markiere das Passwort oder speichere die Datei.');
    }
  }

  function renderResults() {
    return (
      <>
        <p className="text-sm" role="status">
          {busy
            ? 'Passwörter werden gesetzt. Bitte lass dieses Fenster offen.'
            : `${succeeded.length} Passwörter gesetzt, ${failed.length} fehlgeschlagen.`}
        </p>
        <p className="text-sm text-graphite-300">
          Gib jedes Passwort nur an die jeweilige Person weiter. Nach dem Schließen dieser Liste
          lassen sie sich nicht noch einmal als Datei speichern. Wer angemeldet war, muss sich neu
          anmelden.
        </p>
        <ul className="space-y-2 max-h-72 overflow-y-auto">
          {results.map((r) => (
            <li
              key={r.account.id}
              className="rounded-lg bg-graphite-950 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
            >
              <span className="text-sm min-w-0 break-words">
                {r.account.name}
                <span className="block font-mono select-all">
                  {r.password ?? `Fehlgeschlagen: ${r.error} Bitte versuche es noch einmal.`}
                </span>
              </span>
              {r.password && (
                <button type="button" className={secondaryClass} onClick={() => void copy(r)}>
                  {copiedId === r.account.id ? 'Kopiert' : 'Kopieren'}
                </button>
              )}
            </li>
          ))}
        </ul>
        {!busy && (
          <div className="flex flex-wrap gap-2">
            {succeeded.length > 0 && (
              <button
                type="button"
                className={primaryClass}
                onClick={() => {
                  downloadText(
                    'sip-zugangsdaten.txt',
                    'VERTRAULICH: Nach dem Verteilen bitte löschen.\n\n' +
                      succeeded
                        .map((r) => buildCredentialsText(r.account, r.password))
                        .join('\n--------------------\n\n'),
                  );
                  setSaved(true);
                }}
              >
                Alle als Datei speichern
              </button>
            )}
            {failed.length > 0 && (
              <button
                type="button"
                className={secondaryClass}
                onClick={() => void setPasswords(failed.map((r) => r.account))}
              >
                Fehlgeschlagene noch einmal versuchen
              </button>
            )}
            <button
              type="button"
              className={secondaryClass}
              onClick={() => {
                if (
                  saved ||
                  succeeded.length === 0 ||
                  window.confirm('Hast du alle Passwörter gespeichert oder weitergegeben?')
                ) {
                  onClose();
                }
              }}
            >
              Schließen
            </button>
          </div>
        )}
        {busy && <progress value={progress} max={chosen.length || 1} className="w-full" />}
      </>
    );
  }

  function renderSelection() {
    return (
      <>
        <p className="text-sm text-graphite-300">
          Die ausgewählten Konten bekommen zufällige Passwörter. Mitglieder und Strategieführung
          müssen bei der ersten Anmeldung ein eigenes festlegen, Gäste nicht. Admin-Konten sind
          ausgenommen.
        </p>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(ROLE_LABELS) as BulkRole[]).map((role) => (
            <button
              key={role}
              type="button"
              className={secondaryClass}
              onClick={() => selectRole(role)}
            >
              Alle aktiven: {ROLE_LABELS[role]}
            </button>
          ))}
          <button
            type="button"
            className={secondaryClass}
            onClick={() => {
              setConfirming(false);
              setSelected(new Set());
            }}
          >
            Auswahl leeren
          </button>
        </div>
        <ul className="max-h-72 overflow-y-auto space-y-1">
          {candidates.map((a) => (
            <li key={a.id}>
              <label className="flex items-center gap-3 min-h-11 px-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={selected.has(a.id)}
                  onChange={() => toggle(a.id)}
                  className="w-5 h-5 shrink-0"
                />
                <span>
                  {a.name}
                  {a.isDisabled && <span className="text-graphite-400"> (deaktiviert)</span>}
                  {isAccountExpired(a) && <span className="text-graphite-400"> (abgelaufen)</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        {confirming ? (
          <div role="alert" className="rounded-lg border border-accent-500 p-3 space-y-3">
            <p className="text-sm">
              Wirklich für <strong>{chosen.length}</strong> Konten neue Passwörter setzen? Die
              bisherigen gelten dann sofort nicht mehr, und diese Personen werden abgemeldet.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={primaryClass}
                onClick={() => void setPasswords(chosen)}
              >
                Ja, neue Passwörter setzen
              </button>
              <button
                type="button"
                className={secondaryClass}
                onClick={() => setConfirming(false)}
              >
                Zurück
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={chosen.length === 0}
              className={primaryClass}
              onClick={() => setConfirming(true)}
            >
              Weiter mit {chosen.length} Konten
            </button>
            <button type="button" className={secondaryClass} onClick={onClose}>
              Abbrechen
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-graphite-950/80 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-password-title"
        className="bg-graphite-900 border border-graphite-800 rounded-lg p-5 max-w-xl w-full max-h-full overflow-y-auto text-white space-y-4"
      >
        <h2 id="bulk-password-title" className="text-lg font-bold">
          Neue Passwörter setzen
        </h2>
        {busy || results.length > 0 ? renderResults() : renderSelection()}
      </div>
    </div>
  );
};
