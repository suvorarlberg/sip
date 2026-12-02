import type { RecordModel } from 'pocketbase';
import { errorStatus, pb, responseField } from './pocketbaseSync';

/** Chats zwischen Personen und Gruppen. Schreiben geht nur über die Routen in sip_chats.pb.js. */

export interface ChatRights {
  chat: boolean;
  startDirect: boolean;
  createGroup: boolean;
  deleteChats: boolean;
  broadcast: boolean;
  deleteBroadcast: boolean;
  /** Reiter „Anträge vorbereiten“ */
  prepare: boolean;
}

export const CHAT_RIGHT_LABELS: Record<keyof ChatRights, string> = {
  chat: 'Chats sehen und antworten',
  startDirect: 'Neuen Einzelchat beginnen',
  createGroup: 'Gruppen anlegen',
  deleteChats: 'Chats löschen',
  broadcast: 'Nachricht an alle schreiben und senden',
  deleteBroadcast: 'Nachrichten an alle löschen',
  prepare: 'Anträge vorbereiten',
};

export const NO_CHAT_RIGHTS: ChatRights = {
  chat: false,
  startDirect: false,
  createGroup: false,
  deleteChats: false,
  broadcast: false,
  deleteBroadcast: false,
  prepare: false,
};

export interface Chat {
  id: string;
  isGroup: boolean;
  name: string;
  members: string[];
  createdBy: string;
  lastMessageAt: string;
  created: string;
}

export interface ChatMessage {
  id: string;
  chat: string;
  author: string;
  authorName: string;
  text: string;
  created: string;
}

export interface ChatPerson {
  id: string;
  name: string;
  role: string;
}

const toChat = (r: RecordModel): Chat => ({
  id: r.id,
  isGroup: Boolean(r.isGroup),
  name: String(r.name || ''),
  members: Array.isArray(r.members) ? r.members : [],
  createdBy: String(r.createdBy || ''),
  lastMessageAt: String(r.lastMessageAt || ''),
  created: String(r.created || ''),
});

const toMessage = (r: RecordModel): ChatMessage => ({
  id: r.id,
  chat: String(r.chat),
  author: String(r.author || ''),
  authorName: String(r.authorName || ''),
  text: String(r.text || ''),
  created: String(r.created || ''),
});

/** Verständliche Meldung zu einem Fehler des Servers */
export function describeChatError(err: unknown): string {
  const reason = responseField(err, 'sipChat');
  if (reason === 'forbidden') return 'Das darfst du nicht.';
  if (reason === 'target') return 'Mit dieser Person ist kein Chat möglich.';
  if (reason === 'name') return 'Bitte gib der Gruppe einen Namen.';
  if (reason === 'members') return 'Bitte wähle mindestens eine Person aus.';
  if (reason === 'text') return 'Die Nachricht ist leer.';
  const status = errorStatus(err);
  if (status === 401) return 'Deine Anmeldung ist abgelaufen. Bitte melde dich neu an.';
  if (status === 0) return 'Der Server ist gerade nicht erreichbar.';
  return 'Das hat nicht geklappt. Bitte versuche es noch einmal.';
}

/** Voreinstellung wie auf dem Server (sip_chats_lib.js) */
const LEADER_RIGHTS: ChatRights = {
  chat: true,
  startDirect: true,
  createGroup: true,
  deleteChats: true,
  broadcast: true,
  deleteBroadcast: true,
  prepare: false,
};
/** Wie sip_chats_lib.js auf dem Server. „Anträge vorbereiten“ hat anfangs nur der Admin. */
export const DEFAULT_CHAT_RIGHTS: Record<string, ChatRights> = {
  admin: { ...LEADER_RIGHTS, prepare: true },
  strategie: LEADER_RIGHTS,
  mitglied: { ...NO_CHAT_RIGHTS, chat: true, startDirect: true },
  gast: { ...NO_CHAT_RIGHTS, chat: true },
};

/**
 * Eigene Rechte vom Server. Antwortet er nicht, gelten für Nachrichten an alle die Voreinstellungen
 * der Rolle. Chats bleiben dann aus, weil sie ohne Server nicht gehen.
 */
