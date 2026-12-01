import React, { useState } from 'react';
import {
  Wrench,
  Sparkles,
  ShieldCheck,
  RefreshCw,
  Zap,
  HardDriveUpload,
  Clock,
  ChevronRight,
  Lock,
  ArrowRight,
} from 'lucide-react';
import suLogo from './assets/su-logo.png';
import { TwoFactorRecovery } from './components/TwoFactorRecovery';
import { MemberAccount } from './types';
import { authenticateWithPocketBaseUsers, clearPocketBaseAuth } from './utils/pocketbaseAuth';

interface MaintenanceViewProps {
  onBypass: (account: MemberAccount) => void;
  estimatedTime?: string;
}

export const MaintenanceView: React.FC<MaintenanceViewProps> = ({
  onBypass,
  estimatedTime = 'In Kürze verfügbar',
}) => {
  const [showAdminBypass, setShowAdminBypass] = useState(false);
  const [bypassKey, setBypassKey] = useState('');
  const [bypassUser, setBypassUser] = useState('admin');
  const [bypassError, setBypassError] = useState<string | null>(null);
  const [bypassCode, setBypassCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [setupAllowed, setSetupAllowed] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      window.location.reload();
    }, 600);
  };

  const handleBypassSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isChecking) return;
    setIsChecking(true);
    setBypassError(null);
    const result = await authenticateWithPocketBaseUsers(
      bypassUser,
      bypassKey,
      needsCode ? bypassCode : undefined,
    );
    setIsChecking(false);
    setBypassCode('');
    if (result.account?.role === 'admin') {
      onBypass(result.account);
    } else if (result.account || result.mustChangePassword) {
      clearPocketBaseAuth();
      setBypassError('Dafür brauchst du ein Admin-Konto.');
    } else {
      setNeedsCode(Boolean(result.needsCode));
      setSetupAllowed(Boolean(result.setupAllowed));
      if (!result.needsCode && !result.errorReason && result.setupAllowed) setShowRecovery(true);
      setBypassError(result.errorReason ?? null);
    }
  };

  return (
    <div className="relative min-h-screen bg-graphite-950 text-graphite-100 flex flex-col justify-between overflow-hidden selection:bg-accent-500 selection:text-on-accent">
      {/* Background Glow & Ambient Elements */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-gradient-to-tr from-accent-500/15 via-accent-500/20 to-purple-600/10 rounded-full blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-40 right-10 w-[450px] h-[450px] bg-accent-600/10 rounded-full blur-[100px]" />

      {/* Header Bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-6 py-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img
            src={suLogo}
            alt="Logo"
            className="w-9 h-9 object-contain drop-shadow-md brightness-110"
            onError={(e) => {
              // Hide image if missing
              (e.target as HTMLElement).style.display = 'none';
            }}
          />
          <div>
            <span className="font-bold tracking-tight text-white text-base">SiP Parlament</span>
            <span className="ml-2 text-xs font-semibold px-2 py-0.5 rounded-full bg-accent-950/80 border border-accent-500/30 text-accent-300">
              System Update
            </span>
          </div>
        </div>

        <button
          onClick={handleManualRefresh}
          disabled={isRefreshing}
          className="flex items-center gap-2 text-xs font-medium text-graphite-400 hover:text-white bg-graphite-900/60 hover:bg-graphite-800/80 border border-graphite-800 rounded-lg px-3 py-1.5 transition-all shadow-sm active:scale-95 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-accent-400' : ''}`} />
          <span>Status aktualisieren</span>
        </button>
      </header>

      {/* Main Content Card */}
      <main className="relative z-10 max-w-3xl mx-auto px-6 py-8 flex flex-col items-center text-center">
        {/* Pulsing Status Badge */}
        <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-medium tracking-wide mb-8 animate-pulse">
          <span className="w-2 h-2 rounded-full bg-amber-400"></span>
          Geplante Wartungs- und Optimierungsarbeiten
        </div>

        {/* Central Icon */}
        <div className="relative mb-6">
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-accent-500/20 to-accent-500/10 border border-accent-500/30 flex items-center justify-center shadow-xl">
            <Wrench className="w-10 h-10 text-accent-400" />
          </div>
          <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-lg bg-graphite-900 border border-accent-400/40 flex items-center justify-center shadow">
            <Sparkles className="w-4 h-4 text-accent-400" />
          </div>
        </div>

        {/* Heading & Subtitle */}
        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white mb-4">
          Das{' '}
          <span className="bg-gradient-to-r from-accent-400 via-accent-300 to-purple-400 bg-clip-text text-transparent">
            SiP-Portal
          </span>{' '}
          wird umgebaut.
        </h1>

        {/* Status Info Box */}
        <div className="inline-flex items-center gap-3 px-5 py-2.5 rounded-xl bg-graphite-900/80 border border-graphite-800 text-xs text-graphite-300">
          <Clock className="w-4 h-4 text-accent-400 shrink-0" />
          <span>Voraussichtliche Wiederverfügbarkeit: Bevor Jerry heiratet</span>
        </div>
      </main>

      {/* Footer & Admin Bypass Option */}
      <footer className="relative z-10 w-full max-w-6xl mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-graphite-900 text-xs text-graphite-500">
        <p>© {new Date().getFullYear()} Schüler:innenparlament • Alle Rechte vorbehalten</p>

        <div className="flex items-center gap-4">
          <button
            onClick={() => setShowAdminBypass(!showAdminBypass)}
            className="flex items-center gap-1.5 text-graphite-500 hover:text-graphite-300 transition-colors cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Admin-Zugang</span>
          </button>
        </div>
      </footer>

      {/* Admin Bypass Modal */}
      {showAdminBypass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-graphite-900 border border-graphite-800 rounded-2xl p-6 max-w-sm w-full max-h-full overflow-y-auto shadow-2xl">
            {showRecovery ? (
              <div className="text-white">
                <TwoFactorRecovery
                  username={bypassUser.trim()}
                  password={bypassKey}
                  onClose={() => {
                    setShowRecovery(false);
                    setSetupAllowed(false);
                    setNeedsCode(false);
                    setBypassKey('');
                    setBypassError(null);
                  }}
                />
              </div>
            ) : (
              <>
            <h3 className="text-base font-semibold text-white mb-2 flex items-center gap-2">
              <Lock className="w-4 h-4 text-accent-400" />
              Wartung umgehen (Admin)
            </h3>
            <p className="text-xs text-graphite-400 mb-4">
              Melde dich mit einem Admin-Konto an, um das SiP-System trotz Wartungsmodus zu betreten.
            </p>
            <form onSubmit={handleBypassSubmit} className="space-y-3">
              <input
                type="text"
                autoComplete="username"
                placeholder="Benutzername"
                value={bypassUser}
                onChange={(e) => setBypassUser(e.target.value)}
                className="w-full bg-graphite-950 border border-graphite-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-graphite-600 focus:outline-none focus:border-accent-500"
              />
              <input
                type="password"
                autoComplete="current-password"
                placeholder="Passwort eingeben..."
                value={bypassKey}
                onChange={(e) => {
                  setBypassKey(e.target.value);
                  setBypassError(null);
                }}
                className="w-full bg-graphite-950 border border-graphite-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-graphite-600 focus:outline-none focus:border-accent-500"
                autoFocus
              />
              {needsCode && (
                <input
                  type="text"
                  autoComplete="one-time-code"
                  placeholder="Code aus der App oder Notfallcode"
                  value={bypassCode}
                  onChange={(e) => setBypassCode(e.target.value)}
                  autoFocus
                  className="w-full bg-graphite-950 border border-graphite-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-graphite-600 focus:outline-none focus:border-accent-500"
                />
              )}
              {bypassError && <p className="text-xs text-rose-400">{bypassError}</p>}
              {needsCode && setupAllowed && (
                <button
                  type="button"
                  onClick={() => setShowRecovery(true)}
                  className="w-full min-h-11 rounded-lg border border-graphite-700 px-3 py-2 text-sm text-white hover:bg-graphite-800 cursor-pointer"
                >
                  Kein Gerät und keine Notfallcodes mehr? 2FA neu einrichten
                </button>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdminBypass(false);
                    setBypassError(null);
                    setBypassKey('');
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-graphite-400 hover:text-white hover:bg-graphite-800 cursor-pointer"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={isChecking}
                  className="px-4 py-1.5 rounded-lg text-xs font-medium bg-accent-600 hover:bg-accent-500 text-on-accent flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Freischalten</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MaintenanceView;
