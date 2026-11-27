import React, { useState } from 'react';
import {
  Smartphone,
  Check,
  QrCode,
  ShieldCheck,
  RefreshCw,
  KeyRound,
  Database,
  Users,
} from 'lucide-react';
import { AppSettings } from '../../types';
import { upsertPocketBaseAuthUser } from '../../utils/pocketbaseAuth';

export interface AdminSecurityAnd2FASectionProps {
  settings: AppSettings;
  prepareTotpQr: (existingSecret?: string) => void;
  handleResetTotpSecret: () => void;
  twoFactorStage: 'idle' | 'code_sent' | 'verified';
  onSetTwoFactorStage: (stage: 'idle' | 'code_sent' | 'verified') => void;
  totpVerifyCode: string;
  onChangeTotpVerifyCode: (val: string) => void;
  handleVerifyTotpForPasswordChange: (e: React.FormEvent) => void;
  handleSave2FAProtectedChanges: (e: React.FormEvent) => void;
  twoFactorNewAdminPassword: string;
  onChangeNewAdminPassword: (val: string) => void;
  twoFactorNewStrategiePassword: string;
  onChangeNewStrategiePassword: (val: string) => void;
  twoFactorNewEmail: string;
  onChangeNewEmail: (val: string) => void;
  onShowManageBackupCodesModal: () => void;
  handleGenerateNewBackupCodes: () => void;
}

