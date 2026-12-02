import React, { useEffect, useMemo, useState } from 'react';
import { MemberAccount, SipRoleKey } from '../../types';
import { ChatRights, CHAT_RIGHT_LABELS, DEFAULT_CHAT_RIGHTS } from '../../utils/chats';
import { pb } from '../../utils/pocketbaseSync';
import { Button } from '../ui/Button';
import { showMessage } from '../ui/dialogs';
import { Field, fieldClass, Notice } from '../ui/Field';
import { RoleBadge } from '../ui/RoleBadge';

type Right = keyof ChatRights;
interface StoredRights {
  roles: Partial<Record<SipRoleKey, Partial<ChatRights>>>;
  users: Record<string, Partial<ChatRights>>;
}

const RIGHTS = Object.keys(CHAT_RIGHT_LABELS) as Right[];
const ROLES: SipRoleKey[] = ['strategie', 'mitglied', 'gast'];
// Nachrichten an alle stehen in sip_state, das nur Admin und Strategieführung speichern dürfen
const LEADER_ONLY: Right[] = ['broadcast', 'deleteBroadcast'];
const isLeaderRole = (role?: string) => role === 'strategie' || role === 'admin';

function roleValue(stored: StoredRights, role: SipRoleKey, right: Right): boolean {
  const value = stored.roles[role]?.[right];
  return typeof value === 'boolean' ? value : DEFAULT_CHAT_RIGHTS[role][right];
}

/** Rechte für Chats und Nachrichten an alle: je Rolle und für einzelne Personen abweichend */
export const AdminChatRightsSection: React.FC<{ accounts: MemberAccount[] }> = ({ accounts }) => {
  const [stored, setStored] = useState<StoredRights | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [personId, setPersonId] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    pb.collection('sip_settings')
      .getOne('sipsettings0000', { requestKey: null })
      .then((record) => {
        const value =
          record.chatRights && typeof record.chatRights === 'object' ? record.chatRights : {};
        setStored({ roles: value.roles ?? {}, users: value.users ?? {} });
      })
      .catch((err) => {
        console.error('Rechte konnten nicht geladen werden:', err);
        setLoadError('Die Rechte konnten nicht geladen werden. Ist das Server-Update eingespielt?');
      });
  }, []);

  const people = useMemo(
    () => [...accounts].sort((a, b) => a.name.localeCompare(b.name, 'de')),
    [accounts],
  );
  const person = people.find((p) => p.id === personId);

  function setRole(role: SipRoleKey, right: Right, value: boolean) {
    setStored((prev) => {
      if (!prev) return prev;
      const next = { ...prev.roles[role], [right]: value };
      // Ohne Chats gibt es auch keine Rechte darin
      if (right === 'chat' && !value)
        Object.assign(next, { startDirect: false, createGroup: false, deleteChats: false });
      return { ...prev, roles: { ...prev.roles, [role]: next } };
    });
    setDirty(true);
  }

  function setPerson(id: string, right: Right, value: 'role' | 'yes' | 'no') {
    setStored((prev) => {
      if (!prev) return prev;
      const own = { ...prev.users[id] };
      if (value === 'role') delete own[right];
      else own[right] = value === 'yes';
      const users = { ...prev.users };
      if (Object.keys(own).length) users[id] = own;
      else delete users[id];
      return { ...prev, users };
    });
    setDirty(true);
  }

  async function save() {
    if (!stored) return;
    setIsSaving(true);
    try {
      // Ausnahmen gelöschter Konten nicht weiter mitspeichern
      const ids = new Set(accounts.map((a) => a.id));
      const users = Object.fromEntries(Object.entries(stored.users).filter(([id]) => ids.has(id)));
      await pb
        .collection('sip_settings')
        .update(
          'sipsettings0000',
          { chatRights: { roles: stored.roles, users } },
          { requestKey: null },
        );
      setDirty(false);
      showMessage('Die Rechte sind gespeichert. Sie gelten spätestens nach einer Minute.', 'ok');
    } catch (err) {
      console.error('Rechte konnten nicht gespeichert werden:', err);
      showMessage('Die Rechte wurden nicht gespeichert. Bitte versuche es noch einmal.', 'no');
    } finally {
      setIsSaving(false);
    }
  }

  if (loadError) return <Notice tone="no">{loadError}</Notice>;
  if (!stored) return <p className="text-muted">Die Rechte werden geladen …</p>;

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[21px] font-bold">Rechte für Chats und Nachrichten an alle</h2>
        <Button
          variant="primary"
          disabled={!dirty}
          isLoading={isSaving}
          onClick={() => void save()}
        >
          Rechte speichern
        </Button>
      </div>
      <p className="max-w-[65ch] text-muted">
        Der Server prüft diese Rechte. Chats lesen können nur die Personen darin, auch Admins nicht.
        Nachrichten an alle können nur Strategieführung und Admins bekommen.
      </p>

      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[560px] border-collapse text-left">
          <thead>
            <tr className="border-b border-line bg-panel">
              <th scope="col" className="p-3 font-semibold">
                Recht
              </th>
              {ROLES.map((role) => (
                <th key={role} scope="col" className="p-3">
                  <RoleBadge role={role} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {RIGHTS.map((right) => (
              <tr key={right} className="border-b border-line last:border-b-0">
                <th scope="row" className="p-3 font-normal">
                  {CHAT_RIGHT_LABELS[right]}
                </th>
                {ROLES.map((role) => {
                  const unavailable =
                    (LEADER_ONLY.includes(right) && !isLeaderRole(role)) ||
                    (right !== 'chat' &&
                      !LEADER_ONLY.includes(right) &&
                      !roleValue(stored, role, 'chat'));
                  return (
                    <td key={role} className="p-3">
                      <input
                        type="checkbox"
                        className="h-5 w-5"
                        aria-label={`${CHAT_RIGHT_LABELS[right]}: ${role}`}
                        disabled={unavailable}
                        checked={!unavailable && roleValue(stored, role, right)}
                        onChange={(e) => setRole(role, right, e.target.checked)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-line bg-panel p-4">
        <h3 className="text-[17px] font-semibold">Ausnahmen für einzelne Personen</h3>
        <Field label="Person">
          <select
            value={personId}
            onChange={(e) => setPersonId(e.target.value)}
            className={fieldClass}
          >
            <option value="">Bitte auswählen</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {stored.users[p.id] ? ' (mit Ausnahme)' : ''}
              </option>
            ))}
          </select>
        </Field>
        {person && (
          <div className="flex flex-col gap-2">
            {RIGHTS.filter(
              (right) => !LEADER_ONLY.includes(right) || isLeaderRole(person.role),
            ).map((right) => {
              const own = stored.users[person.id]?.[right];
              const value = typeof own === 'boolean' ? (own ? 'yes' : 'no') : 'role';
              const fromRole = person.role
                ? roleValue(stored, person.role as SipRoleKey, right)
                : false;
              return (
                <Field key={right} label={CHAT_RIGHT_LABELS[right]}>
                  <select
                    value={value}
                    onChange={(e) =>
                      setPerson(person.id, right, e.target.value as 'role' | 'yes' | 'no')
                    }
                    className={fieldClass}
                  >
                    <option value="role">Wie die Rolle ({fromRole ? 'ja' : 'nein'})</option>
                    <option value="yes">Ja</option>
                    <option value="no">Nein</option>
                  </select>
                </Field>
              );
            })}
          </div>
        )}
      </div>
      {dirty && <Notice>Noch nicht gespeichert.</Notice>}
    </section>
  );
};
