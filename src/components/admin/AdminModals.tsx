import React from 'react';
import { Button } from '../ui/Button';
import { Field, fieldClass } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { generateRandomMemberPassword } from '../../types';

export interface AdminCreateUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  newName: string;
  onChangeName: (v: string) => void;
  newRole: 'gast' | 'mitglied' | 'strategie';
  onChangeRole: (v: 'gast' | 'mitglied' | 'strategie') => void;
  newUsername: string;
  onChangeUsername: (v: string) => void;
  newPassword: string;
  onChangePassword: (v: string) => void;
  expirationPreset: '2h' | '6h' | '12h' | '24h' | '48h' | 'never' | 'custom';
  onChangePreset: (v: '2h' | '6h' | '12h' | '24h' | '48h' | 'never' | 'custom') => void;
  customExpiresAt: string;
  onChangeCustomExpiresAt: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const AdminCreateUserModal: React.FC<AdminCreateUserModalProps> = ({
  isOpen,
  onClose,
  newName,
  onChangeName,
  newRole,
  onChangeRole,
  newUsername,
  onChangeUsername,
  newPassword,
  onChangePassword,
  expirationPreset,
  onChangePreset,
  customExpiresAt,
  onChangeCustomExpiresAt,
  onSubmit,
}) => {
  return (
    <Modal isOpen={isOpen} title="Konto anlegen" maxWidth="lg" onClose={onClose}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field label="Vor- und Nachname" hint="Jeder Name darf nur einmal vorkommen.">
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => onChangeName(e.target.value)}
            className={fieldClass}
          />
        </Field>
        <Field label="Rolle">
          <select
            value={newRole}
            onChange={(e) => onChangeRole(e.target.value as typeof newRole)}
            className={fieldClass}
          >
            <option value="gast">Gast</option>
            <option value="mitglied">Mitglied</option>
            <option value="strategie">Strategieführung</option>
          </select>
        </Field>
        <Field
          label="Benutzername (freiwillig)"
          hint="Leer lassen, um ihn automatisch zu erstellen."
        >
          <input
            type="text"
            autoComplete="off"
            value={newUsername}
            onChange={(e) => onChangeUsername(e.target.value)}
            className={fieldClass}
          />
        </Field>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-56">
            <Field label="Passwort">
              <input
                type="text"
                required
                autoComplete="off"
                value={newPassword}
                onChange={(e) => onChangePassword(e.target.value)}
                className={`${fieldClass} font-mono`}
              />
            </Field>
          </div>
          <Button
            className="min-h-12"
            onClick={() => onChangePassword(generateRandomMemberPassword())}
          >
            Neues erzeugen
          </Button>
        </div>
        <Field label="Wie lange gültig?">
          <select
            value={expirationPreset}
            onChange={(e) => onChangePreset(e.target.value as typeof expirationPreset)}
            className={fieldClass}
          >
            {(['2h', '6h', '12h', '24h', '48h'] as const).map((preset) => (
              <option key={preset} value={preset}>
                {preset.replace('h', ' Stunden')}
              </option>
            ))}
            <option value="never">Unbegrenzt</option>
            <option value="custom">Bis zu einem Datum</option>
          </select>
        </Field>
        {expirationPreset === 'custom' && (
          <Field label="Gültig bis">
            <input
              type="datetime-local"
              required
              value={customExpiresAt}
              onChange={(e) => onChangeCustomExpiresAt(e.target.value)}
              className={fieldClass}
            />
          </Field>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onClose}>Abbrechen</Button>
          <Button type="submit" variant="primary">
            Konto anlegen
          </Button>
        </div>
      </form>
    </Modal>
  );
};
