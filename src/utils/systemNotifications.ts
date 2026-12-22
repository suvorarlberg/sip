import { useEffect, useState } from 'react';

/**
 * Benachrichtigungen des Betriebssystems, solange die App offen ist, aber im Hintergrund liegt
 * (anderer Tab, anderes Fenster, Bildschirm einer anderen App). Ist die App geschlossen, kommt
 * nichts an: Dafür bräuchte es echte Push-Nachrichten vom Server.
 *
 * Ein- und ausgeschaltet wird pro Gerät. Der Browser fragt beim Einschalten einmal um Erlaubnis.
 */

const ENABLED_KEY = 'sip_system_notifications_v1';
const listeners = new Set<() => void>();

export type NotificationState = 'unsupported' | 'blocked' | 'off' | 'on';

export function isSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

function readEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) === '1';
  } catch {
    return false;
  }
}

export function notificationState(): NotificationState {
  if (!isSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && readEnabled() ? 'on' : 'off';
}

function setEnabled(enabled: boolean) {
  try {
    if (enabled) localStorage.setItem(ENABLED_KEY, '1');
    else localStorage.removeItem(ENABLED_KEY);
  } catch {
    // Browser-Speicher gesperrt: gilt dann nur bis zum Neuladen nicht
  }
  listeners.forEach((listener) => listener());
}

/** Schaltet ein oder aus. Beim Einschalten fragt der Browser um Erlaubnis. */
export async function toggleNotifications(): Promise<NotificationState> {
  if (notificationState() === 'on') {
    setEnabled(false);
    return 'off';
  }
  if (!isSupported()) return 'unsupported';
  const permission =
    Notification.permission === 'default'
      ? await Notification.requestPermission()
      : Notification.permission;
  setEnabled(permission === 'granted');
  if (permission === 'granted') void registerWorker();
  return notificationState();
}

export function useNotificationState(): NotificationState {
  const [state, setState] = useState(notificationState);
  useEffect(() => {
    const update = () => setState(notificationState());
    listeners.add(update);
    // Die Erlaubnis kann man auch in den Browser-Einstellungen ändern
    window.addEventListener('focus', update);
    return () => {
      listeners.delete(update);
      window.removeEventListener('focus', update);
    };
  }, []);
  return state;
}

/**
 * Android zeigt Benachrichtigungen nur über einen Service Worker an. Unserer tut sonst nichts:
 * Er speichert keine Dateien zwischen, die App lädt also immer die aktuelle Version.
 */
let workerPromise: Promise<ServiceWorkerRegistration | null> | null = null;
function registerWorker(): Promise<ServiceWorkerRegistration | null> {
  workerPromise ??= Promise.resolve()
    .then(() =>
      navigator.serviceWorker
        ? navigator.serviceWorker.register(`${import.meta.env.BASE_URL}notification-sw.js`)
        : null,
    )
    .catch((err) => {
      console.warn('Benachrichtigungen: Service Worker nicht verfügbar', err);
      return null;
    });
  return workerPromise;
}

if (typeof window !== 'undefined' && notificationState() === 'on') void registerWorker();

function appInBackground(): boolean {
  return document.visibilityState === 'hidden' || !document.hasFocus();
}

/**
 * Zeigt eine Benachrichtigung, wenn sie eingeschaltet ist und man gerade nicht in der App ist.
 * Gleiche `tag`s ersetzen einander, statt sich zu stapeln.
 */
export function notifyInBackground(title: string, body: string, tag: string): void {
  if (notificationState() !== 'on' || !appInBackground()) return;
  const options: NotificationOptions = {
    body: body.length > 180 ? `${body.slice(0, 177)}…` : body,
    tag,
    icon: `${import.meta.env.BASE_URL}app-icon-192.png`,
  };
  void registerWorker().then((registration) => {
    if (registration) {
      registration.showNotification(title, options).catch(() => showDirectly(title, options));
    } else {
      showDirectly(title, options);
    }
  });
}

function showDirectly(title: string, options: NotificationOptions) {
  try {
    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  } catch {
    // Manche Browser erlauben das nur über den Service Worker
  }
}
