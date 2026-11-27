import React from 'react';
import {
  ChevronRight,
  ChevronLeft,
  Gavel,
  History,
  FolderOpen,
  BookOpen,
  Smile,
  Archive,
} from 'lucide-react';
import { SipSubTab } from '../SipMainView';

export interface SipSidebarNavProps {
  currentSubTab: SipSubTab;
  onSelectTab: (tab: SipSubTab) => void;
  isSidebarCollapsed: boolean;
  onToggleCollapse: () => void;
  canSeeTab: (tab: SipSubTab) => boolean;
  pastMotionsCount: number;
  memesCount: number;
}

export const SipSidebarNav: React.FC<SipSidebarNavProps> = ({
  currentSubTab,
  onSelectTab,
  isSidebarCollapsed,
  onToggleCollapse,
  canSeeTab,
  pastMotionsCount,
  memesCount,
}) => {
  return (
    <aside
      className={`transition-all duration-300 shrink-0 bg-slate-900/90 border border-slate-800 rounded-3xl p-3 sm:p-3.5 shadow-xl backdrop-blur md:sticky md:top-4 md:self-start md:max-h-[calc(100vh-2rem)] md:overflow-y-auto z-20 ${
        isSidebarCollapsed ? 'w-full md:w-16' : 'w-full md:w-64'
      }`}
    >
      <div
        className={`flex items-center justify-between pb-2.5 mb-2 border-b border-slate-800/80 px-1.5 ${
          isSidebarCollapsed ? 'md:justify-center' : ''
        }`}
      >
        {!isSidebarCollapsed && (
          <span
            className="text-[11px] font-bold text-slate-400 uppercase tracking-wider hidden md:inline truncate"
            title="Navigation"
          >
            Navigation
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer hidden md:flex items-center justify-center shrink-0"
          title={isSidebarCollapsed ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}
        >
          {isSidebarCollapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </button>
      </div>

      <nav className="flex md:flex-col gap-1.5 overflow-x-auto md:overflow-visible pb-1 md:pb-0 scrollbar-none">
        {canSeeTab('antraege') && (
          <button
            type="button"
            onClick={() => onSelectTab('antraege')}
            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition cursor-pointer w-full min-w-0 ${
              currentSubTab === 'antraege'
                ? 'bg-sky-500 text-slate-950 shadow-md shadow-sky-500/20'
                : 'text-slate-300 hover:bg-slate-800'
            } ${isSidebarCollapsed ? 'md:justify-center' : 'justify-between'}`}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <Gavel className="w-4 h-4 shrink-0" />
              {!isSidebarCollapsed && (
                <span className="truncate block">Anträge & Wortmeldungen</span>
              )}
            </div>
          </button>
        )}

        {canSeeTab('past_antraege') && (
          <button
            type="button"
            onClick={() => onSelectTab('past_antraege')}
            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition cursor-pointer w-full min-w-0 ${
              currentSubTab === 'past_antraege'
                ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                : 'text-slate-300 hover:bg-slate-800'
            } ${isSidebarCollapsed ? 'md:justify-center' : 'justify-between'}`}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <History className="w-4 h-4 shrink-0 text-emerald-400" />
              {!isSidebarCollapsed && (
                <span className="truncate block" title="Vergangene Anträge">
                  Vergangene Anträge
                </span>
              )}
            </div>
            {!isSidebarCollapsed && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold shrink-0 ml-1.5 ${
                  currentSubTab === 'past_antraege'
                    ? 'bg-slate-950 text-emerald-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {pastMotionsCount}
              </span>
            )}
          </button>
        )}

        {canSeeTab('drive') && (
          <button
            type="button"
            onClick={() => onSelectTab('drive')}
            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition cursor-pointer w-full min-w-0 ${
              currentSubTab === 'drive'
                ? 'bg-sky-500 text-slate-950 shadow-md shadow-sky-500/20'
                : 'text-slate-300 hover:bg-slate-800'
            } ${isSidebarCollapsed ? 'md:justify-center' : 'justify-start'}`}
            title="Lokale Unterlagen & Importer"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <FolderOpen className="w-4 h-4 shrink-0 text-amber-400" />
              {!isSidebarCollapsed && (
                <span className="truncate block" title="Lokale Unterlagen & Importer">
                  SiP-Unterlagen
                </span>
              )}
            </div>
          </button>
        )}

        {canSeeTab('go') && (
          <button
            type="button"
            onClick={() => onSelectTab('go')}
            className={`flex w-full min-w-0 items-center gap-2.5 rounded-2xl px-3 py-2.5 text-xs font-bold transition sm:text-sm cursor-pointer ${
              currentSubTab === 'go'
                ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                : 'text-slate-300 hover:bg-slate-800'
            } ${isSidebarCollapsed ? 'md:justify-center' : 'justify-start'}`}
            title="Geschäftsordnung"
          >
            <BookOpen className="h-4 w-4 shrink-0 text-emerald-400" />
            {!isSidebarCollapsed && <span className="truncate">Geschäftsordnung</span>}
          </button>
        )}

        {canSeeTab('memes') && (
          <button
            type="button"
            onClick={() => onSelectTab('memes')}
            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition cursor-pointer w-full min-w-0 ${
              currentSubTab === 'memes'
                ? 'bg-gradient-to-r from-pink-500 to-purple-500 text-white shadow-md shadow-pink-500/20'
                : 'text-slate-300 hover:bg-slate-800'
            } ${isSidebarCollapsed ? 'md:justify-center' : 'justify-between'}`}
            title="Meme-Feed 🎭"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <Smile className="w-4 h-4 shrink-0 text-pink-400" />
              {!isSidebarCollapsed && (
                <span className="truncate block" title="Meme-Feed 🎭">
                  Meme-Feed 🎭
                </span>
              )}
            </div>
            {!isSidebarCollapsed && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold shrink-0 ml-1.5 ${
                  currentSubTab === 'memes'
                    ? 'bg-white text-pink-900'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {memesCount}
              </span>
            )}
          </button>
        )}

        {canSeeTab('archive') && (
          <button
            type="button"
            onClick={() => onSelectTab('archive')}
            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-xs sm:text-sm font-bold transition cursor-pointer w-full min-w-0 ${
              currentSubTab === 'archive'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'text-slate-300 hover:bg-slate-800'
            } ${isSidebarCollapsed ? 'md:justify-center' : 'justify-start'}`}
            title="Archiv & Protokolle"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <Archive className="w-4 h-4 shrink-0 text-amber-400" />
              {!isSidebarCollapsed && (
                <span className="truncate block" title="Archiv & Protokolle">
                  Archiv & Logs
                </span>
              )}
            </div>
          </button>
        )}
      </nav>
    </aside>
  );
};
