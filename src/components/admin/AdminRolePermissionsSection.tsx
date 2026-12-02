import React from 'react';
import { AppSettings, defaultRoleTabAccess, SipRoleKey, SipSubTab } from '../../types';
import { RoleBadge } from '../ui/RoleBadge';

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
}) => (
  <section className="flex flex-col gap-4">
    <h2 className="text-[21px] font-bold">Sichtbare Bereiche</h2>
    <p className="max-w-[65ch] text-muted">
      Diese Einstellung gilt für alle Geräte, spätestens eine Minute nach dem Ändern. Sie blendet
      nur Bereiche aus. Welche Daten eine Rolle wirklich bekommt, prüft immer der Server.
    </p>
    <div className="grid items-start gap-4 lg:grid-cols-3">
      {roleKeys.map((role) => (
        <div key={role} className="rounded-lg border border-line bg-panel p-4">
          <h3 className="mb-2">
            <RoleBadge role={role} />
          </h3>
          {tabKeys.map((tab) => {
            const access = settings.roleTabAccess?.[role]?.[tab] ?? defaultRoleTabAccess[role][tab];
            return (
              <div
                key={tab}
                className="flex flex-wrap items-center justify-between gap-x-4 border-t border-line py-1"
              >
                <span className="font-medium">{tabLabels[tab]}</span>
                <div className="flex gap-4">
                  {(
                    [
                      ['visible', 'sichtbar'],
                      ['editable', 'bearbeitbar'],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex min-h-11 cursor-pointer items-center gap-2 text-[15px] text-muted"
                    >
                      <input
                        type="checkbox"
                        className="h-5 w-5"
                        checked={access[key]}
                        onChange={(e) => onTabPermissionChange(role, tab, key, e.target.checked)}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  </section>
);
