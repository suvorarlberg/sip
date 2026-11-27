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
  ArrowRight
} from 'lucide-react';
import suLogo from './assets/su-logo.png';
import {
  DEFAULT_ADMIN_PASSWORD_HASH,
  DEFAULT_DEV_BYPASS_HASH,
  verifySipPassword,
} from './utils/passwordHash';

interface MaintenanceViewProps {
  onBypass?: () => void;
  estimatedTime?: string;
}

export const MaintenanceView: React.FC<MaintenanceViewProps> = ({
  onBypass,
  estimatedTime = 'In Kürze verfügbar'
}) => {
  const [showAdminBypass, setShowAdminBypass] = useState(false);
  const [bypassKey, setBypassKey] = useState('');
  const [bypassError, setBypassError] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      window.location.reload();
    }, 600);
  };

  const handleBypassSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Default fallback bypass key for admin testing during maintenance
    if (
      verifySipPassword(bypassKey, DEFAULT_DEV_BYPASS_HASH) ||
      verifySipPassword(bypassKey, DEFAULT_ADMIN_PASSWORD_HASH)
    ) {
      if (onBypass) {
        onBypass();
      } else {
        localStorage.setItem('sip_maintenance_bypass', 'true');
        window.location.reload();
      }
    } else {
      setBypassError(true);
    }
  };

  return (
    <div className="relative min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between overflow-hidden selection:bg-indigo-500 selection:text-white">
      {/* Background Glow & Ambient Elements */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-gradient-to-tr from-sky-500/15 via-indigo-500/20 to-purple-600/10 rounded-full blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-40 right-10 w-[450px] h-[450px] bg-indigo-600/10 rounded-full blur-[100px]" />
      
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
            <span className="ml-2 text-xs font-semibold px-2 py-0.5 rounded-full bg-indigo-950/80 border border-indigo-500/30 text-indigo-300">
              System Update
            </span>
          </div>
        </div>

        <button
          onClick={handleManualRefresh}
          disabled={isRefreshing}
          className="flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-white bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 rounded-lg px-3 py-1.5 transition-all shadow-sm active:scale-95 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-sky-400' : ''}`} />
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
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-sky-500/10 border border-indigo-500/30 flex items-center justify-center shadow-xl shadow-indigo-950/50">
            <Wrench className="w-10 h-10 text-indigo-400" />
          </div>
          <div className="absolute -bottom-1 -right-1 w-7 h-7 rounded-lg bg-slate-900 border border-sky-400/40 flex items-center justify-center shadow">
            <Sparkles className="w-4 h-4 text-sky-400" />
          </div>
        </div>

        {/* Heading & Subtitle */}
        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white mb-4">
          Wir rüsten das <span className="bg-gradient-to-r from-sky-400 via-indigo-300 to-purple-400 bg-clip-text text-transparent">SiP-Portal</span> auf.
        </h1>
        <p className="text-slate-300 text-sm sm:text-base max-w-xl leading-relaxed mb-10">
          Das System wird derzeit umfassend restrukturiert und auf Spitzenleistung getrimmt.
          Alle Antragsdaten und Einstellungen bleiben dabei vollständig erhalten.
        </p>

        {/* Upgrade Features Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 w-full text-left mb-10">
          <div className="bg-slate-900/60 backdrop-blur-md border border-slate-800/80 rounded-xl p-4.5 hover:border-slate-700 transition-colors">
            <div className="w-8 h-8 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center mb-3">
              <Zap className="w-4 h-4 text-sky-400" />
            </div>
            <h2 className="text-xs font-semibold text-white uppercase tracking-wider mb-1">High Performance</h2>
            <p className="text-xs text-slate-400 leading-normal">
              Reduzierte Bundle-Größe & dynamisches Nachladen für blitzschnellen Aufruf im Plenarsaal.
            </p>
          </div>

          <div className="bg-slate-900/60 backdrop-blur-md border border-slate-800/80 rounded-xl p-4.5 hover:border-slate-700 transition-colors">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center mb-3">
              <HardDriveUpload className="w-4 h-4 text-indigo-400" />
            </div>
            <h2 className="text-xs font-semibold text-white uppercase tracking-wider mb-1">Lokaler Import</h2>
            <p className="text-xs text-slate-400 leading-normal">
              Direkter Datei-Upload (PDF/Word) ohne fehleranfällige Web-Proxies oder Google-Sperren.
            </p>
          </div>

          <div className="bg-slate-900/60 backdrop-blur-md border border-slate-800/80 rounded-xl p-4.5 hover:border-slate-700 transition-colors">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-3">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            </div>
            <h2 className="text-xs font-semibold text-white uppercase tracking-wider mb-1">Modulares Design</h2>
            <p className="text-xs text-slate-400 leading-normal">
              Wiederverwendbare Komponenten-Vorlagen für einfache UI-Anpassungen & hohe Stabilität.
            </p>
          </div>
        </div>

        {/* Status Info Box */}
        <div className="inline-flex items-center gap-3 px-5 py-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-300">
          <Clock className="w-4 h-4 text-indigo-400 shrink-0" />
          <span>Voraussichtliche Wiederverfügbarkeit: <strong className="text-white font-medium">{estimatedTime}</strong></span>
        </div>
      </main>

      {/* Footer & Admin Bypass Option */}
      <footer className="relative z-10 w-full max-w-6xl mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-slate-900 text-xs text-slate-500">
        <p>© {new Date().getFullYear()} Schüler:innenparlament • Alle Rechte vorbehalten</p>

        <div className="flex items-center gap-4">
          <button
            onClick={() => setShowAdminBypass(!showAdminBypass)}
            className="flex items-center gap-1.5 text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Admin-Zugang</span>
          </button>
        </div>
      </footer>

      {/* Admin Bypass Modal */}
      {showAdminBypass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-sm w-full shadow-2xl">
            <h3 className="text-base font-semibold text-white mb-2 flex items-center gap-2">
              <Lock className="w-4 h-4 text-indigo-400" />
              Wartung umgehen (Entwickler)
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Gib das Administrator- oder Entwickler-Passwort ein, um das SiP-System trotz Wartungsmodus zu betreten.
            </p>
            <form onSubmit={handleBypassSubmit} className="space-y-3">
              <input
                type="password"
                placeholder="Passwort eingeben..."
                value={bypassKey}
                onChange={(e) => {
                  setBypassKey(e.target.value);
                  setBypassError(false);
                }}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                autoFocus
              />
              {bypassError && (
                <p className="text-xs text-rose-400">Ungültiges Passwort.</p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdminBypass(false);
                    setBypassError(false);
                    setBypassKey('');
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white flex items-center gap-1.5 cursor-pointer shadow-md shadow-indigo-900/30"
                >
                  <span>Freischalten</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default MaintenanceView;
