import React from 'react';
import {
  X,
  UserPlus,
  RefreshCw,
} from 'lucide-react';
import { generateRandomMemberPassword } from '../../types';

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
    <div className="fixed inset-0 z-50 bg-graphite-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-graphite-900 border border-graphite-800 rounded-3xl p-6 shadow-2xl max-w-md w-full text-white space-y-4 animate-in fade-in zoom-in-95">
        <div className="flex items-center justify-between pb-2 border-b border-graphite-800">
          <h2 className="text-lg font-black flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-accent-400" />
            <span>Neuen Zugang erstellen</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-graphite-400 hover:text-white hover:bg-graphite-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-3 text-xs sm:text-sm">
          <div>
            <label className="block text-graphite-300 font-semibold mb-1">Vollständiger Name *</label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder="Vor- und Nachname"
              className="w-full px-3.5 py-2 rounded-xl bg-graphite-950 border border-graphite-800 text-white"
            />
          </div>

          <div>
            <label className="block text-graphite-300 font-semibold mb-1">Rolle im SiP</label>
            <select
              value={newRole}
              onChange={(e) => onChangeRole(e.target.value as 'gast' | 'mitglied' | 'strategie')}
              className="w-full px-3.5 py-2 rounded-xl bg-graphite-950 border border-graphite-800 text-white"
            >
              <option value="gast">Externer Gast (mit Ablaufzeit)</option>
              <option value="mitglied">Reguläres SiP-Mitglied</option>
              <option value="strategie">⭐ Strategieführung (Volle Leitungsrechte)</option>
            </select>
          </div>

          <div>
            <label className="block text-graphite-300 font-semibold mb-1">
              Benutzername (optional leer lassen)
            </label>
            <input
              type="text"
              value={newUsername}
              onChange={(e) => onChangeUsername(e.target.value)}
              placeholder="automatisch generiert"
              className="w-full px-3.5 py-2 rounded-xl bg-graphite-950 border border-graphite-800 text-white font-mono text-xs"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-graphite-300 font-semibold">SiP-Passwort</label>
              <button
                type="button"
                onClick={() => onChangePassword(generateRandomMemberPassword())}
                className="text-[11px] text-accent-400 hover:underline flex items-center gap-1 cursor-pointer"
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
              className="w-full px-3.5 py-2 rounded-xl bg-graphite-950 border border-graphite-800 text-white font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-graphite-300 font-semibold mb-1">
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
                      ? 'bg-accent-500 text-graphite-950 shadow-md'
                      : 'bg-graphite-950 text-graphite-400 hover:bg-graphite-800 border border-graphite-800'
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
                className="w-full px-3 py-2 rounded-xl bg-graphite-950 border border-graphite-800 text-white text-xs"
              />
            )}
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-accent-500 hover:bg-accent-400 text-on-accent font-bold cursor-pointer"
            >
              Zugang jetzt erstellen
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-graphite-800 hover:bg-graphite-700 text-graphite-300 cursor-pointer"
            >
              Abbrechen
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
