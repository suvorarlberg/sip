import React from 'react';
import { Bell, BellOff } from 'lucide-react';
import { Button } from './ui/Button';
import { showMessage } from './ui/dialogs';
import { toggleNotifications, useNotificationState } from '../utils/systemNotifications';

/** Schaltet Benachrichtigungen auf diesem Gerät ein oder aus */
export const NotificationButton: React.FC = () => {
  const state = useNotificationState();
  if (state === 'unsupported') return null;
  const isOn = state === 'on';
  const label = isOn ? 'Benachrichtigungen ausschalten' : 'Benachrichtigungen einschalten';

  async function handleClick() {
    if (state === 'blocked') {
      showMessage(
        'Der Browser hat Benachrichtigungen für diese Seite gesperrt. Erlaube sie in den Einstellungen der Seite (meist über das Symbol neben der Adresse) und tippe dann noch einmal hier.',
        'no',
      );
      return;
    }
    const next = await toggleNotifications();
    if (next === 'on') {
      showMessage(
        'Benachrichtigungen sind an. Liegt die App im Hintergrund, meldet sich dieses Gerät bei Nachrichten an alle, neuen Chat-Nachrichten und Abstimmungsempfehlungen. Ist die App ganz geschlossen, kommt nichts an.',
        'ok',
      );
    } else if (next === 'blocked') {
      showMessage(
        'Ohne Erlaubnis des Browsers kann die App keine Benachrichtigungen zeigen.',
        'no',
      );
    } else {
      showMessage('Benachrichtigungen sind aus.');
    }
  }

  return (
    <Button onClick={() => void handleClick()} aria-label={label} title={label} aria-pressed={isOn}>
      {isOn ? (
        <Bell className="h-4 w-4" aria-hidden="true" />
      ) : (
        <BellOff className="h-4 w-4" aria-hidden="true" />
      )}
      <span className="hidden xl:inline">
        {isOn ? 'Benachrichtigungen an' : 'Benachrichtigungen'}
      </span>
    </Button>
  );
};