export const AdminSecurityAnd2FASection: React.FC<AdminSecurityAnd2FASectionProps> = ({
  settings,
  prepareTotpQr,
  handleResetTotpSecret,
  twoFactorStage,
  onSetTwoFactorStage,
  totpVerifyCode,
  onChangeTotpVerifyCode,
  handleVerifyTotpForPasswordChange,
  handleSave2FAProtectedChanges,
  twoFactorNewAdminPassword,
  onChangeNewAdminPassword,
  twoFactorNewStrategiePassword,
  onChangeNewStrategiePassword,
  twoFactorNewEmail,
  onChangeNewEmail,
  onShowManageBackupCodesModal,
  handleGenerateNewBackupCodes,
}) => {
  const [isSyncingPbUsers, setIsSyncingPbUsers] = useState(false);
  const [pbSyncStatus, setPbSyncStatus] = useState<string | null>(null);

  async function handleSyncPocketBaseAuthUsers() {
    setIsSyncingPbUsers(true);
    setPbSyncStatus(null);
    let syncedCount = 0;
    for (const acc of settings.memberAccounts) {
      const ok = await upsertPocketBaseAuthUser(acc);
      if (ok) syncedCount++;
    }
    setIsSyncingPbUsers(false);
    setPbSyncStatus(
      `${syncedCount} Konten mit gesetztem Passwort erfolgreich in die PocketBase 'users' Auth-Collection übertragen!`,
    );
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl text-white space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base flex items-center gap-2">
                <span>Authenticator-App (6-stelliger Code)</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-sky-500/20 text-sky-300 border border-sky-500/40">
                  Empfohlen
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Google Authenticator, Apple Passwörter, Microsoft Authenticator & 1Password
              </p>
            </div>
          </div>

          {settings.totpEnabled ? (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span>2FA Aktiv</span>
            </span>
          ) : (
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-800 text-slate-400 border border-slate-700">
              Nicht eingerichtet
            </span>
          )}
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          Generiert alle 30 Sekunden einen neuen 6-stelligen Code auf deinem Smartphone.
          <strong>
            {' '}
            Der QR-Code kann von beliebig vielen Personen / Handys gleichzeitig gescannt werden
          </strong>{' '}
          und funktioniert auch komplett offline ohne E-Mail.
        </p>

        {!settings.totpEnabled ? (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => prepareTotpQr()}
              className="py-3 px-4 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-slate-950 font-bold text-xs sm:text-sm shadow-lg shadow-sky-500/25 flex items-center justify-center gap-2 cursor-pointer transition w-full"
            >
              <QrCode className="w-4 h-4" />
              <span>QR-Code generieren & Authenticator-App einrichten</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4 pt-1">
            <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div>
                <span className="text-slate-400 block mb-0.5">2FA-Schutzstatus:</span>
                <span className="font-semibold text-emerald-300 flex items-center gap-1">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Admin-Bereich ist durch deine Authenticator-App geschützt
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => prepareTotpQr(settings.totpSecret)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  title="Zeigt den QR-Code, damit weitere Teammitglieder oder Nachfolger ihn scannen können"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>QR-Code für weitere Personen</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetTotpSecret}
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 border border-slate-800 text-xs cursor-pointer"
                  title="Neuen 2FA-Schlüssel generieren (alte Handys verlieren Zugriff)"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {twoFactorStage !== 'verified' && (
              <form
                onSubmit={handleVerifyTotpForPasswordChange}
                className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3"
              >
                <label className="block text-xs font-semibold text-slate-300">
                  Passwörter ändern: Gib den aktuellen 6-stelligen Code aus deiner Authenticator-App
                  ein
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={totpVerifyCode}
                    onChange={(e) => onChangeTotpVerifyCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="z. B. 123456"
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-center tracking-widest text-base font-bold focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer transition shadow-md"
                  >
                    Code prüfen & Passwörter freigeben
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>

      {twoFactorStage === 'verified' && (
        <form
          onSubmit={handleSave2FAProtectedChanges}
          className="bg-slate-900 border border-emerald-500/40 rounded-3xl p-5 sm:p-6 shadow-xl text-white space-y-4 animate-in fade-in"
        >
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              2FA erfolgreich bestätigt! Du kannst jetzt das Administrator- und
              Strategieführungs-Passwort ändern:
            </span>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1 text-xs">
              Neues Administrator-Passwort (für den Einstieg in dieses Admin-Menü)
            </label>
            <input
              type="password"
              value={twoFactorNewAdminPassword}
              onChange={(e) => onChangeNewAdminPassword(e.target.value)}
              placeholder="•••••••• (Neues Admin-Passwort eingeben)"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1 text-xs">
              Neues Strategieführungs-Passwort (für manuelle Plenums-Freischaltung)
            </label>
            <input
              type="password"
              value={twoFactorNewStrategiePassword}
              onChange={(e) => onChangeNewStrategiePassword(e.target.value)}
              placeholder="•••••••• (Neues Strategie-Passwort eingeben)"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1 text-xs">
              Optionale Backup-E-Mail
            </label>
            <input
              type="email"
              value={twoFactorNewEmail}
              onChange={(e) => onChangeNewEmail(e.target.value)}
              placeholder={settings.adminEmail || 'admin@schuelerunion.at'}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer transition shadow-lg shadow-emerald-500/20"
            >
              Passwörter sicher speichern
            </button>
            <button
              type="button"
              onClick={() => {
                onSetTwoFactorStage('idle');
                onChangeNewAdminPassword('');
                onChangeNewStrategiePassword('');
              }}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
            >
              Abbrechen
            </button>
          </div>
        </form>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 text-white space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base flex items-center gap-2">
                <span>10 Notfallcodes (Ersatzcodes)</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  {settings.totpBackupCodes?.length || 0} von 10 verfügbar
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Ermöglicht den Admin-Login, falls du keinen Zugriff auf deine Authenticator-App hast
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onShowManageBackupCodesModal}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              <span>Codes anzeigen</span>
            </button>
            <button
              type="button"
              onClick={handleGenerateNewBackupCodes}
              className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>10 neue Codes generieren</span>
            </button>
          </div>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed bg-slate-950 p-3.5 rounded-2xl border border-slate-800">
          Jeder Notfallcode ist ein 8-stelliger Sicherheitsschlüssel (Format:{' '}
          <strong className="font-mono text-amber-300">XXXX-XXXX</strong>), der genau{' '}
          <strong>einmalig</strong> für den Administrator-Login verwendet werden kann. Nach der
          Einlösung wird der Code automatisch entwertet.
        </p>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl text-white space-y-4 text-xs sm:text-sm">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base mb-0.5">
                PocketBase Echtzeit-Cloud & Auth-Collection
              </h3>
              <p className="text-xs text-slate-400">
                Alle Benutzer, Konten und Anträge werden live über PocketBase synchronisiert.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSyncingPbUsers}
            onClick={() => void handleSyncPocketBaseAuthUsers()}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition shadow-md"
          >
            <Users className="w-3.5 h-3.5" />
            <span>
              {isSyncingPbUsers
                ? 'Synchronisiere Auth-Users...'
                : 'Konten mit PocketBase Users synchronisieren'}
            </span>
          </button>
        </div>

        {pbSyncStatus && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
            {pbSyncStatus}
          </div>
        )}

        <div className="space-y-3 bg-slate-950 p-4 rounded-2xl border border-slate-800 text-xs">
          <div>
            <label className="block text-slate-400 font-semibold mb-1">
              PocketBase Backend Server-URL
            </label>
            <div className="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sky-400 font-mono text-xs font-semibold flex items-center justify-between">
              <span>https://api.sip.schuelerunion-vorarlberg.at</span>
              <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded-full font-bold">
                Aktiv verbunden
              </span>
            </div>
          </div>

          <div>
            <label className="block text-slate-400 font-semibold mb-1">
              Collections & Authentifizierung
            </label>
            <p className="text-slate-300 text-xs leading-relaxed">
              Auth-Collection <code className="text-indigo-300">users</code> (JWT-Token) sowie
              Echtzeit-Collection <code className="text-emerald-300">sip_state</code> und
              Dokumentenspeicher <code className="text-sky-300">sip_documents</code>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
