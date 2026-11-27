import React from 'react';
import {
  Smartphone,
  X,
  Check,
  Copy,
  AlertCircle,
  KeyRound,
  Download,
  UserPlus,
  RefreshCw,
} from 'lucide-react';
import { AppSettings, generateRandomMemberPassword } from '../../types';
import { formatSecretForDisplay } from '../../utils/totp';

export interface AdminTotpSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  totpSetupStep: 'qr' | 'backup_codes';
  totpQrDataUrl: string;
  totpDraftSecret: string;
  copiedTotpSecret: boolean;
  onCopySecret: () => void;
  totpError: string | null;
  totpVerifyCode: string;
  onChangeVerifyCode: (val: string) => void;
  onConfirmTotpActivation: (e: React.FormEvent) => void;
  generatedBackupCodes: string[];
  copiedBackupCodesNotice: boolean;
  onCopyBackupCodes: () => void;
  onDownloadBackupCodes: () => void;
  onFinishActivation: () => void;
}

export const AdminTotpSetupModal: React.FC<AdminTotpSetupModalProps> = ({
  isOpen,
  onClose,
  totpSetupStep,
  totpQrDataUrl,
  totpDraftSecret,
  copiedTotpSecret,
  onCopySecret,
  totpError,
  totpVerifyCode,
  onChangeVerifyCode,
  onConfirmTotpActivation,
  generatedBackupCodes,
  copiedBackupCodesNotice,
  onCopyBackupCodes,
  onDownloadBackupCodes,
  onFinishActivation,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-7 shadow-2xl max-w-md w-full text-white space-y-4 animate-in fade-in zoom-in-95">
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-sky-500/20 text-sky-400 flex items-center justify-center">
              <Smartphone className="w-4 h-4" />
            </div>
            <h2 className="text-base font-black">
              {totpSetupStep === 'qr'
                ? 'Authenticator-App einrichten'
                : 'Deine 10 Notfallcodes sichern'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {totpSetupStep === 'qr' ? (
          <div className="space-y-4">
            <div className="text-xs text-slate-300 space-y-2">
              <p>
                <strong>1. App öffnen:</strong> Öffne Google Authenticator, Apple Passwörter oder
                Microsoft Authenticator auf deinem Smartphone.
              </p>
              <p>
                <strong>2. QR-Code scannen:</strong> Scanne diesen Code mit der App ab:
              </p>
            </div>

            <div className="flex justify-center py-2">
              {totpQrDataUrl ? (
                <div className="p-3 bg-white rounded-2xl shadow-xl border border-slate-700">
                  <img src={totpQrDataUrl} alt="2FA QR Code" className="w-48 h-48 block" />
                </div>
              ) : (
                <div className="w-48 h-48 flex items-center justify-center bg-slate-950 rounded-2xl border border-slate-800 text-xs text-slate-500">
                  Generiere QR-Code...
                </div>
              )}
            </div>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Manueller Einrichtungsschlüssel (Secret):</span>
                <button
                  type="button"
                  onClick={onCopySecret}
                  className="text-sky-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  {copiedTotpSecret ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span className="text-emerald-400">Kopiert!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Kopieren</span>
                    </>
                  )}
                </button>
              </div>
              <p className="font-mono text-xs font-bold text-sky-300 tracking-wider break-all select-all">
                {formatSecretForDisplay(totpDraftSecret)}
              </p>
            </div>

            <form
              onSubmit={onConfirmTotpActivation}
              className="space-y-3 pt-2 border-t border-slate-800"
            >
              <label className="block text-xs font-semibold text-slate-300">
                3. Bestätigen: Gib den 6-stelligen Code aus deiner App ein
              </label>

              {totpError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{totpError}</span>
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={totpVerifyCode}
                  onChange={(e) => onChangeVerifyCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-center tracking-widest text-lg font-bold focus:outline-none focus:border-sky-500"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs cursor-pointer transition shadow-md"
                >
                  Code prüfen
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="space-y-4 animate-in fade-in">
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 leading-relaxed space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-amber-300">
                <KeyRound className="w-4 h-4" />
                <span>2FA fast fertig: Bitte sichere deine 10 Notfallcodes!</span>
              </div>
              <p className="text-slate-300 text-[11px]">
                Solltest du jemals keinen Zugriff auf dein Handy oder die Authenticator-App haben,
                kannst du dich mit jedem dieser 10 Codes genau einmal als Administrator anmelden.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 p-3 bg-slate-950 rounded-2xl border border-slate-800 font-mono text-center text-xs font-bold text-amber-300">
              {generatedBackupCodes.map((code, idx) => (
                <div
                  key={code}
                  className="p-2 rounded-xl bg-slate-900 border border-slate-800 select-all"
                >
                  <span className="text-[10px] text-slate-500 mr-1.5">{idx + 1}.</span>
                  <span>{code}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onCopyBackupCodes}
                className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {copiedBackupCodesNotice ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400 font-bold">Kopiert!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Alle kopieren</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onDownloadBackupCodes}
                className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Als .txt speichern</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onFinishActivation}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-slate-950 font-black text-xs sm:text-sm shadow-lg shadow-emerald-500/25 transition cursor-pointer"
            >
              Ich habe die Codes gesichert – 2FA jetzt fertigstellen
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export interface AdminManageBackupCodesModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  copiedBackupCodesNotice: boolean;
  onCopyCodes: () => void;
  onDownloadCodes: () => void;
  onGenerateNewCodes: () => void;
}

export const AdminManageBackupCodesModal: React.FC<AdminManageBackupCodesModalProps> = ({
  isOpen,
  onClose,
  settings,
  copiedBackupCodesNotice,
  onCopyCodes,
  onDownloadCodes,
  onGenerateNewCodes,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-7 shadow-2xl max-w-md w-full text-white space-y-4 animate-in fade-in zoom-in-95">
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold">Verbleibende Notfallcodes</h2>
              <p className="text-[11px] text-slate-400">
                {settings.totpBackupCodes?.length || 0} von 10 Codes noch unbenutzt
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!settings.totpBackupCodes || settings.totpBackupCodes.length === 0 ? (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs text-center space-y-2">
            <p>Du hast aktuell keine aktiven Notfallcodes mehr.</p>
            <button
              type="button"
              onClick={onGenerateNewCodes}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer shadow-md"
            >
              Jetzt 10 neue Codes generieren
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 p-3 bg-slate-950 rounded-2xl border border-slate-800 font-mono text-center text-xs font-bold text-amber-300 max-h-56 overflow-y-auto">
              {settings.totpBackupCodes.map((code, idx) => (
                <div
                  key={code}
                  className="p-2 rounded-xl bg-slate-900 border border-slate-800 select-all"
                >
                  <span className="text-[10px] text-slate-500 mr-1.5">{idx + 1}.</span>
                  <span>{code}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onCopyCodes}
                className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {copiedBackupCodesNotice ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400 font-bold">Kopiert!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Alle kopieren</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onDownloadCodes}
                className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Als .txt speichern</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs transition cursor-pointer"
            >
              Schließen
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export interface AdminCreateUserModalProps {
  isOpen: boolean;
  onClose: () => void;
  newName: string;
  onChangeName: (v: string) => void;
  newRole: 'gast' | 'mitglied' | 'strategie';
  onChangeRole: (v: 'gast' | 'mitglied' | 'strategie') => void;
  newUsername: string;
  onChangeUsername: (v: string) => void;
  newPassword: string;
  onChangePassword: (v: string) => void;
  expirationPreset: '2h' | '6h' | '12h' | '24h' | '48h' | 'never' | 'custom';
  onChangePreset: (v: '2h' | '6h' | '12h' | '24h' | '48h' | 'never' | 'custom') => void;
  customExpiresAt: string;
  onChangeCustomExpiresAt: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const AdminCreateUserModal: React.FC<AdminCreateUserModalProps> = ({
  isOpen,
  onClose,
  newName,
  onChangeName,
  newRole,
  onChangeRole,
  newUsername,
  onChangeUsername,
  newPassword,
  onChangePassword,
  expirationPreset,
  onChangePreset,
  customExpiresAt,
  onChangeCustomExpiresAt,
  onSubmit,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl max-w-md w-full text-white space-y-4 animate-in fade-in zoom-in-95">
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <h2 className="text-lg font-black flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-sky-400" />
            <span>Neuen Zugang erstellen</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-3 text-xs sm:text-sm">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Vollständiger Name *</label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder="Vor- und Nachname"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Rolle im SiP</label>
            <select
              value={newRole}
              onChange={(e) => onChangeRole(e.target.value as 'gast' | 'mitglied' | 'strategie')}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
            >
              <option value="gast">Externer Gast (mit Ablaufzeit)</option>
              <option value="mitglied">Reguläres SiP-Mitglied</option>
              <option value="strategie">⭐ Strategieführung (Volle Leitungsrechte)</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">
              Benutzername (optional leer lassen)
            </label>
            <input
              type="text"
              value={newUsername}
              onChange={(e) => onChangeUsername(e.target.value)}
              placeholder="automatisch generiert"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-slate-300 font-semibold">SiP-Passwort</label>
              <button
                type="button"
                onClick={() => onChangePassword(generateRandomMemberPassword())}
                className="text-[11px] text-sky-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Neu generieren</span>
              </button>
            </div>
            <input
              type="text"
              required
              value={newPassword}
              onChange={(e) => onChangePassword(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">
              Gültigkeitsdauer (Ablaufzeit)
            </label>
            <div className="grid grid-cols-4 gap-1.5 text-xs mb-2">
              {(['2h', '6h', '12h', '24h', '48h', 'never', 'custom'] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChangePreset(preset)}
                  className={`py-1.5 px-2 rounded-lg font-semibold transition cursor-pointer ${
                    expirationPreset === preset
                      ? 'bg-sky-500 text-slate-950 shadow-md'
                      : 'bg-slate-950 text-slate-400 hover:bg-slate-800 border border-slate-800'
                  }`}
                >
                  {preset === 'never'
                    ? 'Unbegrenzt'
                    : preset === 'custom'
                      ? 'Datum...'
                      : `${preset.replace('h', ' Std.')}`}
                </button>
              ))}
            </div>

            {expirationPreset === 'custom' && (
              <input
                type="datetime-local"
                value={customExpiresAt}
                onChange={(e) => onChangeCustomExpiresAt(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs"
              />
            )}
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-slate-950 font-bold shadow-lg shadow-sky-500/20 cursor-pointer"
            >
              Zugang jetzt erstellen
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              Abbrechen
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
