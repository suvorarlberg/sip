import React, { useState } from 'react';
import { generateRandomMemberPassword, isAccountExpired, MemberAccount } from '../../types';
import { Button } from '../ui/Button';
import { Field, fieldClass } from '../ui/Field';
import { RoleBadge } from '../ui/RoleBadge';

interface AccountRowProps {
  account: MemberAccount;
  /** Nur direkt nach dem Setzen bekannt, damit man es einmal weitergeben kann */
  newPassword?: string;
  isCopied: boolean;
  isDeleting: boolean;
  onCopy: () => void;
  onSetPassword: (password: string) => Promise<boolean>;
  onToggleRole: () => void;
  onExtend: (hours: number) => void;
  onSetExpiration: (value: string | null) => Promise<boolean>;
  onDelete: () => void;
}

function toDateTimeLocal(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function describeValidity(account: MemberAccount): string {
  if (!account.expiresAt) return 'Unbegrenzt gültig';
  const until = new Date(account.expiresAt).toLocaleString('de-AT', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return isAccountExpired(account) ? `Abgelaufen am ${until}` : `Gültig bis ${until}`;
}

export const AccountRow: React.FC<AccountRowProps> = ({
  account,
  newPassword,
  isCopied,
  isDeleting,
  onCopy,
  onSetPassword,
  onToggleRole,
  onExtend,
  onSetExpiration,
  onDelete,
}) => {
  const [open, setOpen] = useState<'password' | 'edit' | null>(null);
  const [password, setPassword] = useState('');
  const [expiration, setExpiration] = useState('');
  const isGuest = account.isExternal || account.role === 'gast';
  const isLeader = account.role === 'strategie';

  function toggle(next: 'password' | 'edit') {
    setPassword('');
    setExpiration(toDateTimeLocal(account.expiresAt));
    setOpen(open === next ? null : next);
  }

  return (
    <li className="flex flex-col gap-3 border-b border-line px-4 py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="min-w-0 flex-1 basis-60">
          <p className="text-[17px] font-semibold wrap-anywhere">{account.name}</p>
          <p className="text-[15px] text-muted wrap-anywhere">{account.username}</p>
        </div>
        <div className="basis-44">
          <RoleBadge role={account.role} />
        </div>
        <p className="min-w-0 flex-1 basis-48 text-[15px] text-muted">
          {account.isDisabled && <strong className="text-no">Deaktiviert. </strong>}
          {describeValidity(account)}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button aria-expanded={open === 'password'} onClick={() => toggle('password')}>
            Neues Passwort
          </Button>
          <Button aria-expanded={open === 'edit'} onClick={() => toggle('edit')}>
            Bearbeiten
          </Button>
        </div>
      </div>

      {newPassword && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-control p-3">
          <p className="min-w-0 flex-1 basis-60">
            Neues Passwort:{' '}
            <span className="font-mono font-semibold break-all select-all">{newPassword}</span>
          </p>
          <Button onClick={onCopy}>{isCopied ? 'Kopiert' : 'Zugangsdaten kopieren'}</Button>
        </div>
      )}

      {open === 'password' && (
        <form
          className="flex flex-wrap items-end gap-2 border-t border-line pt-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await onSetPassword(password)) setOpen(null);
          }}
        >
          <div className="min-w-0 flex-1 basis-64">
            <Field label={`Neues Passwort für ${account.name}`}>
              <input
                type="text"
                required
                autoFocus
                autoComplete="off"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${fieldClass} font-mono`}
              />
            </Field>
          </div>
          <Button className="min-h-12" onClick={() => setPassword(generateRandomMemberPassword())}>
            Zufälliges erzeugen
          </Button>
          <Button type="submit" variant="primary" className="min-h-12">
            Passwort speichern
          </Button>
        </form>
      )}

      {open === 'edit' && (
        <div className="flex flex-col gap-4 border-t border-line pt-3">
          {isGuest && (
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1 basis-56">
                <Field label="Gültig bis">
                  <input
                    type="datetime-local"
                    value={expiration}
                    onChange={(e) => setExpiration(e.target.value)}
                    className={fieldClass}
                  />
                </Field>
              </div>
              <Button
                className="min-h-12"
                disabled={!expiration}
                onClick={async () => {
                  if (await onSetExpiration(expiration)) setOpen(null);
                }}
              >
                Speichern
              </Button>
              <Button className="min-h-12" onClick={() => onExtend(6)}>
                + 6 Stunden
              </Button>
              <Button className="min-h-12" onClick={() => onExtend(24)}>
                + 24 Stunden
              </Button>
              <Button
                className="min-h-12"
                onClick={async () => {
                  if (await onSetExpiration(null)) setOpen(null);
                }}
              >
                Unbegrenzt
              </Button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {!newPassword && (
              <Button onClick={onCopy}>{isCopied ? 'Kopiert' : 'Zugangsdaten kopieren'}</Button>
            )}
            <Button onClick={onToggleRole}>
              {isLeader ? 'Zum Mitglied machen' : 'Zur Strategieführung machen'}
            </Button>
            <Button variant="no" disabled={isDeleting} onClick={onDelete}>
              Konto löschen
            </Button>
          </div>
        </div>
      )}
    </li>
  );
};
