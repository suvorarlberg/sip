import React from 'react';
import {
  AppSettings,
  defaultRoleTabAccess,
  MemberAccount,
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
  adminDashboardUsernames: string[];
  adminAccessQuery: string;
  onChangeAdminAccessQuery: (val: string) => void;
  adminDashboardSuggestions: MemberAccount[];
  onToggleAdminDashboardAccess: (username: string, enabled: boolean) => Promise<void> | void;
}

export const AdminRolePermissionsSection: React.FC<AdminRolePermissionsSectionProps> = ({
  settings,
  roleKeys,
  tabKeys,
  tabLabels,
  onTabPermissionChange,
  adminDashboardUsernames,
  adminAccessQuery,
  onChangeAdminAccessQuery,
  adminDashboardSuggestions,
  onToggleAdminDashboardAccess,
}) => {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl text-white space-y-4">
      <h2 className="text-lg font-bold">Rollenbasierte Tab-Berechtigungen</h2>

      <div className="space-y-4">
        {roleKeys.map((role) => (
          <div key={role} className="rounded-2xl border border-slate-700 p-4">
            <h3 className="mb-3 text-sm font-bold uppercase text-slate-300">{role}</h3>

            <div className="grid gap-2">
              {tabKeys.map((tab) => {
                const access =
                  settings.roleTabAccess?.[role]?.[tab] ?? defaultRoleTabAccess[role][tab];

                return (
                  <div
                    key={`${role}-${tab}`}
                    className="flex items-center justify-between rounded-xl border border-slate-700 bg-slate-950 p-2"
                  >
                    <span className="text-xs font-semibold text-slate-300">{tabLabels[tab]}</span>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1 text-xs text-slate-300">
                        <input
                          type="checkbox"
                          checked={access.visible}
                          onChange={(e) =>
                            onTabPermissionChange(role, tab, 'visible', e.target.checked)
                          }
                        />
                        sichtbar
                      </label>

                      <label className="flex items-center gap-1 text-xs text-slate-300">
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

      <section className="space-y-3 border-t border-slate-700 pt-4">
        <div>
          <h2 className="text-lg font-bold">Admin-Button für Konten</h2>
          <p className="mt-1 text-xs text-slate-400">
            Namen eingeben und ein Konto aus den Vorschlägen auswählen. Der Administrator hat immer
            Zugriff; bis zu drei weitere Konten können freigeschaltet werden.
          </p>
          <p className="mt-1 text-xs font-semibold text-sky-300">
            Freigeschaltet: {adminDashboardUsernames.length} / 3
          </p>
        </div>

        <div className="relative">
          <input
            type="search"
            value={adminAccessQuery}
            onChange={(event) => onChangeAdminAccessQuery(event.target.value)}
            placeholder="Name oder Benutzername eingeben…"
            autoComplete="off"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500"
          />

          {adminAccessQuery.trim() && (
            <div className="mt-1 max-h-56 overflow-y-auto rounded-xl border border-slate-700 bg-slate-950">
              {adminDashboardSuggestions.length > 0 ? (
                adminDashboardSuggestions.map((account) => (
                  <button
                    key={account.username}
                    type="button"
                    disabled={adminDashboardUsernames.length >= 3}
                    onClick={() => {
                      void onToggleAdminDashboardAccess(account.username, true);
                      onChangeAdminAccessQuery('');
                    }}
                    className="flex w-full items-center justify-between gap-3 border-b border-slate-800 px-3 py-2 text-left last:border-b-0 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className="text-sm font-semibold text-white">{account.name}</span>
                    <span className="text-xs text-slate-400">{account.username}</span>
                  </button>
                ))
              ) : (
                <p className="px-3 py-2 text-xs text-slate-400">
                  Keine passenden, noch nicht ausgewählten Konten gefunden.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2">
          {adminDashboardUsernames.length === 0 ? (
            <p className="text-xs text-slate-500">Noch keine weiteren Konten ausgewählt.</p>
          ) : (
            adminDashboardUsernames.map((username) => {
              const account = settings.memberAccounts.find((item) => item.username === username);

              return (
                <div
                  key={username}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3"
                >
                  <span>
                    <span className="block text-sm font-semibold text-white">
                      {account?.name ?? username}
                    </span>
                    {account && (
                      <span className="block text-xs text-slate-400">
                        {account.username} · {account.role}
                      </span>
                    )}
                  </span>

                  <button
                    type="button"
                    onClick={() => void onToggleAdminDashboardAccess(username, false)}
                    className="rounded-lg px-2.5 py-1 text-xs font-semibold text-rose-300 hover:bg-rose-500/10"
                  >
                    Entfernen
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};
