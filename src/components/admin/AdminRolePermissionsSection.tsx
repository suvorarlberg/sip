import React from 'react';
import {
  AppSettings,
  defaultRoleTabAccess,
  SipRoleKey,
  SipSubTab,
} from '../../types';

export interface AdminRolePermissionsSectionProps {
  settings: AppSettings;
  roleKeys: SipRoleKey[];
  tabKeys: SipSubTab[];
  tabLabels: Record<SipSubTab, string>;
  onTabPermissionChange: (
    role: SipRoleKey,
    tab: SipSubTab,
    key: 'visible' | 'editable',
    checked: boolean,
  ) => void;
}

export const AdminRolePermissionsSection: React.FC<AdminRolePermissionsSectionProps> = ({
  settings,
  roleKeys,
  tabKeys,
  tabLabels,
  onTabPermissionChange,
}) => {
  return (
    <div className="bg-graphite-900 border border-graphite-800 rounded-3xl p-5 sm:p-6 shadow-xl text-white space-y-4">
      <h2 className="text-lg font-bold">Rollenbasierte Tab-Berechtigungen</h2>

      <div className="space-y-4">
        {roleKeys.map((role) => (
          <div key={role} className="rounded-2xl border border-graphite-700 p-4">
            <h3 className="mb-3 text-sm font-bold uppercase text-graphite-300">{role}</h3>

            <div className="grid gap-2">
              {tabKeys.map((tab) => {
                const access =
                  settings.roleTabAccess?.[role]?.[tab] ?? defaultRoleTabAccess[role][tab];

                return (
                  <div
                    key={`${role}-${tab}`}
                    className="flex items-center justify-between rounded-xl border border-graphite-700 bg-graphite-950 p-2"
                  >
                    <span className="text-xs font-semibold text-graphite-300">{tabLabels[tab]}</span>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1 text-xs text-graphite-300">
                        <input
                          type="checkbox"
                          checked={access.visible}
                          onChange={(e) =>
                            onTabPermissionChange(role, tab, 'visible', e.target.checked)
                          }
                        />
                        sichtbar
                      </label>

                      <label className="flex items-center gap-1 text-xs text-graphite-300">
                        <input
                          type="checkbox"
                          checked={access.editable}
                          onChange={(e) =>
                            onTabPermissionChange(role, tab, 'editable', e.target.checked)
                          }
                        />
                        bearbeitbar
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
