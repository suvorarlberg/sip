import type { SipDirectMessage } from '../types';

/** Nachrichten an alle, die in diesem Browser schon geschlossen wurden */
const STORAGE_KEY = 'sip_dismissed_direct_messages_v1';

const keyOf = (msg: SipDirectMessage) => `${msg.id}_${msg.publishedAt || msg.updatedAt}`;

function readDismissed(): Set<string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (Array.isArray(parsed)) return new Set(parsed);
  } catch {
    // Gespeicherte Daten sind unlesbar: ohne sie weiterarbeiten.
  }
  return new Set();
}

export function markDirectMessageDismissed(msg: SipDirectMessage) {
  try {
    const dismissed = readDismissed();
    dismissed.add(keyOf(msg));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(dismissed).slice(-50)));
  } catch {
    // Browser-Speicher gesperrt oder voll: ohne ihn weiterarbeiten.
  }
}

/** Nicht anzeigen, wenn schon geschlossen oder wenn man die Nachricht selbst geschrieben hat */
export function shouldShowDirectMessage(
  msg: SipDirectMessage,
  me: { username: string; name: string },
): boolean {
  if (readDismissed().has(keyOf(msg))) return false;
  const norm = (value?: string) => (value || '').trim().toLowerCase();
  const myUsername = norm(me.username);
  const myName = norm(me.name);
  const createdBy = norm(msg.createdBy);
  const publishedBy = norm(msg.publishedBy);
  if (myUsername && (createdBy === myUsername || publishedBy === myUsername)) return false;
  if (myName && (createdBy === myName || publishedBy === myName || norm(msg.author) === myName)) {
    return false;
  }
  return true;
}
