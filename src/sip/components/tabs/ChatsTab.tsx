import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Users } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { askConfirm, showMessage } from '../../../components/ui/dialogs';
import { Field, fieldClass, Notice } from '../../../components/ui/Field';
import { Modal } from '../../../components/ui/Modal';
import {
  changeGroupMembers,
  Chat,
  ChatMessage,
  ChatPerson,
  ChatRights,
  createGroup,
  deleteChat,
  deleteChatMessage,
  describeChatError,
  leaveGroup,
  listChats,
  loadMessages,
  loadPeople,
  loadRecentMessages,
  markChatRead,
  openDirectChat,
  readTimes,
  sendChatMessage,
  subscribeToChats,
} from '../../../utils/chats';
import { notifyInBackground } from '../../../utils/systemNotifications';

interface ChatsTabProps {
  myId: string;
  rights: ChatRights;
  /** Nur sichtbare Chats gelten als gelesen */
  visible: boolean;
  /** Zahl ungelesener Nachrichten für den Reiter */
  onUnreadChange?: (count: number) => void;
}

const timeFormat = new Intl.DateTimeFormat('de-AT', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const formatTime = (value: string) => {
  const time = new Date(value.replace(' ', 'T')).getTime();
  return Number.isFinite(time) ? timeFormat.format(time) : '';
};

/** Einzelchats und Gruppen. Lesen dürfen nur die Personen im Chat, das prüft der Server. */
export const ChatsTab: React.FC<ChatsTabProps> = ({ myId, rights, visible, onUnreadChange }) => {
  const [chats, setChats] = useState<Chat[]>([]);
  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'direct' | 'group' | 'members' | null>(null);
  const listEndRef = useRef<HTMLDivElement>(null);
  const openIdRef = useRef<string | null>(null);
  openIdRef.current = visible ? openId : null;

  const openChat = chats.find((chat) => chat.id === openId) || null;
  // Für Benachrichtigungen aus der Live-Verbindung, ohne sie jedes Mal neu aufzubauen
  const chatsRef = useRef(chats);
  chatsRef.current = chats;
  const nameOf = useCallback(
    (id: string) => names[id] || people.find((p) => p.id === id)?.name || 'Unbekannt',
    [names, people],
  );
  const nameOfRef = useRef(nameOf);
  nameOfRef.current = nameOf;
  const titleOf = useCallback(
    (chat: Chat) =>
      chat.isGroup
        ? chat.name
        : chat.members
            .filter((id) => id !== myId)
            .map(nameOf)
            .join(', ') || 'Nur du',
    [myId, nameOf],
  );

  const refresh = useCallback(async () => {
    try {
      const [list, directory] = await Promise.all([listChats(), loadPeople()]);
      setChats(list);
      setPeople(directory.people);
      setNames(directory.names);
      setLoadError(null);
      // Ungelesen: Nachrichten anderer nach dem letzten Lesen, aus den letzten 200
      const times = readTimes(myId);
      const recent = await loadRecentMessages('');
      const counts: Record<string, number> = {};
      for (const message of recent) {
        if (message.author === myId || message.chat === openIdRef.current) continue;
        if (message.created > (times[message.chat] || '')) {
          counts[message.chat] = (counts[message.chat] || 0) + 1;
        }
      }
      setUnread(counts);
      if (openIdRef.current) {
        const current = await loadMessages(openIdRef.current);
        setMessages(current);
        const last = current[current.length - 1];
        if (last) markChatRead(myId, openIdRef.current, last.created);
      }
    } catch (err) {
      console.warn('Chats konnten nicht geladen werden:', err);
      setLoadError(describeChatError(err));
    }
  }, [myId]);

  // Beim Öffnen, bei Änderungen vom Server und sicherheitshalber alle 30 Sekunden
  useEffect(() => {
    void refresh();
    const unsubscribe = subscribeToChats((message) => {
      void refresh();
      if (message && message.author !== myId) {
        const chat = chatsRef.current.find((c) => c.id === message.chat);
        const sender = message.authorName || nameOfRef.current(message.author);
        notifyInBackground(
          chat?.isGroup ? `${sender} in ${chat.name}` : sender,
          message.text,
          `sip-chat-${message.chat}`,
        );
      }
    });
    const timer = setInterval(() => void refresh(), 30_000);
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, [refresh, myId]);

  useEffect(() => {
    onUnreadChange?.(Object.values(unread).reduce((sum, n) => sum + n, 0));
  }, [unread, onUnreadChange]);

  useEffect(() => {
    if (!openId || !visible) return;
    setMessages([]);
    setUnread((prev) => ({ ...prev, [openId]: 0 }));
    loadMessages(openId)
      .then((list) => {
        setMessages(list);
        const last = list[list.length - 1];
        if (last) markChatRead(myId, openId, last.created);
      })
      .catch((err) => showMessage(describeChatError(err), 'no'));
  }, [openId, myId, visible]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  // Wurde der offene Chat gelöscht oder man entfernt, zurück zur Liste
  useEffect(() => {
    if (openId && chats.length && !chats.some((chat) => chat.id === openId)) setOpenId(null);
  }, [chats, openId]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!openId || !text.trim() || isSending) return;
    setIsSending(true);
    try {
      await sendChatMessage(openId, text);
      setText('');
      await refresh();
    } catch (err) {
      showMessage(describeChatError(err), 'no');
    } finally {
      setIsSending(false);
    }
  }

  async function removeMessage(message: ChatMessage) {
    if (
      !(await askConfirm({
        message: 'Diese Nachricht löschen?',
        confirmLabel: 'Löschen',
        danger: true,
      }))
    ) {
      return;
    }
    try {
      await deleteChatMessage(message.id);
      await refresh();
    } catch (err) {
      showMessage(describeChatError(err), 'no');
    }
  }

  async function removeChat(chat: Chat) {
    const ok = await askConfirm({
      title: 'Chat löschen?',
      message: `„${titleOf(chat)}“ und alle Nachrichten darin werden für alle gelöscht.`,
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteChat(chat.id);
      setOpenId(null);
      await refresh();
    } catch (err) {
      showMessage(describeChatError(err), 'no');
    }
  }

  async function leave(chat: Chat) {
    if (
      !(await askConfirm({
        message: `Die Gruppe „${chat.name}“ verlassen?`,
        confirmLabel: 'Verlassen',
      }))
    ) {
      return;
    }
    try {
      await leaveGroup(chat.id);
      setOpenId(null);
      await refresh();
    } catch (err) {
      showMessage(describeChatError(err), 'no');
    }
  }

  if (!rights.chat) {
    return <Notice>Für dein Konto sind Chats ausgeschaltet.</Notice>;
  }

  const list = (
    <section className="flex min-w-0 flex-col gap-3" aria-label="Chats">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[21px] font-bold">Chats</h1>
        <div className="flex flex-wrap gap-2">
          {rights.startDirect && <Button onClick={() => setDialog('direct')}>Neuer Chat</Button>}
          {rights.createGroup && <Button onClick={() => setDialog('group')}>Neue Gruppe</Button>}
        </div>
      </div>
      {loadError && <Notice tone="no">{loadError}</Notice>}
      {chats.length === 0 && !loadError && (
        <p className="text-muted">
          Noch keine Chats.{' '}
          {rights.startDirect
            ? 'Beginne einen mit „Neuer Chat“.'
            : 'Sobald dir jemand schreibt, erscheint der Chat hier.'}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {chats.map((chat) => (
          <li key={chat.id}>
            <button
              type="button"
              aria-current={chat.id === openId ? 'true' : undefined}
              onClick={() => setOpenId(chat.id)}
              className={`flex w-full cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-3 text-left hover:bg-raised ${
                chat.id === openId ? 'border-fg bg-raised' : 'border-line bg-panel'
              }`}
            >
              {chat.isGroup && (
                <Users className="h-4 w-4 shrink-0 text-muted" aria-label="Gruppe" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block font-semibold wrap-anywhere">{titleOf(chat)}</span>
                {chat.lastMessageAt && (
                  <span className="text-[15px] text-muted">{formatTime(chat.lastMessageAt)}</span>
                )}
              </span>
              {unread[chat.id] ? (
                <span className="shrink-0 rounded-full bg-accent-500 px-2 py-0.5 text-sm font-bold text-on-accent">
                  {unread[chat.id]} neu
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  const conversation = openChat && (
    <section className="flex min-w-0 flex-col gap-3" aria-label={`Chat ${titleOf(openChat)}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          className="@4xl:hidden"
          aria-label="Zurück zur Liste"
          onClick={() => setOpenId(null)}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        <h2 className="min-w-0 flex-1 text-[19px] font-bold wrap-anywhere">{titleOf(openChat)}</h2>
        {openChat.isGroup && openChat.createdBy === myId && (
          <Button onClick={() => setDialog('members')}>Mitglieder</Button>
        )}
        {openChat.isGroup && openChat.createdBy !== myId && (
          <Button onClick={() => void leave(openChat)}>Verlassen</Button>
        )}
        {((openChat.isGroup && openChat.createdBy === myId) || rights.deleteChats) && (
          <Button variant="no" onClick={() => void removeChat(openChat)}>
            Löschen
          </Button>
        )}
      </div>
      {openChat.isGroup && (
        <p className="text-[15px] text-muted wrap-anywhere">
          {openChat.members.map(nameOf).join(', ')}
        </p>
      )}
      <div
        className="flex max-h-[60dvh] min-h-48 flex-col gap-2 overflow-y-auto rounded-lg border border-line bg-panel p-3"
        aria-live="polite"
      >
        {messages.length === 0 && <p className="text-muted">Noch keine Nachrichten.</p>}
        {messages.map((message) => {
          const mine = message.author === myId;
          return (
            <div
              key={message.id}
              className={`flex max-w-[85%] flex-col gap-1 rounded-lg border px-3 py-2 ${
                mine ? 'self-end border-control bg-raised' : 'self-start border-line bg-page'
              }`}
            >
              <span className="text-sm text-muted">
                {mine ? 'Du' : message.authorName || nameOf(message.author)} ·{' '}
                {formatTime(message.created)}
              </span>
              <p className="whitespace-pre-line wrap-anywhere">{message.text}</p>
              {mine && (
                <button
                  type="button"
                  onClick={() => void removeMessage(message)}
                  className="min-h-11 cursor-pointer self-end text-sm text-muted underline hover:text-fg"
                >
                  Löschen
                </button>
              )}
            </div>
          );
        })}
        <div ref={listEndRef} />
      </div>
      <form onSubmit={send} className="flex flex-col gap-2">
        <label className="sr-only" htmlFor="chat-text">
          Nachricht
        </label>
        <textarea
          id="chat-text"
          rows={3}
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Nachricht schreiben. Enter sendet, Umschalt + Enter macht eine neue Zeile."
          className={fieldClass}
        />
        <div className="flex justify-end">
          <Button type="submit" variant="primary" isLoading={isSending} disabled={!text.trim()}>
            Senden
          </Button>
        </div>
      </form>
    </section>
  );

  return (
    <div className="grid grid-cols-1 items-start gap-5 @4xl:grid-cols-[minmax(280px,1fr)_minmax(0,2fr)]">
      <div className={openChat ? 'hidden @4xl:block' : ''}>{list}</div>
      {conversation || <p className="hidden text-muted @4xl:block">Wähle links einen Chat aus.</p>}

      {dialog === 'direct' && (
        <PersonPicker
          title="Neuer Chat"
          people={people}
          multiple={false}
          confirmLabel="Chat öffnen"
          onClose={() => setDialog(null)}
          onConfirm={async ([id]) => {
            const chatId = await openDirectChat(id);
            await refresh();
            setOpenId(chatId);
          }}
        />
      )}
      {dialog === 'group' && (
        <PersonPicker
          title="Neue Gruppe"
          people={people}
          multiple
          withName
          confirmLabel="Gruppe anlegen"
          onClose={() => setDialog(null)}
          onConfirm={async (ids, name) => {
            const chatId = await createGroup(name, ids);
            await refresh();
            setOpenId(chatId);
          }}
        />
      )}
      {dialog === 'members' && openChat && (
        <PersonPicker
          title={`Mitglieder von „${openChat.name}“`}
          people={people}
          multiple
          initial={openChat.members.filter((id) => id !== myId)}
          confirmLabel="Speichern"
          onClose={() => setDialog(null)}
          onConfirm={async (ids) => {
            const before = openChat.members.filter((id) => id !== myId);
            await changeGroupMembers(
              openChat.id,
              ids.filter((id) => !before.includes(id)),
              before.filter((id) => !ids.includes(id)),
            );
            await refresh();
          }}
        />
      )}
    </div>
  );
};

/** Personen auswählen, für einen Chat oder eine Gruppe */
const PersonPicker: React.FC<{
  title: string;
  people: ChatPerson[];
  multiple: boolean;
  withName?: boolean;
  initial?: string[];
  confirmLabel: string;
  onClose: () => void;
  onConfirm: (ids: string[], name: string) => Promise<void>;
}> = ({ title, people, multiple, withName, initial = [], confirmLabel, onClose, onConfirm }) => {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>(initial);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('de');
    return people.filter((p) => !q || p.name.toLocaleLowerCase('de').includes(q));
  }, [people, query]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (isSaving) return;
    if (withName && !name.trim()) return setError('Bitte gib der Gruppe einen Namen.');
    if (!multiple && selected.length !== 1) return setError('Bitte wähle eine Person aus.');
    if (multiple && withName && selected.length === 0)
      return setError('Bitte wähle mindestens eine Person aus.');
    setIsSaving(true);
    setError(null);
    try {
      await onConfirm(selected, name.trim());
      onClose();
    } catch (err) {
      setError(describeChatError(err));
      setIsSaving(false);
    }
  }

  return (
    <Modal title={title} maxWidth="lg" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {withName && (
          <Field label="Name der Gruppe">
            <input
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={fieldClass}
            />
          </Field>
        )}
        <Field label="Person suchen">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={fieldClass}
          />
        </Field>
        <fieldset className="flex max-h-72 flex-col gap-1 overflow-y-auto rounded-lg border border-line p-2">
          <legend className="sr-only">Personen</legend>
          {visible.length === 0 && <p className="p-2 text-muted">Niemand gefunden.</p>}
          {visible.map((person) => (
            <label
              key={person.id}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-raised"
            >
              <input
                type={multiple ? 'checkbox' : 'radio'}
                name="person"
                checked={selected.includes(person.id)}
                onChange={(e) =>
                  setSelected((prev) =>
                    multiple
                      ? e.target.checked
                        ? [...prev, person.id]
                        : prev.filter((id) => id !== person.id)
                      : [person.id],
                  )
                }
                className="h-5 w-5"
              />
              <span className="wrap-anywhere">{person.name}</span>
            </label>
          ))}
        </fieldset>
        {error && <Notice tone="no">{error}</Notice>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onClose}>Abbrechen</Button>
          <Button type="submit" variant="primary" isLoading={isSaving}>
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