export async function loadChatRights(role: string): Promise<ChatRights> {
  try {
    return { ...NO_CHAT_RIGHTS, ...(await pb.send('/api/sip/chats/rights', { requestKey: null })) };
  } catch (err) {
    console.warn('Rechte für Chats konnten nicht geladen werden:', err);
    const defaults = DEFAULT_CHAT_RIGHTS[role] ?? NO_CHAT_RIGHTS;
    return {
      ...defaults,
      chat: false,
      startDirect: false,
      createGroup: false,
      deleteChats: false,
      prepare: false,
    };
  }
}

export async function loadPeople(): Promise<{
  people: ChatPerson[];
  names: Record<string, string>;
}> {
  return pb.send('/api/sip/chats/people', { requestKey: null });
}

export async function listChats(): Promise<Chat[]> {
  const records = await pb
    .collection('sip_chats')
    .getFullList({ sort: '-lastMessageAt,-created', requestKey: null });
  return records.map(toChat);
}

/** Die letzten 200 Nachrichten eines Chats, älteste zuerst */
export async function loadMessages(chatId: string): Promise<ChatMessage[]> {
  const page = await pb.collection('sip_chat_messages').getList(1, 200, {
    filter: pb.filter('chat = {:chat}', { chat: chatId }),
    sort: '-created',
    requestKey: null,
  });
  return page.items.map(toMessage).reverse();
}

/** Neueste Nachricht je Chat, für die Zahl ungelesener Nachrichten */
export async function loadRecentMessages(since: string): Promise<ChatMessage[]> {
  const page = await pb.collection('sip_chat_messages').getList(1, 200, {
    filter: since ? pb.filter('created > {:since}', { since }) : '',
    sort: '-created',
    requestKey: null,
  });
  return page.items.map(toMessage);
}

const post = (path: string, body?: object) =>
  pb.send(path, { method: 'POST', body: body ?? {}, requestKey: null });

export async function openDirectChat(userId: string): Promise<string> {
  return (await post('/api/sip/chats/direct', { userId })).id;
}

export async function createGroup(name: string, memberIds: string[]): Promise<string> {
  return (await post('/api/sip/chats/group', { name, memberIds })).id;
}

export async function changeGroupMembers(chatId: string, add: string[], remove: string[]) {
  await post(`/api/sip/chats/${chatId}/members`, { add, remove });
}

export async function leaveGroup(chatId: string) {
  await post(`/api/sip/chats/${chatId}/members`, { leave: true });
}

export async function deleteChat(chatId: string) {
  await pb.send(`/api/sip/chats/${chatId}`, { method: 'DELETE', requestKey: null });
}

export async function sendChatMessage(chatId: string, text: string) {
  await post(`/api/sip/chats/${chatId}/messages`, { text });
}

export async function deleteChatMessage(messageId: string) {
  await pb.send(`/api/sip/chats/messages/${messageId}`, { method: 'DELETE', requestKey: null });
}

/** Meldet neue, geänderte und gelöschte Chats und Nachrichten. Der Server schickt nur eigene. */
/** `message` ist gesetzt, wenn gerade eine neue Chat-Nachricht angekommen ist */
export function subscribeToChats(onChange: (message?: ChatMessage) => void): () => void {
  let active = true;
  const unsubscribers: Array<() => Promise<void>> = [];
  for (const collection of ['sip_chats', 'sip_chat_messages']) {
    pb.collection(collection)
      .subscribe(
        '*',
        (event) =>
          onChange(
            collection === 'sip_chat_messages' && event.action === 'create'
              ? (event.record as unknown as ChatMessage)
              : undefined,
          ),
        { requestKey: null },
      )
      .then((unsubscribe) => {
        if (active) unsubscribers.push(unsubscribe);
        else unsubscribe().catch(() => undefined);
      })
      .catch((err) => console.warn('Live-Verbindung für Chats nicht möglich:', err));
  }
  return () => {
    active = false;
    // Nach dem Abmelden lehnt der Server das Abmelden der Verbindung ab. Das ist harmlos.
    unsubscribers.forEach((unsubscribe) => unsubscribe().catch(() => undefined));
  };
}

/** Wann man einen Chat zuletzt gelesen hat. Nur in diesem Browser gespeichert. */
const readKey = (userId: string) => `sip_chat_read_v1:${userId}`;

export function readTimes(userId: string): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(readKey(userId)) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function markChatRead(userId: string, chatId: string, at: string) {
  try {
    const times = readTimes(userId);
    if ((times[chatId] || '') >= at) return;
    times[chatId] = at;
    localStorage.setItem(readKey(userId), JSON.stringify(times));
  } catch {
    // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
  }
}
