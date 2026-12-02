import { useEffect, useState } from 'react';
import { ChatRights, DEFAULT_CHAT_RIGHTS, loadChatRights, NO_CHAT_RIGHTS } from './chats';

/** Eigene Rechte für Chats und Nachrichten an alle. Jede Minute neu, damit Änderungen ankommen. */
export function useChatRights(role: string): ChatRights {
  // Bis zur Antwort die Voreinstellung der Rolle, aber ohne Chats
  const [rights, setRights] = useState<ChatRights>(() => ({
    ...(DEFAULT_CHAT_RIGHTS[role] ?? NO_CHAT_RIGHTS),
    chat: false,
  }));
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      loadChatRights(role).then((next) => {
        if (!cancelled) setRights(next);
      });
    void load();
    const timer = setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [role]);
  return rights;
}
