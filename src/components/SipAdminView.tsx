import React, { useMemo, useState } from 'react';
import {
  AppSettings,
  defaultRoleTabAccess,
  getManageableAccounts,
  SipRoleKey,
  SipSubTab,
} from '../types';
import { Button } from './ui/Button';
import { AdminAccountsSection } from './admin/AdminAccountsSection';
import { AdminSecurityAnd2FASection } from './admin/AdminSecurityAnd2FASection';
import { AdminRolePermissionsSection } from './admin/AdminRolePermissionsSection';
import { AdminMaintenanceSection } from './admin/AdminMaintenanceSection';
import { AdminChatRightsSection } from './admin/AdminChatRightsSection';

const selectedClass = 'border-fg bg-raised font-semibold ring-1 ring-fg';

interface SipAdminViewProps {
  settings: AppSettings;
  onUpdateSettings: (changes: Pick<AppSettings, 'roleTabAccess'>) => void;
  onReloadAccounts: () => Promise<void>;
  onLogout: () => void;
}

/** Admin-Bereich mit den Reitern Konten, 2FA, Sichtbare Bereiche und Wartung */
export const SipAdminView: React.FC<SipAdminViewProps> = ({
  settings,
  onUpdateSettings,
  onReloadAccounts,
  onLogout,
}) => {
  const accounts = useMemo(
    () => getManageableAccounts(settings.memberAccounts),
    [settings.memberAccounts],
  );
  const accountCount = accounts.length;
  const [activeTab, setActiveTab] = useState<
    'users' | 'settings' | 'permissions' | 'rights' | 'maintenance'
  >('users');

  const roleKeys: SipRoleKey[] = ['strategie', 'mitglied', 'gast'];
  const tabKeys: SipSubTab[] = ['antraege', 'past_antraege', 'drive', 'memes', 'archive', 'go'];

  const tabLabels: Record<SipSubTab, string> = {
    antraege: 'Sitzung',
    past_antraege: 'Vergangene Anträge',
    drive: 'Unterlagen',
    memes: 'Memes',
    archive: 'Archiv',
    go: 'Geschäftsordnung',
  };
  function handleTabPermissionChange(
    role: SipRoleKey,
    tab: SipSubTab,
    field: 'visible' | 'editable',
    value: boolean,
  ) {
    const currentAccess = settings.roleTabAccess ?? defaultRoleTabAccess;

    const nextAccess = {
      ...currentAccess,
      [role]: {
        ...currentAccess[role],
        [tab]: {
          ...currentAccess[role][tab],
          [field]: value,
          ...(field === 'visible' && !value ? { editable: false } : {}),
        },
      },
    };

    onUpdateSettings({ roleTabAccess: nextAccess });
  }

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[25px] leading-tight font-bold">Admin-Bereich</h1>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Bereich auswählen">
        {(
          [
            ['users', `Konten (${accountCount})`],
            ['settings', '2FA'],
            ['permissions', 'Sichtbare Bereiche'],
            ['rights', 'Chats und Nachrichten'],
            ['maintenance', 'Wartung'],
          ] as const
        ).map(([tab, label]) => (
          <Button
            key={tab}
            aria-pressed={activeTab === tab}
            onClick={() => setActiveTab(tab)}
            className={activeTab === tab ? selectedClass : ''}
          >
            {label}
          </Button>
        ))}
      </div>

      {/* Bleibt beim Wechsel der Reiter erhalten, damit Suche und neue Passwörter nicht verloren gehen */}
      <div hidden={activeTab !== 'users'} className="flex flex-col gap-5">
        <AdminAccountsSection settings={settings} onReloadAccounts={onReloadAccounts} />
      </div>

      {activeTab === 'settings' && <AdminSecurityAnd2FASection onLogout={onLogout} />}

      {activeTab === 'rights' && <AdminChatRightsSection accounts={accounts} />}

      {activeTab === 'maintenance' && <AdminMaintenanceSection />}

      {activeTab === 'permissions' && (
        <AdminRolePermissionsSection
          settings={settings}
          roleKeys={roleKeys}
          tabKeys={tabKeys}
          tabLabels={tabLabels}
          onTabPermissionChange={handleTabPermissionChange}
        />
      )}
    </div>
  );
};
