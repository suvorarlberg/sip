import React, { useEffect, useRef, useState } from 'react';
import { MaintenanceError, saveMaintenance, useMaintenance } from '../../utils/maintenance';
import { Button } from '../ui/Button';
import { Field, fieldClass, Notice } from '../ui/Field';
import { Modal } from '../ui/Modal';

const MAX_MESSAGE = 200;

const ERRORS: Record<MaintenanceError, string> = {
  password: 'Das Passwort stimmt nicht.',
  locked: 'Zu viele falsche Versuche. Bitte warte ein paar Minuten.',
  forbidden: 'Das darf nur ein angemeldeter Admin. Bitte melde dich neu an.',
  network: 'Der Server hat nicht geantwortet. Es wurde nichts geändert.',
};

type Pending = { active?: boolean; message?: string; label: string; effect: string };

/** Wartungsmodus schalten und den Text der Wartungsseite ändern. Jede Änderung braucht das Passwort. */
export const AdminMaintenanceSection: React.FC = () => {
  const maintenance = useMaintenance();
  const [message, setMessage] = useState(maintenance.message);
  const [pending, setPending] = useState<Pending | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const messageChanged = message.trim() !== maintenance.message;
  const isEditing = useRef(false);

  // Neuen Stand vom Server übernehmen, solange niemand gerade tippt
  useEffect(() => {
    if (!isEditing.current) setMessage(maintenance.message);
  }, [maintenance.message]);

  function ask(next: Pending) {
    setPending(next);
    setPassword('');
    setError(null);
    setDone(null);
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!pending || isSaving) return;
    setIsSaving(true);
    setError(null);
    const { label: _label, effect: _effect, ...changes } = pending;
    const result = await saveMaintenance(password, changes);
    setIsSaving(false);
    setPassword('');
    if (result.ok === false) {
      setError(ERRORS[result.error]);
      return;
    }
    isEditing.current = false;
    setMessage(result.state.message);
    setDone(
      changes.active === undefined
        ? 'Der Text ist gespeichert.'
        : result.state.active
          ? 'Der Wartungsmodus ist eingeschaltet.'
          : 'Der Wartungsmodus ist ausgeschaltet. Alle können sich wieder anmelden.',
    );
    setPending(null);
  }

  return (
    <section className="flex max-w-[65ch] flex-col gap-5">
      <h2 className="text-[21px] font-bold">Wartung</h2>

      <div className="flex flex-col gap-3 rounded-lg border border-line bg-panel p-4">
        <p className="text-[17px]">
          Wartungsmodus:{' '}
          <strong className="font-semibold">
            {maintenance.active ? 'eingeschaltet' : 'ausgeschaltet'}
          </strong>
        </p>
        <p className="text-muted">
          {maintenance.active
            ? 'Alle sehen die Wartungsseite. Nur Admins kommen über „Admin-Zugang“ hinein.'
            : 'Alle können sich anmelden und die App benutzen.'}
        </p>
        <div>
          {maintenance.active ? (
            <Button
              onClick={() =>
                ask({
                  active: false,
                  label: 'Wartungsmodus ausschalten',
                  effect:
                    'Danach können sich alle wieder anmelden. Wer die Wartungsseite offen hat, sieht spätestens nach einer Minute die Anmeldung.',
                })
              }
            >
              Wartungsmodus ausschalten
            </Button>
          ) : (
            <Button
              onClick={() =>
                ask({
                  active: true,
                  label: 'Wartungsmodus einschalten',
                  effect:
                    'Danach sehen alle außer Admins nur noch die Wartungsseite, spätestens nach einer Minute. Ungespeicherte Eingaben anderer können dabei verloren gehen.',
                })
              }
            >
              Wartungsmodus einschalten
            </Button>
          )}
        </div>
      </div>

      <form
        className="flex flex-col gap-3 rounded-lg border border-line bg-panel p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!messageChanged) return;
          ask({
            message: message.trim(),
            label: 'Text speichern',
            effect: 'Der neue Text erscheint auf der Wartungsseite.',
          });
        }}
      >
        <Field
          label="Voraussichtliche Wiederverfügbarkeit"
          hint={`Steht auf der Wartungsseite. Leer lassen, um die Zeile auszublenden. Höchstens ${MAX_MESSAGE} Zeichen.`}
        >
          <input
            type="text"
            value={message}
            maxLength={MAX_MESSAGE}
            onChange={(e) => {
              isEditing.current = true;
              setMessage(e.target.value);
            }}
            placeholder="zum Beispiel Montag, 8 Uhr"
            className={fieldClass}
          />
        </Field>
        <div>
          <Button type="submit" disabled={!messageChanged}>
            Text speichern
          </Button>
        </div>
      </form>

      {done && <Notice tone="ok">{done}</Notice>}

      {pending && (
        <Modal title={pending.label} maxWidth="md" onClose={() => setPending(null)}>
          <form onSubmit={confirm} className="flex flex-col gap-4">
            <p>{pending.effect}</p>
            <Field label="Dein Passwort">
              <input
                type="password"
                autoComplete="current-password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={fieldClass}
              />
            </Field>
            {error && <Notice tone="no">{error}</Notice>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button onClick={() => setPending(null)}>Abbrechen</Button>
              <Button type="submit" variant="primary" isLoading={isSaving}>
                {pending.label}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
};
